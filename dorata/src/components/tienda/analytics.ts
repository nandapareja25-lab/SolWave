"use client";

import { CONSENT_COOKIE, parseConsent } from "@/lib/consent";
import { migrateLegacyStorage } from "@/lib/legacy-storage";

/**
 * Analítica propia (Supabase). Reglas:
 *  - Visitas/eventos SOLO si la persona aceptó "analítica" y el navegador NO envía GPC ni Do Not Track.
 *  - Carrito: esencial (se sincroniza siempre), con un id aleatorio sin datos personales.
 */
export const CONSENT_CHANGED_EVENT = "maxlo:consent-changed";
const SID_KEY = "maxlo_sid";
const CART_ID_KEY = "maxlo_cart_id";
const ATTR_KEY = "maxlo_attr"; // origen de la visita (solo durante la pestaña: sessionStorage)

type TrackEvent = { type: "page_view" | "product_view" | "add_to_cart" | "remove_from_cart" | "heartbeat"; path?: string; productId?: string; variantId?: string; quantity?: number };

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? m[1]! : null;
}

export function analyticsAllowed(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string | null };
  if (nav.globalPrivacyControl === true || nav.doNotTrack === "1") return false;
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

/** Si la persona retira el permiso, se borra el identificador de visita. */
export function forgetAnalytics() { store.del(SID_KEY); store.del(ATTR_KEY); }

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
        body: JSON.stringify({ sid: store.get(SID_KEY), events, meta: attribution() }),
      });
      if (!res.ok) return;
      const { sid } = (await res.json()) as { sid: string | null };
      if (sid) store.set(SID_KEY, sid);
    } catch { /* la analítica nunca interrumpe la compra */ }
  });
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
