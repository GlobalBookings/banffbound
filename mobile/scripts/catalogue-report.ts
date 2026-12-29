import { baseline, catalogueAt, readCorrections, handoff } from '../src/lib/catalogue';
import { commerceItems } from '../src/data/commerce.generated';
import { readFileSync } from 'node:fs';
import { banffDate } from '../src/lib/trip';
const today = banffDate();
const raw = readFileSync(process.argv[2] || '../public/visitor/catalogue.json', 'utf8');
const candidate = readCorrections(raw, { ...baseline, version: 0 }, today, true);
if (!candidate.version || candidate.version < baseline.version) throw Error('Rejected catalogue');
const view = catalogueAt(candidate, today);
const original = new Map(commerceItems.map((i) => [i.id, i]));
const changed = view.items
  .filter(
    (i) =>
      original.get(i.id)?.title !== i.title ||
      JSON.stringify(original.get(i.id)?.links) !== JSON.stringify(i.links),
  )
  .map((i) => i.id);
const removed = commerceItems
  .filter((i) => !view.items.some((item) => item.id === i.id))
  .map((i) => i.id);
const invalid = view.items.flatMap((i) =>
  i.links.filter((l) => !handoff(view.items, l.url, 'ios', i.section)).map((l) => l.id),
);
console.log(
  JSON.stringify(
    {
      today,
      version: candidate.version,
      expires: candidate.expires,
      paused: candidate.pauseOffers,
      count: view.items.length,
      changed,
      removed,
      invalid,
      scope: 'Editorial changes and URL checks. Availability and merchant credit are unverified.',
    },
    null,
    2,
  ),
);
if (view.expired || invalid.length) process.exitCode = 1;
