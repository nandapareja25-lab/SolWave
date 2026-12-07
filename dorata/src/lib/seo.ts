import type { Metadata } from "next";

/**
 * Canonical y alternativas de idioma de una página pública.
 * Español vive sin prefijo y el inglés en /en con los mismos slugs; cada idioma es su propia página canónica,
 * y x-default apunta a la versión sin prefijo (la portada detecta el idioma en la primera visita).
 */
export function localeAlternates(locale: string, path: string): NonNullable<Metadata["alternates"]> {
  const p = path === "/" ? "" : path;
  const es = p || "/";
  const en = `/en${p}`;
  return { canonical: locale === "en" ? en : es, languages: { es, en, "x-default": es } };
}

export const ogLocale = (locale: string) => (locale === "en" ? "en_US" : "es_US");
