import { addCalendarDays, banffDateTime, banffDate, type AppState } from './trip';
import { dayStops } from './places';
import { lakeDay } from './lake';
export function agenda(s: AppState, now: Date) {
  return s.bookings
    .map((b) => ({ b, at: banffDateTime(b.date, b.time) }))
    .filter((x) => x.at && +x.at >= +now)
    .sort((a, b) => +a.at! - +b.at!);
}
export function widgetTimeline(s: AppState, now = new Date()) {
  const end = {
    heading: 'BANFFBOUND',
    name: s.widget ? 'Open your trip' : 'Next stop is off',
    time: s.widget ? 'Plan another day' : 'Enable in My Trip',
  };
  if (!s.widget) return [{ date: now, props: end }];
  const entries = agenda(s, now)
    .slice(0, 32)
    .map(({ at, b }, i, items) => ({
      date: i === 0 ? now : new Date(+items[i - 1].at! + 60000),
      props: {
        heading: 'BANFFBOUND · UP NEXT',
        name:
          b.kind === 'return'
            ? 'Return journey'
            : b.kind === 'meal'
              ? 'Meal'
              : b.kind === 'transfer'
                ? 'Transfer'
                : b.kind === 'reservation'
                  ? 'Check reservations'
                  : 'Trip reminder',
        time: b.date.slice(5) + ' · ' + b.time + ' Banff',
      },
    }));
  const next = agenda(s, now).slice(0, 32);
  if (next.length) return [...entries, { date: new Date(+next.at(-1)!.at! + 60000), props: end }];
  const days = s.trip.days.flatMap((_, i) => {
    const date = addCalendarDays(s.startDate, i),
      first = dayStops(s, i)[0];
    if (date < banffDate(now) || !first) return [];
    return [
      {
        date: banffDateTime(date, '00:00')!,
        props: { heading: 'BANFFBOUND · DAY ' + (i + 1), name: first.name, time: date + ' · Plan' },
      },
    ];
  });
  if (!days.length) return [{ date: now, props: end }];
  const until = banffDateTime(addCalendarDays(s.startDate, s.trip.days.length - 1), '23:59')!;
  days[0].date = now;
  return [...days, { date: new Date(+until + 60000), props: end }];
}
export function dayCards(s: AppState, today = banffDate()) {
  return s.trip.days.map((ids, i) => {
    const date = addCalendarDays(s.startDate, i);
    const stops = dayStops(s, i).map((x) => x.name);
    const lake =
      (i === s.lake.day && s.lake.ticket !== 'none') ||
      ids.some((id) => ['lake', 'moraine', 'agnes'].includes(id)) ||
      (s.stops[i] || []).some((id) => ['lake-louise', 'moraine-lake'].includes(id));
    const trip = lake
      ? lakeDay(
          date,
          s.trip,
          {
            ...(s.lake.day === i ? s.lake : { ...s.lake, ticket: 'none' as const, moraine: false }),
            moraine:
              (s.lake.day === i && s.lake.moraine) ||
              ids.includes('moraine') ||
              s.stops[i]?.includes('moraine-lake') ||
              false,
          },
          today,
        )
      : null;
    return {
      date,
      stops,
      trip,
      backup:
        trip?.alternative || 'Try a shorter day near your base. Confirm conditions and the trip home.',
    };
  });
}
