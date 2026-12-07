"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LANG_COOKIE } from "@/lib/locale-detect";
import { rememberLocale } from "@/lib/locale-memory";

/**
 * Respaldo para los navegadores de Instagram y TikTok, que a veces borran las cookies entre visitas:
 * si en la portada falta la cookie del idioma pero quedó la copia local, se restaura y se abre en ese idioma.
 * Fuera de la portada no hace nada (los enlaces directos se respetan).
 */
export function LocaleMemory() {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (pathname !== "/") return;
    let saved: string | null = null;
    try { if (document.cookie.includes(`${LANG_COOKIE}=`)) return; saved = window.localStorage.getItem(LANG_COOKIE); } catch { return; }
    if (saved !== "es" && saved !== "en") return;
    rememberLocale(saved);
    // Si el navegador no deja guardar la cookie, no se navega: el servidor no la vería y volvería a redirigir.
    let stored = false;
    try { stored = document.cookie.includes(`${LANG_COOKIE}=${saved}`); } catch { /* sin cookies */ }
    if (stored && saved !== locale) router.replace(`/${location.search}`, { locale: saved });
  }, [locale, pathname, router]);
  return null;
}
