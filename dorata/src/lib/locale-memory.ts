import { LANG_COOKIE, LANG_MAX_AGE } from "@/lib/locale-detect";

/** Guarda la elección manual de idioma por un año (cookie para el servidor + copia local por si el
 * navegador de Instagram o TikTok borra la cookie). */
export function rememberLocale(code: "es" | "en") {
  try { document.cookie = `${LANG_COOKIE}=${code}; Path=/; Max-Age=${LANG_MAX_AGE}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`; } catch { /* sin cookies: igual cambia por la URL */ }
  try { window.localStorage.setItem(LANG_COOKIE, code); } catch { /* sin almacenamiento */ }
}

export function readSavedLocale(): "es" | "en" | null {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${LANG_COOKIE}=(es|en)`));
    if (m) return m[1] as "es" | "en";
  } catch { /* sin cookies */ }
  try { const v = window.localStorage.getItem(LANG_COOKIE); return v === "es" || v === "en" ? v : null; } catch { return null; }
}
