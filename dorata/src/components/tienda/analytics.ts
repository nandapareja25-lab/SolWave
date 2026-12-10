"use client";

import { CONSENT_COOKIE, parseConsent } from "@/lib/consent";
import { migrateLegacyStorage } from "@/lib/legacy-storage";

/**
 * Analítica propia (Supabase). Reglas:
 *  - Conteo anónimo (sin cookies, sin identificadores): totales por hora de páginas, fuentes, dispositivo y ubicación
 *    aproximada. Se apaga con GPC / Do Not Track y en los dispositivos del equipo ("No contar este dispositivo").
 *  - Visitas/eventos detallados SOLO si la persona aceptó "analítica" y el navegador NO envía GPC ni Do Not Track.
 *    Con ese permiso se guarda además un identificador aleatorio de visitante (maxlo_vid, 12 meses) para saber si vuelve.
 *  - Carrito: esencial (se sincroniza siempre), con un id aleatorio sin datos personales.
 */
export const CONSENT_CHANGED_EVENT = "maxlo:consent-changed";
const SID_KEY = "maxlo_sid";
const CART_ID_KEY = "maxlo_cart_id";
const ATTR_KEY = "maxlo_attr"; // origen de la visita (solo durante la pestaña: sessionStorage)
const VID_KEY = "maxlo_vid"; // visitante recurrente (solo con permiso de estadísticas)
const NO_STATS_KEY = "maxlo_no_stats"; // dispositivos del equipo: no cuentan en ninguna estadística
const VID_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

type TrackEvent = { type: "page_view" | "product_view" | "add_to_cart" | "remove_from_cart" | "checkout_started" | "heartbeat"; path?: string; productId?: string; variantId?: string; quantity?: number };

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? m[1]! : null;
}

function privacySignal(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string | null };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
}

/** Dispositivo del equipo de MAXLO marcado como "No contar este dispositivo". */
export function statsExcluded(): boolean {
  try { return localStorage.getItem(NO_STATS_KEY) === "1"; } catch { return false; }
}
export function setStatsExcluded(excluded: boolean) {
  try { if (excluded) localStorage.setItem(NO_STATS_KEY, "1"); else localStorage.removeItem(NO_STATS_KEY); } catch { /* bloqueado */ }
}

export function analyticsAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (privacySignal() || statsExcluded()) return false;
  migrateLegacyStorage();
  return parseConsent(readCookie(CONSENT_COOKIE))?.a === true;
}

const store = {
  get(k: string, session = false) { migrateLegacyStorage(); try { return (session ? sessionStorage : localStorage).getItem(k); } catch { return null; } },
  set(k: string, v: string, session = false) { try { (session ? sessionStorage : localStorage).setItem(k, v); } catch { /* bloqueado */ } },
  del(k: string) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* bloqueado */ } },
};

export function currentSid(): string | null {
  return analyticsAllowed() ? store.get(SID_KEY) : null;
}

/** Si la persona retira el permiso, se borran los identificadores de visita y de visitante. */
export function forgetAnalytics() { store.del(SID_KEY); store.del(ATTR_KEY); store.del(VID_KEY); }

/** Identificador aleatorio de visitante: solo con permiso; se renueva al cumplir 12 meses. */
function visitorId(): string | null {
  const raw = store.get(VID_KEY);
  try {
    const v = raw ? (JSON.parse(raw) as { id?: string; t?: number }) : null;
    if (v?.id && /^[0-9a-f-]{36}$/i.test(v.id) && typeof v.t === "number" && Date.now() - v.t < VID_MAX_AGE_MS) return v.id;
  } catch { /* rehacer */ }
  const id = crypto.randomUUID();
  store.set(VID_KEY, JSON.stringify({ id, t: Date.now() }));
  return id;
}

