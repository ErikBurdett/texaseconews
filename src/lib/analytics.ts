// Google Analytics visit counts: on by default, with a notice and a way to turn them off.
// Never runs when the browser sends Global Privacy Control. Visitors whose browser is set
// to a European time zone are asked first, as European law requires.
export const googleMeasurementId = "G-1B4J1YS4JK";

export type AnalyticsChoice = "allow" | "decline";
export type AnalyticsState = {
  /** False on the server, in development and under Global Privacy Control: no notice. */
  available: boolean;
  /** Whether Google Analytics may run now. */
  consent: boolean;
  /** The visitor's saved choice, if any. */
  saved: AnalyticsChoice | null;
};

const preferenceKey = "texasbusiness-news:analytics";
const askFirstZones = /^(Europe\/|Arctic\/Longyearbyen$|Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik)$)/;
const unavailable: AnalyticsState = { available: false, consent: false, saved: null };
const listeners = new Set<() => void>();
let enabled = false;
let started = false;
let state = unavailable;

function storedChoice(): AnalyticsChoice | null {
  try {
    const value = window.localStorage.getItem(preferenceKey);
    return value === "allow" || value === "decline" ? value : null;
  } catch {
    return null;
  }
}

function asksFirst() {
  try {
    return askFirstZones.test(Intl.DateTimeFormat().resolvedOptions().timeZone || "");
  } catch {
    return false;
  }
}

/** Same Google tag initialization as the install snippet, without inline JS. */
function startAnalytics() {
  if (started || document.getElementById("google-analytics-tag")) return;
  started = true;
  window.dataLayer = window.dataLayer || [];
  // Google's command queue expects Arguments objects, not rest-parameter arrays.
  // eslint-disable-next-line prefer-rest-params
  window.gtag = window.gtag || function () { window.dataLayer?.push(arguments); };
  window.gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  window.gtag("js", new Date());
  // The tag sends each page view itself: the first on load, later ones from GA4's
  // enhanced history measurement. A route tracker of our own would count pages twice.
  window.gtag("config", googleMeasurementId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const script = document.createElement("script");
  script.id = "google-analytics-tag";
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${googleMeasurementId}`;
  document.head.appendChild(script);
}

/** Deletes the _ga and _ga_<ID> cookies on this host and its parent domain. */
async function removeAnalyticsCookies() {
  const analyticsCookie = /^_ga(_|$)/;
  const labels = location.hostname.split(".");
  const domains = labels.map((_, index) => labels.slice(index).join(".")).filter(domain => domain.includes("."));
  const cookieStore: CookieStore | undefined = window.cookieStore;
  if (cookieStore) {
    try {
      for (const { name } of await cookieStore.getAll()) {
        if (!name || !analyticsCookie.test(name)) continue;
        for (const domain of [...domains, null]) {
          await cookieStore.delete(domain ? { name, domain, path: "/" } : { name, path: "/" }).catch(() => undefined);
        }
      }
      return;
    } catch {
      // Fall back to document.cookie below.
    }
  }
  for (const name of document.cookie.split(";").map(part => part.split("=")[0].trim())) {
    if (!analyticsCookie.test(name)) continue;
    for (const scope of [...domains.map(domain => `; domain=${domain}`), ""]) {
      document.cookie = `${name}=; Max-Age=0; path=/${scope}`;
    }
  }
}

function apply(saved: AnalyticsChoice | null) {
  const consent = saved ? saved === "allow" : !asksFirst();
  // Both are needed: the disable flag stops all hits, and a consent denial alone still
  // sends cookieless pings.
  window[`ga-disable-${googleMeasurementId}`] = !consent;
  if (started) window.gtag?.("consent", "update", { analytics_storage: consent ? "granted" : "denied" });
  if (consent) startAnalytics();
  else void removeAnalyticsCookies();
  state = { available: true, consent, saved };
  for (const listener of listeners) listener();
}

/** Starts Google Analytics unless the visitor declined, sends GPC or must be asked first. */
export function initializeAnalytics() {
  if (enabled || navigator.globalPrivacyControl) return;
  enabled = true;
  apply(storedChoice());
  window.addEventListener("storage", event => {
    if (event.key === preferenceKey || event.key === null) apply(storedChoice());
  });
}

/** Saves "allow" or "decline" and applies it at once, without a reload. */
export function chooseAnalytics(choice: AnalyticsChoice) {
  if (!enabled) return;
  try {
    window.localStorage.setItem(preferenceKey, choice);
  } catch {
    // Storage is unavailable; the choice applies to this page only.
  }
  apply(choice);
}

export function subscribeToAnalytics(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const analyticsState = () => state;
export const serverAnalyticsState = () => unavailable;

declare global {
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
  interface Window {
    gtag?: (...args: unknown[]) => void;
    [disableFlag: `ga-disable-${string}`]: boolean | undefined;
  }
}
