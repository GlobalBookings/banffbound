import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";
import vm from "node:vm";
import {
  handle,
  normalizeBooking,
  eventPayload,
} from "../tracking/worker/index.js";

// Run the production SQL against SQLite (also available on Node 20 CI).
const dir = mkdtempSync(join(tmpdir(), "banff-attribution-"));
const python = `import json,sqlite3,sys
x=json.load(sys.stdin); c=sqlite3.connect(x['file']); c.row_factory=sqlite3.Row
if 'schema' in x: c.executescript(x['schema']); out=[]
else:
 out=[]
 for s in x['statements']:
  q=c.execute(s['sql'],s['args']); rows=[dict(r) for r in q.fetchall()] if q.description else []
  out.append({'results':rows,'meta':{'changes':max(q.rowcount,0)}})
c.commit(); print(json.dumps(out))`;
function dbCall(statements, schema) {
  const out = spawnSync("python3", ["-c", python], {
    input: JSON.stringify({ file: join(dir, "db.sqlite"), statements, schema }),
    encoding: "utf8",
  });
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}
class Statement {
  constructor(sql, args = []) {
    this.sql = sql;
    this.args = args;
  }
  bind(...args) {
    return new Statement(this.sql, args);
  }
  async first() {
    return dbCall([this])[0].results[0] || null;
  }
  async all() {
    return dbCall([this])[0];
  }
  async run() {
    return dbCall([this])[0];
  }
}
const DB = {
  prepare: (sql) => new Statement(sql),
  batch: async (statements) => dbCall(statements),
};
dbCall([], readFileSync("tracking/worker/schema.sql", "utf8"));
let ingestCount = 0,
  adjustmentCount = 0,
  diagnosticState = "PROCESSING",
  lastPayload;
