import type { TripPlan } from '../data/planner.generated';
export const sources = {
  access: 'https://parks.canada.ca/pn-np/ab/banff/visit/parkbus/louise',
  checkin: 'https://parks.canada.ca/pn-np/ab/banff/visit/parkbus/louise/faq',
  fees: 'https://parks.canada.ca/pn-np/ab/banff/visit/tarifs-fees',
  release: 'https://parks.canada.ca/voyage-travel/reserve',
  reserve: 'https://reservation.pc.gc.ca/',
  roam: 'https://roamtransit.com/schedules-routes/lake-louise-banff-express-route-8x/',
  connection: 'https://roamtransit.com/schedules-routes/canmore-banff-regional-route-3/',
  super: 'https://roamtransit.com/fares/reservations/super-pass-reservations/',
  audio: 'https://apps.apple.com/ca/app/id6831413559',
};
export const ticketNames = {
  none: 'Still looking',
  roam: 'Roam 8X',
  super: 'Reservable Super Pass',
  parks: 'Parks Canada',
  early: 'Alpine Start',
  tour: 'Commercial tour',
};
export type LakeChoice = {
  ticket: keyof typeof ticketNames;
  moraine: boolean;
  accessible: boolean;
  family: boolean;
  day: number;
};
export const lakeDefault: LakeChoice = {
  ticket: 'none',
  moraine: false,
  accessible: false,
  family: false,
  day: 0,
};
export const checked = '2026-12-29';
export const reservation = {
  date: '2027-04-15',
  time: '08:00',
  title: 'Recheck Parks Canada lake reservations',
  expires: '2027-04-15',
};
export function lakeDay(
  date: string,
  trip: Pick<TripPlan, 'base' | 'transport'>,
  c: LakeChoice,
  today: string,
) {
  const month = Number(date.slice(5, 7));
  const summer = month >= 5 && month <= 10;
  const moraineWindow = month >= 6 && month <= 10;
  const local = trip.base === 'louise',
    drive = trip.transport === 'drive',
    canmore = trip.base === 'canmore';
  const needMoraine = c.moraine && moraineWindow;
  const choice =
    c.ticket === 'none'
      ? drive && summer
        ? 'parks'
        : needMoraine && !local
          ? 'super'
          : 'roam'
      : c.ticket;
  const parks = choice === 'parks',
    early = choice === 'early',
    tour = choice === 'tour',
    roam = choice === 'roam' || choice === 'super';
  const warnings: string[] = [];
  if (c.moraine && !moraineWindow)
    warnings.push(
      'Outside the typical Moraine shuttle season. Plan for Lake Louise or town instead. Do not plan to drive to Moraine Lake.',
    );
  if (!summer && (parks || early || choice === 'super'))
    warnings.push(
      'Seasonal service may be closed. Verify the ticket date before travelling. Check Roam 8X for Lake Louise.',
    );
  if (today > '2027-04-14')
    warnings.push(
      'The transport guide needs a new seasonal check. Confirm stops and operations with the operators.',
    );
  if (date >= '2026-12-24' && date <= '2027-01-03' && today <= '2027-01-03' && roam)
    warnings.push(
      '24 Dec – 3 Jan · Village North and South pause local Lake Louise trips only. Regional 8X continues. Existing Village South to Banff reservations are honoured.',
    );
  if (c.moraine && choice === 'roam')
    warnings.push('A regular 8X fare alone does not include the Lake Connector.');
  if (local && choice === 'super')
    warnings.push(
      'Check the required round trip from Banff. A village boarding alone does not establish Super Pass eligibility.',
    );
  const meet = tour
    ? 'Use the exact hotel or stop on your operator voucher. Confirm pickup directly.'
    : early
      ? 'Upper parking lot at Lake Louise Lakeshore. Paid parking is separate.'
      : parks
        ? 'Check in at the Lake Louise Ski Resort Park and Ride, 1 Whitehorn Road, with your reservation.'
        : local
          ? 'Check the published village stop and direction for local travel to the lakeshore.'
          : 'Banff High School Transit Hub · 300 block of Banff Avenue, opposite the Ptarmigan. Look for the 8X Lake Louise sign.';
  const start =
    roam && !local
      ? canmore
        ? 'Take Roam 3 from Canmore to Banff. Leave time for the change to 8X and confirm the last 3 home.'
        : drive
          ? 'Arrange separate parking in Banff. No visitor parking at the high school.'
          : 'Walk or take local transit to the hub.'
      : (parks || early) && !drive
        ? 'Arrange an independent ride to the ticketed pickup and back. Roam 8X does not take you directly to the ski resort check-in.'
        : drive && !tour
          ? 'Check road conditions and parking restrictions first. Confirm the current paid parking period at the lakeshore.'
          : 'Confirm the first and last leg to your accommodation.';
  const transfer = tour
    ? 'Confirm both lakes, park entry and any separate fees with the operator.'
    : early
      ? 'Alpine Start departs the lakeshore for Moraine. Check your early slot and connector back.'
      : parks
        ? 'Reserve first. Take your shuttle ticket from check-in to the lake on your reservation. Parking at Park and Ride is included for shuttle passengers.'
        : choice === 'super'
          ? 'The same-day round-trip Reservable Super Pass can qualify for the Lake Connector. Show the reservation at Lake Louise. Check that your pass and date qualify.'
          : 'Reserve both directions when offered. Verify seat availability and the correct return stop with Roam.';
  const connector =
    needMoraine && (parks || choice === 'super' || early)
      ? 'At the lake parking area look for the Parks Canada connector tent. Keep your qualifying ticket. Verify last boarding in each direction before leaving.'
      : '';
  const back = tour
    ? 'Check return pickup, time and drop-off on your voucher.'
    : early
      ? 'Take the connector back to Lake Louise before the final run.'
      : parks
        ? 'Return to Park and Ride. Check the last bus and lot access before setting out.'
        : (needMoraine && choice === 'super' ? 'Connect back to Lake Louise first. ' : '') +
          'Confirm the lakeshore departure to ' +
          (local ? 'your village stop.' : 'Banff.') +
          (canmore ? ' Allow for Route 3 to Canmore.' : '');
  const route = tour
    ? ['Voucher pickup', 'Booked stops', 'Confirmed drop-off']
    : early
      ? ['Lake Louise upper lot', 'Moraine Lake', 'Lake Louise']
      : parks
        ? [
            'Ski resort check-in',
            needMoraine ? 'Ticketed lake ↔ other lake' : 'Ticketed lake',
            'Park and Ride',
          ]
        : [
            ...(canmore ? ['Canmore · 3'] : []),
            local ? 'Village · verify stop' : 'Banff · 8X',
            'Lake Louise',
            ...(needMoraine && choice === 'super' ? ['Moraine ↔ connector'] : []),
            local ? 'Village' : 'Banff' + (canmore ? ' → Canmore' : ''),
          ];
  const access = c.accessible
    ? tour
      ? 'Ask the operator about boarding, mobility device space and accessible pickup.'
      : early
        ? 'Do not rely on accessible Alpine Start service. Check a regular accessible shuttle instead.'
        : parks
          ? 'Tell staff at check-in that you need an accessible shuttle. Confirm availability and allow extra transfer time.'
          : 'Roam describes ramp access. Confirm your stop, space and any connector requirements before departure.'
    : '';
  const family = c.family
    ? 'Include children in the traveller count and confirm youth tickets, stroller space and child-seat rules for every leg.'
    : '';
  const costs = tour
    ? 'Use the operator quote. Check pickup surcharges and admission.'
    : roam
      ? 'Roam listed CAD 12.50 per adult one way for regional 8X in 2026. Local legs and Super Pass prices differ. Recheck your travel year.'
      : 'Check the current passenger fare and reservation fee before paying. Park admission and any lakeshore parking are separate.';
  return {
    date,
    choice,
    meet,
    route,
    start,
    transfer,
    connector,
    back,
    access,
    family,
    costs,
    warnings,
    alternative: local
      ? 'Use Lake Louise Visitor Centre as a village fallback. Check opening hours and your route back.'
      : 'Stay in Banff for an unhurried walk on Banff Avenue. No ticket for the stroll. Allow 30–60 minutes in town and check conditions first.',
    release:
      date >= '2027-05-01' &&
      date <= '2027-10-31' &&
      today <= reservation.expires &&
      c.ticket === 'none',
    status: 'Planning guide · service, seats and last departures unconfirmed.',
  };
}
export const alternatives = [
  {
    name: 'Rainy town afternoon',
    stops: ['whyte-museum', 'wild-flour-bakery'],
    detail:
      'Allow 2–3 hours downtown. Check museum admission, hours and café seating. Walking between stops is free.',
  },
  {
    name: 'Winter without skis',
    stops: ['banff-visitor-centre', 'cave-and-basin'],
    detail:
      'Allow half a day. Start with free visitor advice, then check historic site hours, admission and local transit.',
  },
  {
    name: 'Banff Gondola',
    stops: ['banff-gondola'],
    detail:
      'Allow half a day. Check lift operations, timed admission and your return bus before leaving town.',
  },
  {
    name: 'Moraine in season',
    stops: ['moraine-lake'],
    detail:
      'Allow a full day. Check seasonal transport, connector eligibility, fare and return with the lake planner.',
  },
];
