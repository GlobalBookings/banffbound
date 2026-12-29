// Inspect the actual Hermes payload and Expo runtime from a trusted local build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { widgetTimeline } from '../../src/lib/itinerary.ts';
import { createDefaultState } from '../../src/lib/trip.ts';
const [bundle, runtime] = process.argv.slice(2);
const binary = fs.readFileSync(bundle);
for (const label of ['NextStop', 'updateTimeline', 'Your next stop', 'Open My Trip'])
  assert.ok(binary.includes(label), 'Missing iOS widget implementation: ' + label);
const end = binary.indexOf('Your next stop');
const start = binary.lastIndexOf('function(props){', end);
const stop = binary.indexOf('});}', end);
assert.ok(
  start >= 0 && stop > end && stop - start < 3000,
  'Expected a serialized widget layout in the main app',
);
const layout = binary.subarray(start, stop + 4).toString('utf8');
const engine = vm.createContext({});
vm.runInContext(fs.readFileSync(runtime, 'utf8'), engine, { timeout: 3000 });
engine.__expoWidgetLayout = vm.runInContext('(' + layout + ')', engine, { timeout: 2000 });
const now = new Date('2027-07-03T14:00:00Z');
const trip = createDefaultState(now);
const offered = { ...trip, widget: true };
const booked = {
  ...offered,
  bookings: [
    {
      id: '123',
      date: '2027-07-03',
      time: '15:30',
      kind: 'return',
      title: 'private title',
      notes: 'private number',
      markedBooked: true,
    },
  ],
};
const cases = [
  {},
  widgetTimeline(trip, now)[0].props,
  widgetTimeline(offered, now)[0].props,
  widgetTimeline(booked, now)[0].props,
  widgetTimeline(booked, now).at(-1).props,
];
const output = [];
for (const family of ['systemSmall', 'systemMedium'])
  for (const colorScheme of ['dark', 'light'])
    for (const props of cases) {
      const tree = engine.__expoWidgetRender(props, { family, colorScheme, timestamp: +now });
      assert.equal(tree.type, 'VStackView');
      const values = Array.from(tree.props.children, (child) => {
        assert.equal(child.type, 'TextView');
        return child.props.text;
      });
      assert.deepEqual(values, [
        props.heading || 'BANFFBOUND',
        props.name || 'Your next stop',
        props.time || 'Open My Trip',
      ]);
      assert.ok(!JSON.stringify(tree).includes('private'));
      output.push({ family, colorScheme, values });
    }
assert.equal(cases[3].name, 'Return journey');
assert.equal(cases[1].name, 'Next stop is off');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
console.log(
  JSON.stringify(
    {
      passed: true,
      renderChecks: output.length,
      mainSha256: sha256(binary),
      runtimeSha256: sha256(fs.readFileSync(runtime)),
      layoutSha256: sha256(layout),
      examples: output.slice(0, 5),
      scope:
        'Hermes layout rendered with the embedded Expo JavaScript engine bundle. Does not verify iOS Home Screen presentation.',
    },
    null,
    2,
  ),
);
