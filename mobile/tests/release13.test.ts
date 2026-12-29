import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, readCorrections, catalogueAt, handoff } from '../src/lib/catalogue';
import { safeCommerceUrl, isAllowedCommerceUrl } from '../src/lib/commerce';
import { commerceItems } from '../src/data/commerce.generated';
import { defaultParkPassInputs } from '../src/data/parkPass.generated';
import {
  createDefaultState,
  decodeState,
  removeTripDay,
  exportTripPack,
  importTripPack,
  tripToText,
  addCalendarDays,
} from '../src/lib/trip';
import { admissionGuidance } from '../src/lib/admission';
import { pins, pinById, stopKey, addStop, dayStops, stopDirections } from '../src/lib/places';
import { filterMapPoints, lakeTransport } from '../src/lib/map';
import { dayCode, parseDay, appendDay, dayOrigin, publicNames } from '../src/lib/publicDay';
import { lakeDay, lakeDefault, reservation } from '../src/lib/lake';
import { agenda, dayCards, widgetTimeline } from '../src/lib/itinerary';
import { planBookingReminders } from '../src/lib/reminders';
import { makeOfflineBundle, readDaySnapshot } from '../src/lib/offlineBundle';
const now = new Date('2027-07-03T15:00:00Z');
const fresh = () => createDefaultState(now);
const version = baseline.version + 1;
const baseView = catalogueAt(baseline, '2027-01-01');
test('12 retired URLs denied at the final handoff as well as catalogue presentation', () => {
  const bad = commerceItems.flatMap((i) => i.links).filter((l) => !safeCommerceUrl(l));
  assert.equal(bad.length, 12);
  for (const l of bad) {
    assert.equal(isAllowedCommerceUrl(l.url), false);
    assert.ok(!JSON.stringify(baseView.items).includes(l.url));
    assert.equal(handoff(baseView.items, l.url, 'ios', 'map'), null);
  }
  for (const id of ['738880', '916190', '256607'])
    assert.equal(baseView.items.filter((i) => i.id === 'gyg-' + id).length, 1);
  for (const id of ['hotel-post-hotel-spa', 'hotel-hi-lake-louise-alpine-centre']) {
    const i = baseView.items.find((x) => x.id === id)!;
    assert.equal(i.status, 'reference-only');
    assert.equal(i.links.find((l) => l.affiliate)?.kind, 'search');
    assert.match(i.summary, /other stays in Lake Louise/);
    assert.match(i.links.find((l) => l.affiliate)!.label, /alternatives/);
  }
  assert.equal(baseView.items.filter((i) => / (?:Up to|Max)$/.test(i.title)).length, 0);
});
test('a damaged or stale update cannot reverse a validated withdrawal or inject a URL', () => {
  const raw = { ...baseline, version, withdrawn: ['gyg-256607'] };
  const last = readCorrections(JSON.stringify(raw), baseline, '2027-01-01');
  assert.equal(last.version, version);
  for (const patch of [
    { version: 1 },
    { titles: { 'gyg-256607': 'https://bad.invalid' } },
    { withdrawn: ['unknown'] },
    { expires: '2026-01-01' },
    { pauseOffers: 'no' },
    { checked: '2027-01-50' },
    { links: ['x'] },
  ]) {
    assert.equal(
      readCorrections(JSON.stringify({ ...raw, version: version + 1, ...patch }), last, '2027-01-01'),
      last,
    );
  }
  assert.equal(readCorrections('corrupt', last, '2027-01-01'), last);
  const view = catalogueAt(last, '2027-01-01');
  assert.equal(
    view.items.some((i) => i.id === 'gyg-256607' || baseline.withdrawn.includes(i.id)),
    false,
  );
  for (const v of [
    catalogueAt(last, '2028-01-01'),
    catalogueAt({ ...last, pauseOffers: true }, '2027-01-01'),
  ]) {
    assert.ok(v.items.length > 0);
    assert.ok(!v.items.some((i) => i.links.some((l) => l.affiliate)));
  }
});
test('all active links are allowlisted after handoff and GYG placement tags contain no trip fields', () => {
  for (const item of baseView.items)
    for (const l of item.links) {
      const out = handoff(baseView.items, l.url, 'ios', item.section)!;
      assert.ok(out && isAllowedCommerceUrl(out), item.id);
      assert.equal(new URL(out).pathname, new URL(l.url).pathname);
      if (l.provider === 'GetYourGuide')
        assert.equal(new URL(out).searchParams.get('cmp'), 'bb_ios_' + item.section);
      else assert.equal(out, l.url);
    }
  const l = baseView.items[0].links[0];
  assert.match(handoff(baseView.items, l.url, 'web', 'map')!, /cmp=bb_web_map/);
  assert.match(handoff(baseView.items, l.url, 'ios', 'lakes')!, /cmp=bb_ios_lakes/);
  assert.equal(handoff(baseView.items, l.url + '&notes=private', 'ios', 'map'), null);
});
test('July, off-season, both 2027 admission boundaries, partial dates and mixed parties', () => {
  assert.equal(fresh().trip.season, 'summer');
  assert.equal(createDefaultState(new Date('2027-01-01T21:00Z')).trip.season, 'winter');
  for (const date of ['2027-06-18', '2027-09-06'])
    assert.match(admissionGuidance(date, 1, defaultParkPassInputs, 'all').guidance, /CAD 0/);
  for (const date of ['2027-06-17', '2027-09-07', '2028-07-01'])
    assert.equal(admissionGuidance(date, 1, defaultParkPassInputs, 'all').applies, false);
  assert.match(admissionGuidance('2027-06-17', 2, defaultParkPassInputs, 'all').guidance, /part/);
  assert.equal(admissionGuidance('2027-07-03', 3, defaultParkPassInputs, 'mixed').comparison, null);
  assert.equal(admissionGuidance('2027-07-03', 3, defaultParkPassInputs, 'unknown').comparison, null);
  assert.equal(
    admissionGuidance('2027-07-03', 3, defaultParkPassInputs, 'none').comparison?.rows[0].amountCents,
    7350,
  );
});
test('route and facility synonyms agree and the Bison has one stable key', () => {
  for (const q of ['toilet', 'WC', 'washroom', 'washrooms', 'rest room', 'restroom', 'bathrooms'])
    assert.equal(filterMapPoints(pins, { query: q }).length, 132);
  for (const q of ['8X', 'Roam 8x', 'Lake Louise shuttle', 'Moraine Lake bus']) {
    assert.ok(lakeTransport(q));
    const m = filterMapPoints(pins, { query: q });
    assert.ok(m.length && m.every((p) => p.category === 'transit'));
  }
  assert.equal(pins.length, pinById.size);
  const local = filterMapPoints(pins, {
    query: 'Public Washrooms',
    area: 'louise',
    categories: ['toilets'],
  });
  assert.equal(local.length, 24);
  assert.equal(local[0].id, 'osm-node-1623434017');
  const p = filterMapPoints(pins, { query: 'Bison' })[0];
  assert.equal(stopKey(p), 'the-bison-restaurant');
  assert.match(p.menuUrl!, /thebison.ca/);
  assert.match(stopDirections(stopKey(p))!, /maps.apple.com/);
});
test('v1 migration, day two meal, supporting stops on a full day and deletion shift', () => {
  const { mode, widget, lake, stops, ...old } = fresh();
  old.budget.transport = 45;
  old.bookings = [
    {
      id: 'a',
      title: 'Private',
      notes: 'ABC123',
      time: '17:00',
      date: '2027-07-04',
      markedBooked: true,
    },
  ];
  let state = decodeState(JSON.stringify(old))!;
  assert.equal(state.widget, false);
  assert.equal(state.budget.transport, 45);
  state = addStop(state, 1, 'the-bison-restaurant');
  state = addStop(state, 1, 'whyte-museum');
  const parking = pins.find((p) => p.category === 'parking')!;
  state = addStop(state, 1, stopKey(parking));
  state = decodeState(JSON.stringify(state))!;
  assert.equal(state.dayPlaces['1:dinner'], 'the-bison-restaurant');
  assert.equal(state.stops[1][0], stopKey(parking));
  assert.ok(state.trip.days[1].length <= 3);
  const shifted = removeTripDay(state, 0);
  assert.equal(shifted.dayPlaces['0:dinner'], 'the-bison-restaurant');
  assert.equal(shifted.stops[0][0], stopKey(parking));
  assert.deepEqual(shifted.bookings, old.bookings);
});
test('summer and winter routing, Canmore change, connector eligibility and alert expiry', () => {
  const trip = fresh().trip;
  const route = (date: string, ticket: typeof lakeDefault.ticket, today = '2026-12-29') =>
    lakeDay(
      date,
      { ...trip, base: 'canmore' },
      { ...lakeDefault, moraine: true, accessible: true, ticket },
      today,
    );
  const jan = route('2027-01-03', 'roam');
  assert.match(jan.start, /Roam 3/);
  assert.match(jan.meet, /Ptarmigan/);
  assert.ok(jan.warnings.some((w) => w.includes('honoured')));
  assert.ok(!route('2027-01-03', 'roam', '2027-01-04').warnings.some((w) => w.includes('honoured')));
  assert.ok(!route('2027-01-04', 'roam').warnings.some((w) => w.includes('honoured')));
  assert.equal(route('2027-07-01', 'roam').connector, '');
  assert.match(route('2027-07-01', 'super').connector, /tent/);
  assert.match(route('2027-07-01', 'parks').meet, /1 Whitehorn/);
  assert.match(route('2027-07-01', 'early').access, /Alpine Start/);
  assert.match(route('2027-07-01', 'tour').meet, /voucher/);
  assert.equal(route('2027-07-01', 'none').release, true);
  assert.equal(route('2027-07-01', 'none', '2027-04-16').release, false);
  assert.equal(
    lakeDay('2027-07-01', { ...trip, transport: 'drive' }, lakeDefault, '2027-03-01').choice,
    'parks',
  );
});
test('day sharing leaks no free text, location, user booking titles or confirmation numbers', () => {
  const s = addStop(fresh(), 1, 'the-bison-restaurant');
  s.widget = true;
  s.remindersEnabled = true;
  s.bookings.push({
    id: 'secret-abc',
    title: 'secret-reference',
    date: '2027-07-04',
    time: '10:00',
    notes: 'secret-code',
    markedBooked: true,
  });
  const code = dayCode(s, 1);
  const reader = parseDay(dayOrigin + '#' + code);
  assert.deepEqual(reader?.names, ['Lake Louise lakeshore time', 'The Bison Restaurant']);
  assert.ok(!/secret|115\.57|51\.17|2027-07-04T/.test(code));
  assert.equal(parseDay('banffbound://day/' + code)?.date, '2027-07-04');
  for (const bad of [
    code + '.__proto__',
    code + '.' + code.split('.').at(-1),
    code.replace('0704', '0231'),
    'a'.repeat(800),
    code + '?confirmation=secret',
  ])
    assert.equal(parseDay(bad), null);
  assert.equal(Object.keys(publicNames).length, 1023);
  const original = fresh();
  const next = appendDay(original, code)!;
  assert.equal(next.trip.days.length, 4);
  assert.equal(original.trip.days.length, 3);
  assert.deepEqual(
    dayStops(next, 3).map((x) => x.name),
    reader?.names,
  );
  assert.deepEqual(next.bookings, []);
  for (const raw of [
    tripToText(s),
    exportTripPack(s),
    makeOfflineBundle(s, now.toISOString()),
    JSON.stringify(widgetTimeline(s, now)),
  ])
    assert.ok(!raw.includes('secret'));
  assert.equal(importTripPack(exportTripPack(s))?.widget, false);
  const b = JSON.parse(makeOfflineBundle(s, now.toISOString()));
  assert.match(b.days[1].trip.meet, /Ptarmigan/);
  assert.match(b.days[1].trip.back, /Banff/);
});
test('widget, return reminders and reservation tasks respect Banff time, order and opt-in', () => {
  const s = fresh();
  s.bookings = [
    {
      id: 'return',
      title: 'private',
      kind: 'return',
      date: '2027-07-03',
      time: '15:00',
      notes: 'private',
      markedBooked: true,
    },
    {
      id: 'past',
      title: 'private',
      date: '2027-07-03',
      time: '07:00',
      notes: 'private',
      markedBooked: false,
    },
  ];
  assert.equal(agenda(s, now).length, 1);
  assert.match(widgetTimeline(s, now)[0].props.name, /off/);
  s.widget = true;
  assert.match(widgetTimeline(s, now)[0].props.name, /Return/);
  const reminder = planBookingReminders(s.bookings, { now });
  assert.equal(reminder[0].at.toISOString(), '2027-07-03T20:30:00.000Z');
  assert.ok(!JSON.stringify(reminder).includes('private'));
  const release = planBookingReminders(
    [{ ...s.bookings[0], kind: 'reservation', date: reservation.date, time: reservation.time }],
    { now: new Date('2027-04-01') },
  );
  assert.equal(release[0].at.toISOString(), '2027-04-15T13:30:00.000Z');
  assert.equal(dayCards(s)[1].date, addCalendarDays(s.startDate, 1));
});

test('offline copies round-trip the selected route, reject tampering and expire across a replacement', () => {
  const s = fresh();
  s.lake = { ...lakeDefault, day: 1, ticket: 'parks', moraine: true, accessible: true };
  const stamp = now.toISOString(),
    raw = makeOfflineBundle(s, stamp);
  const snapshot = readDaySnapshot(raw, stamp);
  assert.match(snapshot![1].trip!.meet, /Whitehorn/);
  assert.match(snapshot![1].trip!.access, /accessible/);
  assert.equal(readDaySnapshot(raw.replace('Whitehorn', 'Other'), stamp), null);
  assert.equal(readDaySnapshot(raw, new Date(+now + 1000).toISOString()), null);
  assert.equal(readDaySnapshot('bad', stamp), null);
  assert.deepEqual(JSON.parse(exportTripPack(s)).state.lake, lakeDefault);
});
