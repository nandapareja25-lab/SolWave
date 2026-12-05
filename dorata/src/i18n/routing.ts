import { defineRouting } from "next-intl/routing";

// Español por defecto sin prefijo (/cadenas/…); inglés en /en/… (mismos slugs).
export const routing = defineRouting({
  locales: ["es", "en"],
  defaultLocale: "es",
  localePrefix: "as-needed",
  localeDetection: false,
});
export type Locale = (typeof routing.locales)[number];
