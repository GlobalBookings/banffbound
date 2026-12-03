const hosts = new Set([
  'expedia.ca',
  'www.expedia.ca',
  'expedia.com',
  'www.expedia.com',
]);
const ownReferences = new Set(['1101l3MtWX', 'KB6G4xt']);

/** Keep the real property visible to reporting without exposing booking/query data. */
export function expediaDestination(href) {
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (url.hostname === 'prf.hn') {
      if (!/^\/click\/camref:1101l3MtWX\//.test(url.pathname)) return null;
      const encoded = url.pathname.split('/destination:')[1];
      if (!encoded) return null;
      const target = new URL(decodeURIComponent(encoded));
      return target.protocol === 'https:' &&
        hosts.has(target.hostname) &&
        !target.username &&
        !target.password
        ? target
        : null;
    }
    if (!hosts.has(url.hostname)) return null;
    if (
      url.pathname === '/affiliate' &&
      ownReferences.has(url.searchParams.get('camref') || '')
    ) {
      const target = new URL(url.searchParams.get('landingPage') || '');
      return target.protocol === 'https:' &&
        hosts.has(target.hostname) &&
        !target.username &&
        !target.password
        ? target
        : null;
    }
    return url;
  } catch {
    return null;
  }
}
