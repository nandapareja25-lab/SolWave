import { defineRouting } from "next-intl/routing";

// Español por defecto sin prefijo (/cadenas/…); inglés en /en/… (mismos slugs).
export const routing = defineRouting({
  locales: ["es", "en"],
  defaultLocale: "es",
  localePrefix: "as-needed",
  // La detección la hace el middleware solo en la portada (src/lib/locale-detect.ts); la elección se guarda
  // en maxlo_lang (1 año) desde el selector, así un enlace directo no cambia lo que la clienta eligió.
  localeDetection: false,
  localeCookie: false,
});
export type Locale = (typeof routing.locales)[number];
