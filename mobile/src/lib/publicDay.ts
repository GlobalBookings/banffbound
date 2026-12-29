import { activityById } from '../data/planner.generated';
import { type AppState, isValidDate, addCalendarDays, addDay, addActivity } from './trip';
import { placeById, pinById, stopName, dayStops, addStop } from './places';
export const dayOrigin = 'https://banffbound.com/visitor/';
const codes = new Map<string, string>(),
  names: Record<string, string> = {};
const idsByCode = new Map<string, string>();
// Stable short identifiers refer only to public catalogue entries. They are not secrets.
for (const id of new Set([
  ...placeById.keys(),
  ...pinById.keys(),
  ...Object.keys(activityById).map((a) => '@' + a),
])) {
  let sum = 0;
  for (const c of id) sum = (Math.imul(sum, 31) + c.charCodeAt(0)) >>> 0;
  const key = sum.toString(36);
  if (idsByCode.has(key)) throw Error('Duplicate share code. Review the catalogue before release.');
  idsByCode.set(key, id);
  codes.set(id, key);
  names[key] = id[0] === '@' ? activityById[id.slice(1)].name : stopName(id)!;
}
export const publicNames = names;
export function dayCode(s: AppState, day: number) {
  const ids = dayStops(s, day)
    .map((x) => codes.get(x.id || '@' + x.activity))
    .filter(Boolean);
  return ids.length
    ? ['b1', addCalendarDays(s.startDate, day).replace(/-/g, ''), ...new Set(ids)].join('.')
    : '';
}
export function parseDay(value: string) {
  if (value.length > 320) return null;
  const code = value
    .trim()
    .replace(/^(?:https:\/\/banffbound\.com\/visitor\/#|banffbound:\/\/day\/)/, '');
  const [version, date, ...keys] = code.split('.');
  if (
    version !== 'b1' ||
    !/^\d{8}$/.test(date) ||
    !keys.length ||
    keys.length > 15 ||
    new Set(keys).size !== keys.length ||
    !keys.every((k) => idsByCode.has(k))
  )
    return null;
  const iso = date.slice(0, 4) + '-' + date.slice(4, 6) + '-' + date.slice(6);
  return isValidDate(iso)
    ? { date: iso, keys, ids: keys.map((k) => idsByCode.get(k)!), names: keys.map((k) => names[k]) }
    : null;
}
// Append without overwriting any existing day, bookings or private preferences.
export function appendDay(s: AppState, code: string) {
  const day = parseDay(code),
    index = s.trip.days.length;
  if (!day || index >= 7 || Date.parse(s.startDate) + index * 86400000 > Date.parse('2100-12-31'))
    return null;
  let next = { ...s, trip: addDay(s.trip) };
  for (const id of day.ids) {
    if (id[0] === '@') next = { ...next, trip: addActivity(next.trip, index, id.slice(1)) };
    else next = addStop(next, index, id);
  }
  if (dayStops(next, index).length !== day.ids.length) return null;
  return next;
}
