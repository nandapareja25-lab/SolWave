"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";

const LANGS = [{ code: "es", short: "ES", name: "Español" }, { code: "en", short: "EN", name: "English" }] as const;

/** Selector de idioma: español por defecto (sin prefijo) e inglés en /en. Conserva la página y los filtros. */
export function LanguageSwitcher({ label, className = "" }: { label: string; className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (code: "es" | "en") => {
    if (code === locale) return;
    try { document.cookie = `NEXT_LOCALE=${code}; Path=/; Max-Age=31536000; SameSite=Lax`; } catch { /* sin cookies: igual cambia por la URL */ }
    const q = search.toString();
    start(() => router.replace(`${pathname}${q ? `?${q}` : ""}${location.hash}`, { locale: code, scroll: false }));
  };
  return (
    <div role="group" aria-label={label} className={`inline-flex rounded-full border border-line bg-surface p-1 ${pending ? "opacity-70" : ""} ${className}`}>
      {LANGS.map((l) => (
        <button key={l.code} type="button" lang={l.code} aria-pressed={locale === l.code} aria-label={l.name} onClick={() => go(l.code)}
          className={`press min-h-9 min-w-11 rounded-full px-3 text-[13px] font-semibold transition-colors duration-150 motion-reduce:transition-none ${locale === l.code ? "bg-pink text-ink" : "text-ink-2 hover:text-ink"}`}>
          {l.short}
        </button>
      ))}
    </div>
  );
}
