import { defineRouting } from "next-intl/routing";

// Español sin prefijo (mariaferjoyeria.com/cadenas/…). Para inglés: añadir "en" → mariaferjoyeria.com/en/…
export const routing = defineRouting({
  locales: ["es"],
  defaultLocale: "es",
  localePrefix: "as-needed",
  localeDetection: false,
});
export type Locale = (typeof routing.locales)[number];
