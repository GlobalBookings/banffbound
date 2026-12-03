const ORIGINS = new Set([
  'https://banffbound.com',
  'https://www.banffbound.com',
]);
const PARTNERS = new Set(['getyourguide', 'expedia']);
const REF = /^bb[ge]1_[A-Za-z0-9_-]{22}$/;
const encoder = new TextEncoder();
const MAX_AGE_MS = 90 * 86400000;
const rateWindows = new Map();
const now = (env) => (env.__now ? new Date(env.__now) : new Date());
const json = (value, status = 200, origin = null) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(origin
        ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
        : {}),
    },
  });
const b64 = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const unb64 = (s) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  );
const random = (prefix) =>
  prefix + b64(crypto.getRandomValues(new Uint8Array(16)));
const pathOnly = (path) =>
  typeof path === 'string' &&
  path.startsWith('/') &&
  path.length <= 200 &&
  !/[?#\\\x00-\x1f]/.test(path)
    ? path
    : '/';
const fail = (code) => {
  const e = new Error(code);
  e.code = code;
  throw e;
};
async function digest(value) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', encoder.encode(value)),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
}
async function encryptionKey(env) {
  if (!env.CLICK_ENCRYPTION_KEY) fail('ENCRYPTION_NOT_CONFIGURED');
  return crypto.subtle.importKey(
    'raw',
    unb64(env.CLICK_ENCRYPTION_KEY),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
}
async function seal(value, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await encryptionKey(env),
    encoder.encode(value),
  );
  return b64(iv) + '.' + b64(bytes);
}
async function open(cipher, env) {
  const [iv, bytes] = cipher.split('.');
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(iv) },
      await encryptionKey(env),
      unb64(bytes),
    ),
  );
}
async function identifierHash(kind, id, env) {
  const key = await crypto.subtle.importKey(
    'raw',
    unb64(env.CLICK_ENCRYPTION_KEY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64(
    await crypto.subtle.sign('HMAC', key, encoder.encode(kind + ':' + id)),
  );
}
async function body(request) {
  if (Number(request.headers.get('Content-Length') || 0) > 32768)
    fail('BODY_TOO_LARGE');
  const text = await request.text();
  if (text.length > 32768) fail('BODY_TOO_LARGE');
  try {
    return JSON.parse(text);
  } catch {
    fail('INVALID_JSON');
  }
}
function authorized(request, env) {
  return Boolean(
    env.ADMIN_TOKEN &&
      request.headers.get('Authorization') === 'Bearer ' + env.ADMIN_TOKEN,
  );
}
async function refsFor(ad, path, env) {
  const stamp = now(env).toISOString();
  const refs = {};
  for (const partner of PARTNERS) {
    if (partner === 'expedia' && env.EXPEDIA_REFERENCES_ENABLED !== 'true')
      continue;
    const ref = random(partner === 'getyourguide' ? 'bbg1_' : 'bbe1_');
    await env.DB.prepare(
      'INSERT INTO affiliate_refs(ref,ad_click_id,partner,page_path,created_at) VALUES(?,?,?,?,?)',
    )
      .bind(ref, ad.id, partner, pathOnly(path), stamp)
      .run();
    refs[partner] = ref;
  }
  return refs;
}
async function capture(input, env) {
  if (input.advertisingConsent !== true) fail('ADVERTISING_CONSENT_REQUIRED');
  const stamp = now(env).toISOString();
  let ad;
  if (input.adRef) {
    if (!/^bba1_[A-Za-z0-9_-]{22}$/.test(input.adRef))
      fail('INVALID_AD_REFERENCE');
    ad = await env.DB.prepare(
      'SELECT * FROM ad_clicks WHERE id=? AND revoked_at IS NULL AND expires_at>?',
    )
      .bind(input.adRef, stamp)
      .first();
    if (!ad || !ad.identifier_cipher) fail('ATTRIBUTION_EXPIRED');
  } else {
    const keys = ['gclid', 'gbraid', 'wbraid'].filter((k) =>
      Object.hasOwn(input, k),
    );
    if (keys.length !== 1) fail('ONE_AD_IDENTIFIER_REQUIRED');
    const kind = keys[0],
      id = input[kind];
    if (
      typeof id !== 'string' ||
      id.length < 10 ||
      id.length > 256 ||
      !/^[A-Za-z0-9_.~-]+$/.test(id)
    )
      fail('INVALID_AD_IDENTIFIER');
    const hash = await identifierHash(kind, id, env);
    ad = await env.DB.prepare(
      'SELECT * FROM ad_clicks WHERE identifier_hash=? AND revoked_at IS NULL AND expires_at>?',
    )
      .bind(hash, stamp)
      .first();
    if (!ad) {
      ad = {
        id: random('bba1_'),
        expires_at: new Date(now(env).getTime() + MAX_AGE_MS).toISOString(),
      };
      await env.DB.prepare(
        'INSERT INTO ad_clicks(id,identifier_kind,identifier_cipher,identifier_hash,consent_at,expires_at,landing_path,campaign,created_at,test_only) VALUES(?,?,?,?,?,?,?,?,?,?)',
      )
        .bind(
          ad.id,
          kind,
          await seal(id, env),
          hash,
          stamp,
          ad.expires_at,
          pathOnly(input.pagePath),
          ['bb_ca_winter_50_test', 'bb_ca_hotels_7_day_test'].includes(
            input.campaign,
          )
            ? input.campaign
            : '',
          stamp,
          input.testOnly === true || id.startsWith('TEST_ONLY_') ? 1 : 0,
        )
        .run();
    }
  }
  return {
    adRef: ad.id,
    expiresAt: ad.expires_at,
    refs: await refsFor(ad, input.pagePath, env),
  };
}
function reportDate(value) {
  if (value == null || value === '') return null;
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(
      value,
    ) ||
    !Number.isFinite(Date.parse(value))
  )
    fail('INVALID_REPORT_DATE');
  return value;
}
export function normalizeBooking(input, observedAt) {
  if (!input || !PARTNERS.has(input.partner)) fail('INVALID_PARTNER');
  const id = String(input.bookingId || '');
  if (!/^[A-Za-z0-9_-]{5,100}$/.test(id)) fail('INVALID_BOOKING_ID');
  const status = String(input.status || '').toLowerCase();
  const mapping = {
    completed: 'confirmed',
    confirmed: 'confirmed',
    approved: 'confirmed',
    paid: 'confirmed',
    pending: 'pending',
    cancelled: 'canceled',
    canceled: 'canceled',
    rejected: 'canceled',
    reversed: 'canceled',
  };
  if (!mapping[status]) fail('UNKNOWN_BOOKING_STATUS');
  if (
    typeof input.commission !== 'number' ||
    !Number.isFinite(input.commission) ||
    input.commission < 0 ||
    input.commission > 100000
  )
    fail('INVALID_COMMISSION');
  if (!/^[A-Z]{3}$/.test(input.currency || '')) fail('INVALID_CURRENCY');
  const reference =
    typeof input.reference === 'string' && REF.test(input.reference)
      ? input.reference
      : null;
  if (
    reference &&
    (input.partner === 'getyourguide'
      ? !reference.startsWith('bbg1_')
      : !reference.startsWith('bbe1_'))
  )
    fail('PARTNER_REFERENCE_MISMATCH');
  return {
    id: input.partner + ':' + id,
    partner: input.partner,
    bookingId: id,
    reference,
    status: mapping[status],
    commissionMinor: Math.round(input.commission * 100),
    currency: input.currency,
    bookedAt: reportDate(input.bookedAt),
    travelAt: reportDate(input.travelAt),
    observedAt,
  };
}
async function match(ref, partner, env) {
  if (!ref) return null;
  return env.DB.prepare(
    'SELECT r.ref,a.* FROM affiliate_refs r JOIN ad_clicks a ON a.id=r.ad_click_id WHERE r.ref=? AND r.partner=?',
  )
    .bind(ref, partner)
    .first();
}
function holdReason(booking, ad, env) {
  if (!booking.reference) return 'NO_UNIQUE_REFERENCE';
  if (!ad) return 'REFERENCE_NOT_FOUND';
  if (ad.revoked_at) return 'CONSENT_REVOKED';
  if (!ad.identifier_cipher || ad.expires_at <= now(env).toISOString())
    return 'GOOGLE_ATTRIBUTION_WINDOW_EXPIRED';
  if (ad.test_only || /^test[-_]/i.test(booking.bookingId))
    return 'TEST_RECORD_NEVER_UPLOAD';
  if (booking.status === 'pending') return 'PENDING_NOT_EARNED';
  if (booking.status === 'canceled') return 'CANCELED_NOT_EARNED';
  if (!booking.commissionMinor) return 'ZERO_COMMISSION';
  return null;
}
async function recordBookings(inputs, env) {
  if (!Array.isArray(inputs) || inputs.length > 100)
    fail('MAXIMUM_100_BOOKINGS');
  const results = [];
  for (const input of inputs) {
    const booking = normalizeBooking(input, now(env).toISOString());
    const previous = await env.DB.prepare('SELECT * FROM bookings WHERE id=?')
      .bind(booking.id)
      .first();
    if (
      previous?.affiliate_ref &&
      booking.reference &&
      previous.affiliate_ref !== booking.reference
    )
      fail('BOOKING_REFERENCE_CHANGED');
    if (!booking.reference && previous?.affiliate_ref)
      booking.reference = previous.affiliate_ref;
    const hash = await digest(
      JSON.stringify([
        booking.status,
        booking.commissionMinor,
        booking.currency,
        booking.reference,
      ]),
    );
    if (previous && previous.payload_hash === hash) {
      results.push({
        bookingId: booking.bookingId,
        state: previous.import_status,
        reason: previous.hold_reason,
        duplicate: true,
      });
      continue;
    }
    const ad = await match(booking.reference, booking.partner, env);
    let reason = holdReason(booking, ad, env);
    let state = reason ? 'held' : 'ready';
    const wasUploaded = await env.DB.prepare(
      "SELECT id FROM uploads WHERE booking_key=? AND state IN ('imported','accepted','sending','retryable') LIMIT 1",
    )
      .bind(booking.id)
      .first();
    if (reason === 'ZERO_COMMISSION' && wasUploaded) {
      state = 'ready';
      reason = null;
    }
    if (booking.status === 'canceled' && wasUploaded) {
      state = 'retraction_ready';
      reason = null;
    }
    const confirmedAt =
      previous?.first_confirmed_at ||
      (booking.status === 'confirmed' ? booking.observedAt : null);
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO bookings(id,partner,booking_id,affiliate_ref,status,commission_minor,currency,booked_at,travel_at,first_confirmed_at,observed_at,payload_hash,import_status,hold_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET affiliate_ref=excluded.affiliate_ref,status=excluded.status,commission_minor=excluded.commission_minor,currency=excluded.currency,observed_at=excluded.observed_at,payload_hash=excluded.payload_hash,import_status=excluded.import_status,hold_reason=excluded.hold_reason,first_confirmed_at=COALESCE(bookings.first_confirmed_at,excluded.first_confirmed_at)',
      ).bind(
        booking.id,
        booking.partner,
        booking.bookingId,
        booking.reference,
        booking.status,
        booking.commissionMinor,
        booking.currency,
        booking.bookedAt,
        booking.travelAt,
        confirmedAt,
        booking.observedAt,
        hash,
        state,
        reason,
      ),
      env.DB.prepare(
        'INSERT OR IGNORE INTO booking_history(booking_key,status,commission_minor,currency,observed_at,payload_hash) VALUES(?,?,?,?,?,?)',
      ).bind(
        booking.id,
        booking.status,
        booking.commissionMinor,
        booking.currency,
        booking.observedAt,
        hash,
      ),
    ]);
    results.push({
      bookingId: booking.bookingId,
      state,
      reason,
      duplicate: false,
    });
  }
  return results;
}
export function eventPayload(booking, ad, identifier, env) {
  const action =
    booking.partner === 'getyourguide'
      ? env.GOOGLE_GYG_ACTION_ID
      : env.GOOGLE_EXPEDIA_ACTION_ID;
  if (!/^\d+$/.test(action || '')) fail('CONVERSION_ACTION_NOT_CONFIGURED');
  const destination = {
    operatingAccount: { accountId: '7176500137', accountType: 'GOOGLE_ADS' },
    productDestinationId: action,
  };
  if (env.GOOGLE_LOGIN_CUSTOMER_ID)
    destination.loginAccount = {
      accountId: env.GOOGLE_LOGIN_CUSTOMER_ID,
      accountType: 'GOOGLE_ADS',
    };
  return {
    destinations: [destination],
    events: [
      {
        adIdentifiers: { [ad.identifier_kind]: identifier },
        eventTimestamp: booking.first_confirmed_at,
        transactionId: booking.partner + '-' + booking.booking_id,
        eventSource: 'WEB',
        conversionValue: booking.commission_minor / 100,
        currency: booking.currency,
        consent: {
          adUserData: 'CONSENT_GRANTED',
          adPersonalization: 'CONSENT_GRANTED',
        },
      },
    ],
    encoding: 'HEX',
  };
}
async function googleToken(env) {
  if (
    !env.GOOGLE_CLIENT_ID ||
    !env.GOOGLE_CLIENT_SECRET ||
    !env.GOOGLE_REFRESH_TOKEN
  )
    fail('GOOGLE_AUTHORIZATION_REQUIRED');
  const response = await (env.__fetch || fetch)(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        refresh_token: env.GOOGLE_REFRESH_TOKEN,
        grant_type: 'refresh_token',
      }),
    },
  );
  const data = await response.json();
  if (!response.ok || !data.access_token) fail('GOOGLE_OAUTH_REFRESH_FAILED');
  if (
    !String(data.scope || '')
      .split(' ')
      .includes('https://www.googleapis.com/auth/datamanager')
  )
    fail('GOOGLE_DATA_MANAGER_SCOPE_REQUIRED');
  return data.access_token;
}
// HTTP acceptance is not proof of import. Poll each one-event request after 30 minutes.
async function pollAccepted(env, token) {
  const cutoff = new Date(now(env).getTime() - 30 * 60000).toISOString();
  const uploads = (
    await env.DB.prepare(
      "SELECT * FROM uploads WHERE state='accepted' AND created_at<=? AND (checked_at IS NULL OR checked_at<=?) LIMIT 25",
    )
      .bind(cutoff, cutoff)
      .all()
  ).results;
  for (const upload of uploads) {
    try {
      const response = await (env.__fetch || fetch)(
        'https://datamanager.googleapis.com/v1/requestStatus:retrieve?' +
          new URLSearchParams({ requestId: upload.request_id }),
        { headers: { Authorization: 'Bearer ' + token } },
      );
      const data = await response.json();
      if (!response.ok) continue;
      const destinations = data.requestStatusPerDestination || [];
      const states = destinations.map((d) => d.requestStatus);
      const state =
        states.length && states.every((s) => s === 'SUCCESS')
          ? 'imported'
          : states.some((s) => ['FAILED', 'PARTIAL_SUCCESS'].includes(s))
            ? 'failed'
            : 'accepted';
      const reason = state === 'failed' ? 'GOOGLE_DIAGNOSTICS_FAILED' : null;
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE uploads SET state=?,checked_at=?,error_code=? WHERE id=?',
        ).bind(state, now(env).toISOString(), reason, upload.id),
        env.DB.prepare(
          'UPDATE bookings SET import_status=?,hold_reason=? WHERE id=? AND payload_hash=?',
        ).bind(state, reason, upload.booking_key, upload.payload_hash),
      ]);
    } catch {
      /* Keep the accepted receipt for a later diagnostics retry. */
    }
  }
}
async function uploadReady(env) {
  if (env.IMPORTS_ENABLED !== 'true')
    return {
      state: 'disabled',
      reason: 'AWAITING_VERIFIED_GOOGLE_AUTHORIZATION',
    };
  const token = await googleToken(env);
  await pollAccepted(env, token);
  const rows = (
    await env.DB.prepare(
      "SELECT * FROM bookings WHERE import_status IN ('ready','retraction_ready','retryable') LIMIT 25",
    ).all()
  ).results;
  if (!rows.length) return { state: 'idle' };
  const results = [];
  for (const booking of rows) {
    const kind = booking.status === 'canceled' ? 'retraction' : 'commission';
    const existing = await env.DB.prepare(
      'SELECT * FROM uploads WHERE booking_key=? AND payload_hash=? AND kind=?',
    )
      .bind(booking.id, booking.payload_hash, kind)
      .first();
    if (existing && existing.state !== 'retryable') continue;
    const prior = await env.DB.prepare(
      "SELECT * FROM uploads WHERE booking_key=? AND state IN ('imported','accepted','sending','retryable') AND kind='commission' ORDER BY created_at DESC,rowid DESC LIMIT 1",
    )
      .bind(booking.id)
      .first();
    if (
      kind === 'commission' &&
      prior &&
      prior.payload_hash !== booking.payload_hash &&
      ['accepted', 'sending', 'retryable'].includes(prior.state)
    ) {
      results.push({
        bookingId: booking.booking_id,
        state: 'waiting_for_previous_import',
      });
      continue;
    }
    if (kind === 'retraction' && prior?.state !== 'imported') {
      results.push({
        bookingId: booking.booking_id,
        state: 'waiting_for_original_import',
      });
      continue;
    }
    const ad = await match(booking.affiliate_ref, booking.partner, env);
    if (
      kind !== 'retraction' &&
      (!ad ||
        ad.revoked_at ||
        !ad.identifier_cipher ||
        ad.test_only ||
        ad.expires_at <= now(env).toISOString())
    ) {
      await env.DB.prepare(
        'UPDATE bookings SET import_status=?,hold_reason=? WHERE id=?',
      )
        .bind('held', 'CONSENT_OR_IDENTIFIER_UNAVAILABLE', booking.id)
        .run();
      continue;
    }
    if (kind === 'retraction' && ad?.identifier_kind === 'wbraid') {
      // Google Ads cannot retract WBRAID conversions. Never silently claim success.
      await env.DB.prepare(
        'UPDATE bookings SET import_status=?,hold_reason=? WHERE id=?',
      )
        .bind(
          'held',
          'WBRAID_RETRACTION_UNSUPPORTED_REVIEW_REQUIRED',
          booking.id,
        )
        .run();
      continue;
    }
    const id = existing?.id || random('up_');
    const claim = existing
      ? await env.DB.prepare(
          "UPDATE uploads SET state='sending' WHERE id=? AND state='retryable'",
        )
          .bind(id)
          .run()
      : await env.DB.prepare(
          'INSERT OR IGNORE INTO uploads(id,booking_key,payload_hash,kind,state,created_at) VALUES(?,?,?,?,?,?)',
        )
          .bind(
            id,
            booking.id,
            booking.payload_hash,
            kind,
            'sending',
            now(env).toISOString(),
          )
          .run();
    if (!claim.meta?.changes) continue;
    let state = 'failed',
      requestId = null,
      errorCode = null;
    try {
      let url,
        payload,
        headers = {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        };
      if (kind === 'retraction') {
        if (!env.GOOGLE_ADS_DEVELOPER_TOKEN)
          fail('ADS_ADJUSTMENT_AUTH_REQUIRED');
        const action =
          booking.partner === 'getyourguide'
            ? env.GOOGLE_GYG_ACTION_ID
            : env.GOOGLE_EXPEDIA_ACTION_ID;
        url =
          'https://googleads.googleapis.com/v26/customers/7176500137:uploadConversionAdjustments';
        headers['developer-token'] = env.GOOGLE_ADS_DEVELOPER_TOKEN;
        if (env.GOOGLE_LOGIN_CUSTOMER_ID)
          headers['login-customer-id'] = env.GOOGLE_LOGIN_CUSTOMER_ID;
        payload = {
          partialFailure: true,
          conversionAdjustments: [
            {
              conversionAction:
                'customers/7176500137/conversionActions/' + action,
              adjustmentType: 'RETRACTION',
              orderId: booking.partner + '-' + booking.booking_id,
              adjustmentDateTime: now(env)
                .toISOString()
                .replace('T', ' ')
                .replace(/\.\d{3}Z$/, '+00:00'),
            },
          ],
        };
      } else {
        url = 'https://datamanager.googleapis.com/v1/events:ingest';
        payload = eventPayload(
          booking,
          ad,
          await open(ad.identifier_cipher, env),
          env,
        );
      }
      const response = await (env.__fetch || fetch)(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      requestId = typeof data.requestId === 'string' ? data.requestId : null;
      if (kind === 'retraction')
        state =
          response.ok &&
          !data.partialFailureError &&
          data.results?.[0]?.orderId ===
            booking.partner + '-' + booking.booking_id
            ? 'retracted'
            : response.status === 429 || response.status >= 500
              ? 'retryable'
              : 'failed';
      else
        state =
          response.ok && requestId
            ? 'accepted'
            : response.status === 429 || response.status >= 500
              ? 'retryable'
              : 'failed';
      if (['failed', 'retryable'].includes(state))
        errorCode = String(
          data.error?.status ||
            (data.partialFailureError
              ? 'GOOGLE_ADJUSTMENT_FAILED'
              : 'GOOGLE_REQUEST_FAILED'),
        )
          .replace(/[^A-Z0-9_]/g, '')
          .slice(0, 100);
    } catch (error) {
      state = error.code ? 'failed' : 'retryable';
      errorCode = error.code || 'TRANSPORT_RETRY_REQUIRED';
    }
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE uploads SET state=?,request_id=?,error_code=? WHERE id=?',
      ).bind(state, requestId, errorCode, id),
      env.DB.prepare(
        'UPDATE bookings SET import_status=?,hold_reason=? WHERE id=? AND payload_hash=?',
      ).bind(state, errorCode, booking.id, booking.payload_hash),
    ]);
    results.push({
      bookingId: booking.booking_id,
      state,
      requestId,
      errorCode,
    });
  }
  return { state: 'processed', results };
}
async function cleanup(env) {
  await env.DB.prepare(
    "UPDATE uploads SET state='retryable' WHERE state='sending' AND created_at<?",
  )
    .bind(new Date(now(env).getTime() - 3600000).toISOString())
    .run();
  await env.DB.prepare(
    "UPDATE bookings SET import_status='retryable' WHERE id IN (SELECT booking_key FROM uploads WHERE state='retryable') AND import_status NOT IN ('retraction_ready','held')",
  ).run();
  await env.DB.prepare(
    'UPDATE ad_clicks SET identifier_cipher=NULL,identifier_hash=NULL WHERE expires_at<?',
  )
    .bind(now(env).toISOString())
    .run();
}
export async function handle(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  try {
    if (url.pathname === '/health' && request.method === 'GET')
      return json({
        service: 'banffbound-attribution',
        formatVersion: 1,
        importsEnabled: env.IMPORTS_ENABLED === 'true',
        expediaReferencesEnabled: env.EXPEDIA_REFERENCES_ENABLED === 'true',
      });
    if (request.method === 'OPTIONS') {
      if (!ORIGINS.has(origin))
        return json({ error: 'ORIGIN_NOT_ALLOWED' }, 403);
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
          Vary: 'Origin',
        },
      });
    }
    if (request.method !== 'POST')
      return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
    if (url.pathname.startsWith('/v1/admin/')) {
      if (!authorized(request, env))
        return json({ error: 'UNAUTHORIZED' }, 401);
      if (url.pathname === '/v1/admin/bookings') {
        const input = await body(request);
        return json({ results: await recordBookings(input.bookings, env) });
      }
      if (url.pathname === '/v1/admin/process')
        return json(await uploadReady(env));
      if (url.pathname === '/v1/admin/summary') {
        const results = (
          await env.DB.prepare(
            'SELECT partner,status,import_status,currency,COUNT(*) AS bookings,SUM(commission_minor) AS commission_minor FROM bookings GROUP BY partner,status,import_status,currency',
          ).all()
        ).results;
        return json({ groups: results });
      }
      return json({ error: 'NOT_FOUND' }, 404);
    }
    if (!ORIGINS.has(origin)) return json({ error: 'ORIGIN_NOT_ALLOWED' }, 403);
    if (url.pathname === '/v1/clicks') {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const minute = Math.floor(now(env).getTime() / 60000);
      const key = minute + ':' + ip;
      const count = (rateWindows.get(key) || 0) + 1;
      rateWindows.set(key, count);
      if (rateWindows.size > 1000)
        for (const k of rateWindows.keys())
          if (!k.startsWith(minute + ':')) rateWindows.delete(k);
      if (count > 30) return json({ error: 'RATE_LIMITED' }, 429, origin);
      return json(await capture(await body(request), env), 200, origin);
    }
    if (url.pathname === '/v1/revoke') {
      const input = await body(request);
      if (!/^bba1_[A-Za-z0-9_-]{22}$/.test(input.adRef || ''))
        fail('INVALID_AD_REFERENCE');
      const stamp = now(env).toISOString();
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE ad_clicks SET revoked_at=?,identifier_cipher=NULL,identifier_hash=NULL WHERE id=?',
        ).bind(stamp, input.adRef),
        env.DB.prepare(
          'UPDATE affiliate_refs SET revoked_at=? WHERE ad_click_id=?',
        ).bind(stamp, input.adRef),
      ]);
      return json({ revoked: true }, 200, origin);
    }
    return json({ error: 'NOT_FOUND' }, 404, origin);
  } catch (error) {
    return json(
      { error: error.code || 'REQUEST_FAILED' },
      error.code ? 400 : 500,
      ORIGINS.has(origin) ? origin : null,
    );
  }
}
export default {
  fetch: handle,
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        await cleanup(env);
        await uploadReady(env);
      })(),
    );
  },
};