/** `persist: false` (conteo en vivo sin permiso de estadísticas): solo se calcula, no se guarda nada. */
function attribution(persist = true) {
  const saved = store.get(ATTR_KEY, true);
  if (saved) { try { return JSON.parse(saved) as Record<string, string>; } catch { /* rehacer */ } }
  const u = new URL(location.href);
  const a: Record<string, string> = { landing: location.pathname };
  if (document.referrer) a.referrer = document.referrer.slice(0, 500);
  for (const [k, key] of [["utm_source", "utmSource"], ["utm_medium", "utmMedium"], ["utm_campaign", "utmCampaign"]] as const) {
    const v = u.searchParams.get(k);
    if (v) a[key] = v.slice(0, 60);
  }
  // Marcas automáticas de Google: solo se envía "sí", nunca el valor (es un identificador del clic).
  if (["gclid", "gbraid", "wbraid"].some((k) => u.searchParams.has(k))) a.gad = "1";
  if (u.searchParams.has("srsltid")) a.gml = "1";
  if (persist) store.set(ATTR_KEY, JSON.stringify(a), true);
  return a;
}

// ---------- En vivo (visitantes en este momento) ----------
/**
 * Identificador TEMPORAL y aleatorio (maxlo_live) para no contar dos veces a la misma persona que recarga, navega o
 * abre varias pestañas. No es persistente: se descarta tras 30 min sin actividad y se crea uno nuevo. No usa huella
 * del navegador ni datos personales. Apagado con GPC / Do Not Track, en los dispositivos del equipo y si la persona
 * rechazó las estadísticas en el aviso de cookies.
 */
const LIVE_KEY = "maxlo_live";
const LIVE_IDLE_MS = 30 * 60 * 1000;

function liveDeclined(): boolean {
  return parseConsent(readCookie(CONSENT_COOKIE))?.a === false;
}

/** Borra el identificador en vivo (al rechazar estadísticas). */
export function forgetLive() { store.del(LIVE_KEY); }

function liveId(): string {
  const now = Date.now();
  try {
    const raw = store.get(LIVE_KEY);
    const v = raw ? (JSON.parse(raw) as { id?: string; ts?: number }) : null;
    if (v?.id && /^[0-9a-f-]{36}$/i.test(v.id) && typeof v.ts === "number" && now - v.ts < LIVE_IDLE_MS) {
      store.set(LIVE_KEY, JSON.stringify({ id: v.id, ts: now }));
      return v.id;
    }
  } catch { /* rehacer */ }
  const id = crypto.randomUUID();
  store.set(LIVE_KEY, JSON.stringify({ id, ts: now }));
  return id;
}

/** Pruebas internas: abrir la tienda con ?maxlo_test=1 marca esta pestaña como prueba (no cuenta en las métricas reales). */
function liveTest(): boolean {
  try {
    if (new URLSearchParams(location.search).get("maxlo_test") === "1") sessionStorage.setItem("maxlo_test", "1");
    return sessionStorage.getItem("maxlo_test") === "1";
  } catch { return false; }
}

let liveQueue: Promise<void> = Promise.resolve();
function liveTrack(events: TrackEvent[]) {
  if (typeof window === "undefined" || events.length === 0) return;
  if (privacySignal() || statsExcluded() || liveDeclined()) return;
  liveQueue = liveQueue.then(async () => {
    try {
      const a = attribution(analyticsAllowed());
      await fetch("/api/live", {
        method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lid: liveId(), cartId: cartIdForCheckout(), consent: analyticsAllowed(), test: liveTest() || undefined, locale: localeOf(location.pathname), events, meta: a }),
      });
    } catch { /* el conteo en vivo nunca interrumpe la compra */ }
  });
}

let inflight: Promise<void> = Promise.resolve();
/** Envía eventos en orden (uno detrás de otro) para que todos queden en la misma visita. */
export function track(events: TrackEvent[], opts?: { live?: boolean }) {
  if (opts?.live !== false) liveTrack(events);
  if (!analyticsAllowed() || events.length === 0) return;
  inflight = inflight.then(async () => {
    try {
      const res = await fetch("/api/t", {
        method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sid: store.get(SID_KEY), vid: visitorId(), events, meta: attribution() }),
      });
      if (!res.ok) return;
      const { sid } = (await res.json()) as { sid: string | null };
      if (sid) store.set(SID_KEY, sid);
    } catch { /* la analítica nunca interrumpe la compra */ }
  });
}

// ---------- Conteo anónimo (sin cookies ni identificadores) ----------
let anonEntrySent = false; // en memoria: se pierde al cerrar o recargar la pestaña, nunca se guarda

