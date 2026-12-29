// Run from mobile with node --import tsx release/ios-1.3/check-catalogue.mjs.
// Only the public BanffBound JSON endpoint is requested. No partner visits or attribution events.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import * as library from '../../src/lib/catalogue.ts';
import * as trips from '../../src/lib/trip.ts';
import * as commerce from '../../src/data/commerce.generated.ts';
const { baseline, catalogueAt, catalogueEndpoint, readCorrections, handoff } = library.default || library;
const { commerceItems } = commerce.default || commerce;
const { banffDate } = trips.default || trips;
const today = banffDate();
const dir = resolve(
  process.env.BB_REPORT_DIR ||
    fileURLToPath(new URL('../../../research/private/banffbound-ios-13/catalogue-history/', import.meta.url)),
);
const fingerprint = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const previousPath = join(dir, 'latest.json');
await mkdir(dir, { recursive: true, mode: 0o700 });
const last = await readFile(previousPath, 'utf8')
  .then(JSON.parse)
  .catch((e) => {
    if (e.code !== 'ENOENT') throw e;
    return null;
  });
const write = async (name, obj) => {
  const path = join(dir, name);
  await writeFile(path + '.tmp', JSON.stringify(obj, null, 2) + '\n', { mode: 0o600 });
  await rename(path + '.tmp', path);
};
async function getLive() {
  const response = await fetch(catalogueEndpoint + '?revisionWindow=' + Math.floor(Date.now() / 21600000), {
    signal: AbortSignal.timeout(18000),
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!response.ok || Number(response.headers.get('content-length')) > 64000)
    throw Error('Catalogue request refused or too large (' + response.status + ')');
  let data = '';
  for await (const chunk of response.body) {
    data += Buffer.from(chunk).toString('latin1');
    if (data.length > 64000) throw Error('Catalogue exceeds 64 KB');
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(data, 'latin1'));
}
const observation = {
  today,
  checkedAt: new Date().toISOString(),
  url: catalogueEndpoint,
  previousVersion: last?.manifest.version ?? null,
};
try {
  const raw = process.argv[2] ? await readFile(process.argv[2], 'utf8') : await getLive();
  const candidate = readCorrections(raw, { ...baseline, version: 0 }, today, true);
  if (!candidate.version || candidate.version < baseline.version)
    throw Error('Invalid or obsolete catalogue');
  const previous = last?.manifest || baseline;
  const normalized = (m) => ({
    ...m,
    withdrawn: [...m.withdrawn].sort(),
    titles: Object.entries(m.titles).sort(),
  });
  if (candidate.version < previous.version || candidate.checked < previous.checked)
    throw Error('Version or check date regressed');
  if (
    candidate.version === previous.version &&
    Object.keys(previous).some(
      (k) => JSON.stringify(normalized(previous)[k]) !== JSON.stringify(normalized(candidate)[k]),
    )
  )
    throw Error('Same version has different contents. Installed apps ignore it.');
  const view = catalogueAt(candidate, today);
  const items = view.items;
  const index = new Map(commerceItems.map((i) => [i.id, i]));
  const active = new Set(items.map((i) => i.id));
  const withdrawn = [...index.keys()].filter((id) => !active.has(id));
  const edited = items
    .filter(
      (i) => i.title !== index.get(i.id).title || fingerprint(i.links) !== fingerprint(index.get(i.id).links),
    )
    .map((i) => i.id);
  const signature = Object.fromEntries(items.map((i) => [i.id, fingerprint([i.title, i.links])]));
  const added = last ? items.filter((i) => !last.signature[i.id]).map((i) => i.id) : [];
  const removed = last ? Object.keys(last.signature).filter((id) => !active.has(id)) : [];
  const changed = last
    ? items.filter((i) => last.signature[i.id] && last.signature[i.id] !== signature[i.id]).map((i) => i.id)
    : [];
  const links = items.flatMap((i) => i.links.map((l) => ({ l, i })));
  const invalid = links.filter(({ l, i }) => !handoff(items, l.url, 'ios', i.section)).map(({ l }) => l.id);
  const issue = [];
  if (view.expired) issue.push('Catalogue expired. Booking buttons hidden.');
  else if (Date.parse(candidate.expires) - Date.parse(today) <= 14 * 86400000)
    issue.push('Editorial review due within 14 days.');
  if (candidate.pauseOffers) issue.push('Affiliate offers are paused.');
  if (invalid.length) issue.push('Handoff validation failed.');
  if (added.length) issue.push('Check newly visible or restored items.');
  const report = {
    ...observation,
    mode: process.argv[2] ? 'fixture' : 'live',
    version: candidate.version,
    expires: candidate.expires,
    paused: candidate.pauseOffers,
    count: items.length,
    links: links.length,
    affiliateLinks: links.filter(({ l }) => l.affiliate).length,
    invalid,
    comparedWithShippedSource: { withdrawn, edited },
    sincePreviousRun: { first: !last, added, removed, changed },
    issue,
    limits:
      'Editorial deltas and routing checks only. No partner requests, booking activity or visitor data.',
  };
  await write(today + '.json', report);
  if (!invalid.length) await write('latest.json', { ...observation, manifest: candidate, signature });
  console.log(JSON.stringify(report, null, 2));
  if (issue.length) process.exitCode = 1;
} catch (error) {
  const report = {
    ...observation,
    issue: [String(error.message).slice(0, 200)],
    status: 'unverified',
    lastGoodPreserved: !!last,
  };
  await write(today + '-error.json', report);
  console.error(JSON.stringify(report));
  process.exitCode = 1;
}