const env = {
  DB,
  ADMIN_TOKEN: "local-test-admin",
  CLICK_ENCRYPTION_KEY: Buffer.alloc(32, 17).toString("base64url"),
  EXPEDIA_REFERENCES_ENABLED: "true",
  IMPORTS_ENABLED: "true",
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "test",
  GOOGLE_REFRESH_TOKEN: "test",
  GOOGLE_GYG_ACTION_ID: "123",
  GOOGLE_EXPEDIA_ACTION_ID: "456",
  GOOGLE_ADS_DEVELOPER_TOKEN: "test",
  __now: "2026-12-03T12:00:00.000Z",
  __fetch: async (url, init = {}) => {
    if (url.includes("oauth2.googleapis.com"))
      return Response.json({
        access_token: "fake",
        scope:
          "https://www.googleapis.com/auth/datamanager https://www.googleapis.com/auth/adwords",
      });
    if (url.includes("events:ingest")) {
      ingestCount++;
      lastPayload = JSON.parse(init.body);
      return Response.json({ requestId: "request-" + ingestCount });
    }
    if (url.includes("requestStatus:retrieve"))
      return Response.json({
        requestStatusPerDestination: [{ requestStatus: diagnosticState }],
      });
    if (url.includes("uploadConversionAdjustments")) {
      adjustmentCount++;
      const input = JSON.parse(init.body);
      assert.equal(input.partialFailure, true);
      return Response.json({
        results: [{ orderId: input.conversionAdjustments[0].orderId }],
      });
    }
    throw Error("Unexpected transport");
  },
};
async function call(
  path,
  data,
  admin = false,
  origin = "https://banffbound.com",
) {
  const response = await handle(
    new Request("https://service.test" + path, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(admin ? { Authorization: "Bearer " + env.ADMIN_TOKEN } : {}),
      },
      body: JSON.stringify(data),
    }),
    env,
  );
  return { status: response.status, ...(await response.json()) };
}
const booking = (
  id,
  reference,
  status = "completed",
  commission = 10.44,
  partner = "getyourguide",
) => ({
  partner,
  bookingId: id,
  reference,
  status,
  commission,
  currency: "GBP",
  bookedAt: "2026-12-03",
});
try {
  assert.equal(
    (await call("/v1/clicks", { gclid: "ActualLookingId123" })).error,
    "ADVERTISING_CONSENT_REQUIRED",
  );
  assert.equal(
    (
      await call(
        "/v1/clicks",
        { advertisingConsent: true, gclid: "ActualLookingId123" },
        false,
        "https://evil.test",
      )
    ).status,
    403,
  );
  const captured = await call("/v1/clicks", {
    advertisingConsent: true,
    gclid: "ActualLookingId123",
    pagePath: "/blog/banff-gondola-guide/",
  });
  assert.match(captured.refs.getyourguide, /^bbg1_/);
  assert.match(captured.refs.expedia, /^bbe1_/);
  const saved = await DB.prepare("SELECT * FROM ad_clicks WHERE id=?")
    .bind(captured.adRef)
    .first();
  assert.ok(
    !JSON.stringify(saved).includes("ActualLookingId123"),
    "Raw Google IDs are encrypted at rest.",
  );
  const repeated = await call("/v1/clicks", {
    advertisingConsent: true,
    gclid: "ActualLookingId123",
    pagePath: "/hotels/",
  });
  assert.equal(repeated.adRef, captured.adRef);
  assert.notEqual(repeated.refs.getyourguide, captured.refs.getyourguide);
  assert.equal(
    (await call("/v1/admin/bookings", { bookings: [] })).status,
    401,
  );
  let recorded = await call(
    "/v1/admin/bookings",
    {
      bookings: [
        booking("GYGPENDING", captured.refs.getyourguide, "pending"),
        booking("GYGCANCELED", captured.refs.getyourguide, "canceled"),
        booking("GYGUNMATCHED", "banffbound_gondola_tickets"),
        booking("GYGCOMPLETE", captured.refs.getyourguide),
        booking(
          "EXPEDIA123",
          captured.refs.expedia,
          "approved",
          28.58,
          "expedia",
        ),
      ],
    },
    true,
  );
  assert.deepEqual(
    recorded.results.map((r) => r.state),
    ["held", "held", "held", "ready", "ready"],
  );
  assert.equal(
    (
      await call(
        "/v1/admin/bookings",
        { bookings: [booking("GYGCOMPLETE", null)] },
        true,
      )
    ).results[0].duplicate,
    true,
    "Missing reference can inherit a previously verified join.",
  );
  assert.equal(
    (
      await call(
        "/v1/admin/bookings",
        { bookings: [booking("GYGCOMPLETE", repeated.refs.getyourguide)] },
        true,
      )
    ).error,
    "BOOKING_REFERENCE_CHANGED",
  );
  const test = await call("/v1/clicks", {
    advertisingConsent: true,
    gclid: "TEST_ONLY_synthetic123",
  });
  assert.equal(
    (
      await call(
        "/v1/admin/bookings",
        { bookings: [booking("GYGTESTREF", test.refs.getyourguide)] },
        true,
      )
    ).results[0].reason,
    "TEST_RECORD_NEVER_UPLOAD",
  );
  await call("/v1/admin/process", {}, true);
  assert.equal(
    ingestCount,
    2,
    "Only exact, confirmed, consented non-test bookings are uploaded.",
  );
  assert.equal(lastPayload.events[0].conversionValue, 28.58);
  assert.equal(lastPayload.events[0].currency, "GBP");
  assert.equal(lastPayload.events[0].transactionId, "expedia-EXPEDIA123");
  assert.equal(lastPayload.events[0].adIdentifiers.gclid, "ActualLookingId123");
  assert.equal(
    (
      await DB.prepare(
        "SELECT import_status FROM bookings WHERE id='getyourguide:GYGCOMPLETE'",
      ).first()
    ).import_status,
    "accepted",
    "HTTP acceptance is not import success.",
  );
  await call("/v1/admin/process", {}, true);
  assert.equal(
    ingestCount,
    2,
    "Duplicate processing never creates another upload.",
  );
  env.__now = "2026-12-03T12:31:00.000Z";
  await call("/v1/admin/process", {}, true);
  assert.equal(
    (
      await DB.prepare(
        "SELECT import_status FROM bookings WHERE id='getyourguide:GYGCOMPLETE'",
      ).first()
    ).import_status,
    "accepted",
  );
  diagnosticState = "SUCCESS";
  env.__now = "2026-12-03T13:02:00.000Z";
  await call("/v1/admin/process", {}, true);
  assert.equal(
    (
      await DB.prepare(
        "SELECT import_status FROM bookings WHERE id='getyourguide:GYGCOMPLETE'",
      ).first()
    ).import_status,
    "imported",
  );
  await call(
    "/v1/admin/bookings",
    {
      bookings: [
        booking("GYGCOMPLETE", captured.refs.getyourguide, "completed", 9.12),
      ],
    },
    true,
  );
  await call("/v1/admin/process", {}, true);
  assert.equal(lastPayload.events[0].conversionValue, 9.12);
  assert.equal(
    lastPayload.events[0].transactionId,
    "getyourguide-GYGCOMPLETE",
    "Commission updates retain the transaction ID.",
  );
  env.__now = "2026-12-03T14:03:00.000Z";
  await call("/v1/admin/process", {}, true);
  await call(
    "/v1/admin/bookings",
    {
      bookings: [
        booking("GYGCOMPLETE", captured.refs.getyourguide, "canceled", 9.12),
      ],
    },
    true,
  );
  await call("/v1/admin/process", {}, true);
  assert.equal(adjustmentCount, 1);
  assert.equal(
    (
      await DB.prepare(
        "SELECT import_status FROM bookings WHERE id='getyourguide:GYGCOMPLETE'",
      ).first()
    ).import_status,
    "retracted",
  );
  await call("/v1/revoke", { adRef: captured.adRef });
  assert.equal(
    (
      await DB.prepare("SELECT identifier_cipher FROM ad_clicks WHERE id=?")
        .bind(captured.adRef)
        .first()
    ).identifier_cipher,
    null,
  );
  assert.equal(
    (
      await call("/v1/clicks", {
        advertisingConsent: true,
        adRef: captured.adRef,
      })
    ).error,
    "ATTRIBUTION_EXPIRED",
  );
  assert.throws(
    () =>
      normalizeBooking(
        { ...booking("GYGINVALID", null), bookedAt: "customer@email.test" },
        env.__now,
      ),
    /INVALID_REPORT_DATE/,
  );
  assert.throws(
    () =>
      normalizeBooking(
        { ...booking("GYGINVALID", null), commission: -3 },
        env.__now,
      ),
    /INVALID_COMMISSION/,
  );
  assert.equal(
    eventPayload(
      {
        partner: "getyourguide",
        booking_id: "GYG123",
        first_confirmed_at: env.__now,
        commission_minor: 1044,
        currency: "GBP",
      },
      { identifier_kind: "gclid" },
      "id",
      env,
    ).events[0].conversionValue,
    10.44,
  );
  const expired = await call("/v1/clicks", {
    advertisingConsent: true,
    gclid: "SeparateClickId12345",
  });
  env.__now = "2027-04-01T00:00:00.000Z";
  assert.equal(
    (
      await call(
        "/v1/admin/bookings",
        { bookings: [booking("GYGTOOLATE", expired.refs.getyourguide)] },
        true,
      )
    ).results[0].reason,
    "GOOGLE_ATTRIBUTION_WINDOW_EXPIRED",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const { outputFiles } = await build({
  stdin: {
    contents:
      "export * from './src/scripts/bookingAttribution.js'; export { expediaDestination } from './src/lib/expediaLinks'; export { safeTrackingUrl } from './src/scripts/consent.js';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  globalName: "Test",
});
const context = {
  URL,
  console,
  window: { location: { href: "https://banffbound.com/hotels/" } },
};
vm.runInNewContext(outputFiles[0].text, context);
const api = context.Test;
const refs = {
  getyourguide: "bbg1_abcdefghijklmnopqrstuv",
  expedia: "bbe1_abcdefghijklmnopqrstuv",
};
const gyg = api.bookingHref(
  "https://www.getyourguide.com/banff-l284/gondola-t256607/?partner_id=QW960HO&cmp=old",
  refs,
);
assert.equal(new URL(gyg).searchParams.get("cmp"), refs.getyourguide);
assert.equal(
  api.bookingHref(
    "https://www.getyourguide.com.evil.test/?partner_id=QW960HO",
    refs,
  ),
  null,
);
assert.equal(
  api.bookingHref(
    "https://www.getyourguide.com/c/privacy-policy/?partner_id=QW960HO",
    refs,
  ),
  null,
);
const expedia = api.bookingHref(
  "https://www.expedia.ca/Banff-Hotels-Fairmont-Banff-Springs.h13652.Hotel-Information?camref=1101l3MtWX",
  refs,
);
assert.match(expedia, /^https:\/\/prf\.hn\/click\/camref:1101l3MtWX\//);
assert.ok(api.expediaDestination(expedia).pathname.includes(".h13652."));
assert.ok(
  !api.safeTrackingUrl(expedia).includes("bbe1_"),
  "Opaque references never enter GA4 URLs, including CTA events.",
);
assert.equal(
  api.bookingHref(
    "https://www.expedia.ca/Hotel-Search?camref=another-publisher",
    refs,
  ),
  null,
);
assert.equal(
  api.googleArrival("https://banffbound.com/?gclid=ActualLookingId123").gclid,
  "ActualLookingId123",
);
assert.equal(api.googleArrival("https://banffbound.com/?gclid=short"), null);
console.log(
  "Booking attribution checks passed: consent/origin gating, encryption, exact partner joins, commission values, duplicate and test exclusions, diagnostic receipts, restatements, retractions, expiry, native URLs and GA4 reference minimization.",
);
