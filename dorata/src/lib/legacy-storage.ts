/**
 * Los nombres antiguos de cookies y almacenamiento (dorata_*) pasan a maxlo_* sin perder el carrito,
 * las preferencias ni la visita en curso. Se ejecuta en el navegador, es idempotente y no falla si el
 * almacenamiento está bloqueado.
 */
import { CONSENT_MAX_AGE_SECONDS } from "@/lib/consent";

export const LEGACY_CONSENT_COOKIE = "dorata_consent";
const KEYS: [string, string, "local" | "session"][] = [
  ["dorata_cart", "maxlo_cart", "local"],
  ["dorata_sid", "maxlo_sid", "local"],
  ["dorata_cart_id", "maxlo_cart_id", "local"],
  ["dorata_attr", "maxlo_attr", "session"],
];
let done = false;

export function migrateLegacyStorage(): void {
  if (done || typeof window === "undefined") return;
  done = true;
  for (const [from, to, kind] of KEYS) {
    try {
      const s = kind === "local" ? window.localStorage : window.sessionStorage;
      const old = s.getItem(from);
      if (old !== null) { if (s.getItem(to) === null) s.setItem(to, old); s.removeItem(from); }
    } catch { /* almacenamiento bloqueado: no hay nada que migrar */ }
  }
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${LEGACY_CONSENT_COOKIE}=([^;]*)`));
    if (m && !/(?:^|; )maxlo_consent=/.test(document.cookie)) {
      const secure = location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `maxlo_consent=${m[1]}; Max-Age=${CONSENT_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
    }
    if (m) document.cookie = `${LEGACY_CONSENT_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  } catch { /* sin cookies */ }
}
