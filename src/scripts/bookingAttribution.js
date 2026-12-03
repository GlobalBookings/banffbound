import { hasConsent, subscribeConsent } from "./consent.js";
import { expediaAttributionHref } from "../lib/expediaLinks";

// This service stores encrypted Google IDs; partner URLs receive only random references.
export const ATTRIBUTION_ENDPOINT =
  "https://banffbound-attribution.jack-de7.workers.dev";
export const ATTRIBUTION_KEY = "bb-booking-attribution-v1";
let initialized = false,
  generation = 0,
  current = null,
  busy = false;
const originals = new Map();
const validAdRef = (value) => /^bba1_[A-Za-z0-9_-]{22}$/.test(value || "");
const validRef = (partner, value) =>
  new RegExp(
    "^" +
      (partner === "getyourguide" ? "bbg1_" : "bbe1_") +
      "[A-Za-z0-9_-]{22}$",
  ).test(value || "");
export function googleArrival(href) {
  try {
    const url = new URL(href);
    for (const kind of ["gclid", "gbraid", "wbraid"]) {
      const value = url.searchParams.get(kind);
      if (
        typeof value === "string" &&
        value.length >= 10 &&
        value.length <= 256 &&
        /^[A-Za-z0-9_.~-]+$/.test(value)
      )
        return { [kind]: value };
    }
  } catch {}
  return null;
}
export function bookingHref(href, refs) {
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (
      (url.hostname === "getyourguide.com" ||
        url.hostname.endsWith(".getyourguide.com")) &&
      url.searchParams.get("partner_id") === "QW960HO" &&
      validRef("getyourguide", refs?.getyourguide) &&
      !/^\/(?:legal|privacy|terms|c\/privacy-policy)(?:\/|$)/i.test(
        url.pathname,
      )
    ) {
      url.searchParams.set("cmp", refs.getyourguide);
      return url.href;
    }
    if (validRef("expedia", refs?.expedia))
      return expediaAttributionHref(href, refs.expedia);
  } catch {}
  return null;
}
function storedReference() {
  try {
    const value = JSON.parse(window.localStorage.getItem(ATTRIBUTION_KEY));
    return validAdRef(value?.adRef) &&
      Number.isFinite(Date.parse(value.expiresAt)) &&
      Date.parse(value.expiresAt) > Date.now()
      ? value
      : null;
  } catch {
    return null;
  }
}
function revoke(adRef) {
  if (validAdRef(adRef))
    void fetch(ATTRIBUTION_ENDPOINT + "/v1/revoke", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adRef }),
      keepalive: true,
    }).catch(() => {});
}
function withdraw() {
  generation++;
  const adRef = current?.adRef || storedReference()?.adRef;
  current = null;
  try {
    window.localStorage.removeItem(ATTRIBUTION_KEY);
  } catch {}
  for (const [link, { original, applied }] of originals)
    if (link.href === applied) link.href = original;
  originals.clear();
  revoke(adRef);
}
export function applyBookingAttribution(link) {
  if (
    !hasConsent("advertising") ||
    !current ||
    Date.parse(current.expiresAt) <= Date.now()
  )
    return;
  for (const anchor of link
    ? [link]
    : document.querySelectorAll?.("a[href]") || []) {
    const next = bookingHref(anchor.href, current.refs);
    if (next && next !== anchor.href) {
      const prior = originals.get(anchor);
      originals.set(anchor, {
        original: prior?.original || anchor.href,
        applied: next,
      });
      anchor.href = next;
    }
  }
}
async function capture() {
  if (!hasConsent("advertising") || busy) return;
  const arrival = googleArrival(window.location.href),
    saved = storedReference();
  if (!arrival && !saved) return;
  busy = true;
  const version = generation;
  try {
    const response = await fetch(ATTRIBUTION_ENDPOINT + "/v1/clicks", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        advertisingConsent: true,
        ...(arrival || { adRef: saved.adRef }),
        pagePath: window.location.pathname,
        campaign:
          new URL(window.location.href).searchParams.get("utm_campaign") || "",
      }),
    });
    if (!response.ok) return;
    const value = await response.json();
    if (
      !validAdRef(value.adRef) ||
      !Number.isFinite(Date.parse(value.expiresAt)) ||
      Date.parse(value.expiresAt) <= Date.now()
    )
      return;
    if (version !== generation || !hasConsent("advertising")) {
      revoke(value.adRef);
      return;
    }
    current = value;
    // Only an opaque first-party handle is saved in the browser, never a Google ID.
    try {
      window.localStorage.setItem(
        ATTRIBUTION_KEY,
        JSON.stringify({ adRef: value.adRef, expiresAt: value.expiresAt }),
      );
    } catch {}
    applyBookingAttribution();
  } catch {
    /* A blocked service never interrupts a real booking link. */
  } finally {
    busy = false;
  }
}
export function initBookingAttribution() {
  if (
    typeof window === "undefined" ||
    initialized ||
    !ATTRIBUTION_ENDPOINT.startsWith("https://")
  )
    return;
  initialized = true;
  subscribeConsent((next) => {
    if (!next.advertising) withdraw();
    else void capture();
  });
  document.addEventListener("astro:page-load", () => {
    current = null;
    void capture();
  });
  window.addEventListener("pageshow", () => {
    if (!hasConsent("advertising")) withdraw();
    else if (!current) void capture();
  });
  if (hasConsent("advertising")) void capture();
  else withdraw();
}