function localeOf(path: string): "es" | "en" { return path === "/en" || path.startsWith("/en/") ? "en" : "es"; }

function externalReferrer(): string | undefined {
  const r = document.referrer;
  if (!r) return undefined;
  try { return new URL(r).host === location.host ? undefined : r.slice(0, 500); } catch { return undefined; }
}

function sendAnon(payload: Record<string, unknown>) {
  try {
    void fetch("/api/v", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).catch(() => {});
  } catch { /* el conteo nunca interrumpe la tienda */ }
}

/** Cuenta una página vista de forma anónima; la primera de la pestaña que llega desde fuera cuenta también como llegada. */
export function trackAnonView(path: string) {
  if (typeof window === "undefined" || privacySignal() || statsExcluded()) return;
  const locale = localeOf(path);
  if (!anonEntrySent) {
    anonEntrySent = true;
    const ref = externalReferrer();
    const ownNav = !!document.referrer && !ref; // vino de otra página de la tienda (recarga completa): no es una llegada nueva
    if (!ownNav) {
      const u = new URL(location.href);
      const utm = (k: string, max: number) => u.searchParams.get(k)?.slice(0, max) || undefined;
      sendAnon({ kind: "entry", path, locale, referrer: ref,
        utmSource: utm("utm_source", 60), utmMedium: utm("utm_medium", 60), utmCampaign: utm("utm_campaign", 80),
        // Solo "sí/no": nunca se envía ni guarda el valor de gclid/gbraid/wbraid/srsltid.
        googleAdClick: ["gclid", "gbraid", "wbraid"].some((k) => u.searchParams.has(k)) || undefined,
        merchantListing: u.searchParams.has("srsltid") || undefined });
    }
  }
  sendAnon({ kind: "view", path, locale });
}

export function trackAnonProduct(productId: string) {
  if (typeof window === "undefined" || privacySignal() || statsExcluded()) return;
  sendAnon({ kind: "product", productId });
  trackAnonStep("reach_product");
}

/**
 * Embudo anónimo: cada paso cuenta UNA vez por pestaña (marca local en sessionStorage, nada se envía para
 * identificar a la persona). Así "llegaron al carrito" no se infla cuando alguien agrega 3 joyas.
 */
export function trackAnonStep(kind: "reach_product" | "reach_cart" | "reach_checkout") {
  if (typeof window === "undefined" || privacySignal() || statsExcluded()) return;
  const key = `maxlo_step_${kind}`;
  if (store.get(key, true)) return;
  store.set(key, "1", true);
  sendAnon({ kind });
}

// ---------- Carrito (esencial) ----------
function cartId(): string {
  let id = store.get(CART_ID_KEY);
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) { id = crypto.randomUUID(); store.set(CART_ID_KEY, id); }
  return id;
}

/** Id del carrito ya registrado (para marcarlo como comprado), sin crear uno nuevo. */
export function cartIdForCheckout(): string | null {
  const id = store.get(CART_ID_KEY);
  return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

let cartTimer: ReturnType<typeof setTimeout> | undefined;
let lastPayload = "";
/** Sincroniza el carrito con la base (con una pequeña espera para agrupar cambios rápidos). */
export function syncCart(items: { variantId: string; quantity: number }[]) {
  const hadCart = !!store.get(CART_ID_KEY);
  if (items.length === 0 && !hadCart) return; // nunca hubo carrito: nada que registrar
  const payload = JSON.stringify(items);
  if (payload === lastPayload) return;
  clearTimeout(cartTimer);
  cartTimer = setTimeout(async () => {
    lastPayload = payload;
    try {
      const res = await fetch("/api/cart", {
        method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cartId: cartId(), sid: currentSid(), items }),
      });
      const { status } = (await res.json()) as { status?: string };
      if (status === "converted" || status === "emptied") store.del(CART_ID_KEY); // la próxima vez empieza un carrito nuevo
    } catch { /* sin conexión: se reintenta en el próximo cambio */ lastPayload = ""; }
  }, 700);
}

