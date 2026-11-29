import { defineRouting } from "next-intl/routing";

// Español sin prefijo (/cadenas/…). Para inglés: añadir "en" → /en/…
export const routing = defineRouting({
  locales: ["es"],
  defaultLocale: "es",
  localePrefix: "as-needed",
  localeDetection: false,
});
export type Locale = (typeof routing.locales)[number];
