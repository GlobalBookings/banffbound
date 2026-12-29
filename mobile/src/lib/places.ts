import { mapPoints } from '../data/map.generated';
import { places, type Place } from '../data/catalog';
import type { MapPoint } from '../data/map';
import { activityById } from '../data/planner.generated';
import { addPlaceToDay, type AppState } from './trip';
export const stopKey = (p: MapPoint) => p.relatedPlaceId || p.id;
export const pins = mapPoints.map((p) =>
  p.relatedPlaceId === 'the-bison-restaurant'
    ? {
        ...p,
        menuUrl: 'https://www.thebison.ca/menus',
        websiteUrl: 'https://www.thebison.ca/reservations',
        sources: [
          ...p.sources,
          {
            kind: 'operator' as const,
            label: 'The Bison · menus and reservations',
            url: 'https://www.thebison.ca/menus',
            checkedAt: '2026-12-29',
          },
        ],
      }
    : p,
);
export const pinById = new Map(pins.map((p) => [stopKey(p), p]));
export const placeById = new Map(places.map((p) => [p.id, p]));
export const stopName = (id: string) => placeById.get(id)?.name ?? pinById.get(id)?.name;
export function stopDirections(id: string) {
  const item: Place | MapPoint | undefined = pinById.get(id) ?? placeById.get(id);
  return item?.latitude && item.longitude
    ? 'https://maps.apple.com/?daddr=' + item.latitude + ',' + item.longitude
    : null;
}
export function addStop(s: AppState, day: number, id: string): AppState {
  if (!stopName(id) || !s.trip.days[day] || !Number.isInteger(day)) return s;
  const p = placeById.get(id),
    activity = p?.plannerActivityId;
  if (p && p.season !== 'all' && p.season !== s.trip.season) return s;
  if (dayStops(s, day).some((stop) => stop.id === id)) return s;
  if (activity && !s.dayPlaces[day + ':' + activity]) {
    const next = addPlaceToDay(s, day, id);
    if (next !== s) return next;
  }
  const extra = s.stops[day] || [];
  if (extra.length >= 12) return s;
  return { ...s, stops: { ...s.stops, [day]: [...extra, id] } };
}
export function dayStops(s: AppState, day: number) {
  return [
    ...(s.trip.days[day] || []).map((activity) => {
      const id = s.dayPlaces[day + ':' + activity];
      return { activity, id: id || '', name: stopName(id) || activityById[activity].name };
    }),
    ...(s.stops[day] || [])
      .filter((id) => stopName(id))
      .map((id) => ({ activity: '', id, name: stopName(id)! })),
  ];
}
export const changesForDay = (s: AppState, day: number, items: string[]) =>
  items.reduce((next, id) => addStop(next, day, id), s);