// ---------- Google Ads vía Google Tag Manager (capa de datos) ----------
/** Solo con permiso de "marketing", sin GPC/Do Not Track y fuera de los dispositivos del equipo. */
export function marketingAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (privacySignal() || statsExcluded()) return false;
  migrateLegacyStorage();
  const fromCookie = parseConsent(readCookie(CONSENT_COOKIE));
  if (fromCookie) return fromCookie.m === true;
  try { return parseConsent(localStorage.getItem("maxlo_consent"))?.m === true; } catch { return false; }
}

type GoogleWindow = { dataLayer: unknown[]; gtag: (...a: unknown[]) => void; __maxloConsent?: boolean };
/**
 * Modo de consentimiento de Google: primero todo denegado y luego lo que la clienta aceptó. Debe quedar en el
 * dataLayer ANTES de cualquier evento o del contenedor (GTM procesa la cola en orden).
 */
export function googleConsent(c: { analytics: boolean; marketing: boolean }): GoogleWindow {
  const w = window as unknown as GoogleWindow;
  w.dataLayer = w.dataLayer || [];
  if (!w.gtag) w.gtag = function gtag() { w.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
  if (!w.__maxloConsent) {
    w.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" });
    w.__maxloConsent = true;
  }
  w.gtag("consent", "update", { analytics_storage: c.analytics ? "granted" : "denied", ad_storage: c.marketing ? "granted" : "denied", ad_user_data: c.marketing ? "granted" : "denied", ad_personalization: c.marketing ? "granted" : "denied" });
  return w;
}

export type AdsItem = { item_id: string; item_name?: string; item_variant?: string; price?: number; quantity?: number };
type AdsEcommerce = { currency: "USD"; value?: number; transaction_id?: string; items: AdsItem[] };

/**
 * Envía un evento de comercio al dataLayer (formato estándar de Google: view_item, add_to_cart, begin_checkout,
 * purchase). Sin permiso de marketing no se escribe nada. Si GTM aún no cargó, lo procesa al cargar.
 */
export function adsEvent(event: "view_item" | "add_to_cart" | "begin_checkout" | "purchase", ecommerce: AdsEcommerce, done?: () => void): boolean {
  if (!marketingAllowed()) return false;
  const w = window as unknown as { dataLayer: unknown[]; google_tag_manager?: unknown; __maxloConsent?: boolean };
  if (!w.__maxloConsent) googleConsent({ analytics: analyticsAllowed(), marketing: true });
  w.dataLayer.push({ ecommerce: null }); // limpia el objeto anterior (recomendación de Google)
  if (!done) { w.dataLayer.push({ event, ecommerce }); return true; }
  // Antes de salir a Stripe: se espera a que GTM procese el evento, como máximo 400 ms (nunca bloquea el pago).
  let called = false;
  const finish = () => { if (!called) { called = true; done(); } };
  w.dataLayer.push({ event, ecommerce, eventCallback: finish, eventTimeout: 400 });
  setTimeout(finish, w.google_tag_manager ? 450 : 0);
  return true;
}
export const cents = (c: number) => Math.round(c) / 100;

/** Conversión «Compra» de Google Ads (datos públicos: van en el código que ve el navegador). */
export const GOOGLE_ADS_ID = "AW-18618187485";
export const GOOGLE_ADS_PURCHASE = `${GOOGLE_ADS_ID}/fMXuCP_HosgdEN39661F`;

/** Carga la etiqueta de Google Ads (guarda el clic del anuncio). Solo se llama con permiso de marketing. */
export function loadGoogleAds() {
  if (typeof document === "undefined" || document.getElementById("trk-google-ads")) return;
  const w = window as unknown as GoogleWindow;
  w.dataLayer = w.dataLayer || [];
  if (!w.gtag) w.gtag = function gtag() { w.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
  w.gtag("js", new Date());
  w.gtag("config", GOOGLE_ADS_ID);
  const s = document.createElement("script");
  s.id = "trk-google-ads"; s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
  document.head.appendChild(s);
}

/** Conversión de compra directa a Google Ads (además del evento «purchase» del dataLayer). */
export function adsPurchaseConversion(value: number, transactionId: string): boolean {
  if (!marketingAllowed()) return false;
  loadGoogleAds();
  const w = window as unknown as GoogleWindow;
  w.gtag("event", "conversion", { send_to: GOOGLE_ADS_PURCHASE, value, currency: "USD", transaction_id: transactionId });
  return true;
}
