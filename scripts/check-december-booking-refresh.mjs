import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from '@astrojs/compiler';

const read = path => readFile(path, 'utf8');
const winter = await read('src/pages/book/banff-winter-activities.astro');
const shuttles = await read('src/pages/shuttle-reservations.astro');
const camping = await read('src/pages/camping.astro');
const lakeComparison = await read('src/pages/moraine-lake-vs-lake-louise.astro');
const access = await read('src/data/parkingData.ts');
const passes = await read('src/pages/park-pass.astro');
for (const page of [winter, shuttles, camping, passes, lakeComparison]) {
  const output = await transform(page);
  assert.equal(output.diagnostics.filter(d => d.severity === 1).length, 0);
}
assert.match(winter, /scheduled December 16, 2026/);
assert.match(winter, /not confirmation of reopening/);
assert.match(winter, /December 19, with no Christmas Day service/);
assert.match(access, /scheduled through 16 December/);
assert.match(shuttles, /April 15 at 8 a.m. Alberta time/);
assert.match(shuttles, /not the first day buses run/);
assert.match(shuttles, /Consolation Lakes guided hike/);
assert.match(camping, /Jan 22 at 8 a.m. Alberta time/);
assert.match(camping, /Jan 25 at 8 a.m./);
assert.match(camping, /Village I"[\s\S]*?Seasonal · unserviced/);
assert.match(camping, /Village II"[\s\S]*?Year-round · electrical/);
assert.doesNotMatch(camping, /January 13, 2026/);
assert.match(lakeComparison, /closed to personal vehicles year-round/);
assert.match(lakeComparison, /Lake Connector/);
assert.doesNotMatch(lakeComparison, /6 AM|10–20 minutes|\$8 per person/);
assert.match(passes, /June 18 to September 6/);
assert.match(passes, /Canadian citizens and permanent residents/);
const data = JSON.parse(await read('src/data/banffExperienceGroups.json'));
assert.ok(JSON.stringify(data).includes('Trailglow on select winter dates'), 'Golden winter option');
assert.ok(JSON.stringify(data).includes('503 Golden Donald Upper Road'), 'Operator venue pin');
console.log('December booking, access, camping and park admission checks passed.');
