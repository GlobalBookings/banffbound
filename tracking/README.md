# BanffBound booking attribution

The website sends an advertising-consented Google click ID to the dedicated Cloudflare Worker. D1 stores the identifier encrypted for 90 days and returns an opaque browser handle plus a separate opaque publisher reference for each partner and page. IDs never enter partner URLs or GA4 event parameters. Native generated referral links continue to work without consent, JavaScript, storage or the attribution service. A click made before the asynchronous capture finishes uses the normal referral and cannot be joined individually.

GetYourGuide receives `bbg1_…` in `cmp`; its booking report returns this as Campaign. Expedia receives `bbe1_…` in the official Partnerize `pubref` path, with the existing camref, creative, adref and exact merchant destination. The forward handoff was verified to preserve pubref into Expedia's owned partner endpoint. **Creator Hub returning pubref in an account-accessible booking report remains unverified. Do not infer an Expedia match without that returned field.** Expedia says Creator Hub does not offer a public API or Partnerize report access for this account.

## Account separation and values

Google Ads client 7176500137 has separate, secondary `UPLOAD_CLICKS` actions:

- GetYourGuide - Confirmed commission: 7928399166
- Expedia - Confirmed commission: 7928387279

Existing outbound-click conversion settings and campaign bidding/budgets are unchanged. These sale actions use actual reported commission and its currency, never ticket price, hotel booking value, predicted revenue or the outbound-click proxy. Pending commissions are held until the report marks them completed/approved/paid/confirmed. Source states must be verified as earned commission before normalization; a report's Completed travel status is not a promise of cash paid.

Google click-based imports have a finite attribution window (90 days configured). A long-future trip confirmed outside that window remains in the ledger as held; do not backdate a confirmation or guess another click. The conversion timestamp is when a confirmed commission is first observed, not an invented time from a date-only report. Never backfill old generic campaign labels by matching time/product.

## Services and activation

- Worker: https://banffbound-attribution.jack-de7.workers.dev
- D1: `banffbound-attribution`, binding DB; schema in worker/schema.sql.
- Hourly Worker trigger retries transport/server errors, checks Data Manager diagnostics after at least 30 minutes, and clears expired ad identifiers.
- `IMPORTS_ENABLED` must remain false until Data Manager API is enabled in the OAuth project, a separately granted `datamanager` plus `adwords` token is installed, and a validation-only request succeeds. Enabling uploads alone does not acquire partner reports.
- The existing Google token has no Data Manager scope. Use the local authorization installer; do not overwrite or print the existing agents token.
- Required Worker secrets: ADMIN_TOKEN, CLICK_ENCRYPTION_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_ADS_DEVELOPER_TOKEN; optional GOOGLE_LOGIN_CUSTOMER_ID. Keys and account receipts stay in ignored research/private, never Git or a browser URL.
- Set EXPEDIA_REFERENCES_ENABLED true to capture unique refs even while returned report access is unresolved. This does not imply verified end-to-end Expedia reporting.

## Reconcile source reports

Use an authenticated browser or a supported partner export/API to collect only the fields below. The local browser automation depends on this Mac running Codex with Chrome connected and signed in. It is not a partner webhook or a server-side reporting API. Report daily; revisit all uniquely tagged bookings for later status/value changes. Preserve each source receipt privately. Never extract hidden application state, cookies or unsupported network endpoints.

```json
{"bookings":[{"partner":"getyourguide","bookingId":"EXAMPLE123","reference":"bbg1_abcdefghijklmnopqrstuv","status":"completed","commission":10.44,"currency":"GBP","bookedAt":"2026-12-03","travelAt":"2026-12-03"}]}
```

The example is documentation only; never submit it as a real sale. Expedia uses partner `expedia` and its returned `bbe1_…` publisher reference. Include a stable provider booking/transaction ID. Omit traveler names, email, payment details and total booking value. Dates are YYYY-MM-DD or ISO with timezone. Do not convert currencies by guessing.

```sh
export BANFF_ATTRIBUTION_SECRETS=/absolute/private/path/worker-secrets.json
node tracking/reconcile.mjs bookings /absolute/private/path/verified-bookings.json
node tracking/reconcile.mjs summary
```

The Worker holds unmatched, unconsented, expired, test, pending, zero and canceled records. Exact partner/reference joins only. Stable transaction IDs prevent duplicates and allow later commission restatements. An ingest request receipt is `accepted`, not `imported`; only successful destination diagnostics mark it imported. Failed/partial diagnostics stay visible for review. Canceled previously imported GCLID/GBRAID bookings use Google Ads order-ID retractions. Google does not support WBRAID retractions; these remain a review-required exception. Other policy/window failures are held rather than reported as successful. Do not fabricate a live sale to test the system.

## Verify and deploy

```sh
node scripts/check-booking-attribution.mjs
node scripts/check-consent.mjs
node scripts/check-hotel-conversions.mjs
```

Deploy Worker with Wrangler from tracking/worker; apply schema.sql only on initial provisioning. Deploy the Astro site through the normal main-branch DigitalOcean release. Confirm live build-info revision, consented publisher refs and denied/native links. Synthetic `TEST_ONLY_…` click IDs are permanently excluded from Google uploads. No test booking should be sent to either partner or Google.
