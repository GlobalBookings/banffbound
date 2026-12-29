import type { CommerceItem } from '../data/commerce';
import { commerceItems as source } from '../data/commerce.generated';
import { safeCommerceUrl, isAllowedCommerceUrl } from './commerce';
import initial from '../data/corrections.json';

export type Corrections = {
  version: number;
  checked: string;
  expires: string;
  withdrawn: string[];
  titles: Record<string, string>;
  pauseOffers: boolean;
};
export const catalogueEndpoint = 'https://banffbound.com/visitor/catalogue.json';
export const baseline: Corrections = initial;
const ids = new Set(source.map((item) => item.id));
const date = (x: unknown): x is string =>
  typeof x === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().startsWith(x);
export function readCorrections(
  raw: string,
  previous: Corrections,
  today: string,
  cached = false,
): Corrections {
  if (raw.length > 64000) return previous;
  try {
    const v: Corrections = JSON.parse(raw);
    if (
      !v ||
      Object.keys(v).sort().join() !== 'checked,expires,pauseOffers,titles,version,withdrawn' ||
      !Number.isSafeInteger(v.version) ||
      v.version <= previous.version ||
      !date(v.checked) ||
      !date(v.expires) ||
      v.checked > today ||
      v.checked < previous.checked ||
      v.expires <= v.checked ||
      (!cached && v.expires < today) ||
      Date.parse(v.expires) - Date.parse(v.checked) > 366 * 86400000 ||
      typeof v.pauseOffers !== 'boolean' ||
      !Array.isArray(v.withdrawn) ||
      !v.withdrawn.every((id) => ids.has(id)) ||
      new Set(v.withdrawn).size !== v.withdrawn.length ||
      !v.titles ||
      typeof v.titles !== 'object' ||
      Array.isArray(v.titles) ||
      !Object.entries(v.titles).every(
        ([id, t]) =>
          ids.has(id) &&
          typeof t === 'string' &&
          !!t.trim() &&
          t.length <= 130 &&
          !/[<>\x00-\x1f\u202a-\u202e]|https?:/i.test(t),
      )
    )
      return previous;
    return v;
  } catch {
    return previous;
  }
}
// An editorial update can suppress cards or fix display titles. It cannot add URLs or re-enable a retired provider ID.
export function catalogueAt(edit: Corrections, today: string) {
  const expired = edit.expires < today;
  const removed = new Set([...baseline.withdrawn, ...edit.withdrawn]);
  const titles = { ...baseline.titles, ...(expired ? {} : edit.titles) };
  const items: CommerceItem[] = [];
  for (const item of source) {
    if (removed.has(item.id)) continue;
    const areaOnly = ['hotel-hi-lake-louise-alpine-centre', 'hotel-post-hotel-spa'].includes(item.id);
    const links = item.links
      .map((link) =>
        areaOnly && link.provider === 'Expedia'
          ? {
              ...link,
              kind: 'search' as const,
              label: 'Compare Lake Louise alternatives · area search only',
              url: 'https://www.expedia.ca/Hotel-Search?destination=Lake+Louise%2C+Alberta&camref=1101l3MtWX',
            }
          : link,
      )
      .filter((link) => (!link.affiliate || !(expired || edit.pauseOffers)) && safeCommerceUrl(link));
    if (!links.length) continue;
    items.push({
      ...item,
      title: titles[item.id] || item.title,
      links,
      ...(areaOnly
        ? {
            status: 'reference-only' as const,
            summary:
              'Exact property link withdrawn. Browse other stays in Lake Louise or read the guide.',
            notice: 'This search does not select this property.',
          }
        : {}),
    });
  }
  return { items, expired, version: edit.version, checked: edit.checked, paused: edit.pauseOffers };
}
export type Placement =
  'tours' | 'stays' | 'guides' | 'extras' | 'map' | 'place' | 'activity' | 'lakes' | 'search';
export function handoff(items: CommerceItem[], raw: string, os: string, placement: Placement) {
  if (
    !isAllowedCommerceUrl(raw) ||
    !items.some((i) => i.links.some((l) => l.url === raw) || i.guideUrl === raw)
  )
    return null;
  const url = new URL(raw);
  if (url.hostname.endsWith('getyourguide.com')) {
    const platform = os === 'ios' ? 'ios' : os === 'android' ? 'android' : 'web';
    if (
      !['tours', 'stays', 'guides', 'extras', 'map', 'place', 'activity', 'lakes', 'search'].includes(
        placement,
      )
    )
      return null;
    url.searchParams.set('cmp', 'bb_' + platform + '_' + placement);
    return isAllowedCommerceUrl(url.href) ? url.href : null;
  }
  return raw;
}
