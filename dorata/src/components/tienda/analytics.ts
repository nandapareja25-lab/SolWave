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

type TrackEvent = { type: "page_view" | "product_view" | "add_to_cart" | "remove_from_cart" | "heartbeat"; path?: string; productId?: string; variantId?: string; quantity?: number };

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

function attribution() {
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
  store.set(ATTR_KEY, JSON.stringify(a), true);
  return a;
}

let inflight: Promise<void> = Promise.resolve();
/** Envía eventos en orden (uno detrás de otro) para que todos queden en la misma visita. */
export function track(events: TrackEvent[]) {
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
