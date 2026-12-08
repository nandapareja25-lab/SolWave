import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/**
 * Política de seguridad de contenido (CSP): el navegador solo carga código, estilos, imágenes y conexiones
 * de orígenes conocidos. Los de analítica/publicidad solo se usan si la clienta los acepta (ver CookieConsent).
 * Stripe se agrega aquí en la fase de pago. 'unsafe-inline' en scripts/estilos lo exige Next.js sin nonces.
 */
const supabase = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin; } catch { return "https://*.supabase.co"; } })();
const tracking = ["https://www.googletagmanager.com", "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://connect.facebook.net", "https://www.facebook.com", "https://analytics.tiktok.com", "https://*.tiktok.com"];
// Google Ads vía Google Tag Manager (lista oficial: developers.google.com/tag-platform/security/guides/csp).
const ads = ["https://www.googleadservices.com", "https://googleads.g.doubleclick.net", "https://pagead2.googlesyndication.com", "https://www.google.com"];
// En desarrollo React usa eval() para depurar; sin esto los formularios no responden en local. Producción no lo lleva.
const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${devEval} https://challenges.cloudflare.com https://static.cloudflareinsights.com ${tracking.slice(0, 2).join(" ")} https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://connect.facebook.net https://analytics.tiktok.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase} ${tracking.join(" ")} ${ads.join(" ")} https://ad.doubleclick.net`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabase.replace("https://", "wss://")} https://challenges.cloudflare.com https://cloudflareinsights.com ${tracking.join(" ")} ${ads.join(" ")} https://ad.doubleclick.net`,
  "frame-src https://challenges.cloudflare.com https://www.googletagmanager.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false, // el círculo "N" de desarrollo tapaba contenido en las capturas; no existe en producción
  reactStrictMode: true,
  images: { unoptimized: true }, // las variantes WebP se generan al subir (ver docs/01-ARQUITECTURA.md)
  // Metadatos antes del primer byte para TODOS: así un producto inexistente responde 404 real y una
  // URL vieja responde 308 (sin esto Next transmite primero y queda en 200). Los metadatos son instantáneos.
  htmlLimitedBots: /.*/,
  // Los archivos del navegador se nombran solo con su huella (sin "(tienda)", "(sistema)", "[locale]"):
  // en Cloudflare los paréntesis de esos nombres provocaban un bucle de redirecciones en Chrome.
  webpack(config, { isServer, dev }) {
    if (!isServer && !dev) {
      config.output.filename = "static/chunks/[contenthash].js";
      config.output.chunkFilename = "static/chunks/[contenthash].js";
    }
    return config;
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Estructura nueva del catálogo (5-dic): las direcciones antiguas llevan a su lugar actual (no 404 para enlaces viejos).
  async redirects() {
    const to = (source: string, destination: string) => ({ source, destination, permanent: true });
    return [
      to("/sets", "/cadenas-con-dije"), to("/cadenas", "/cadenas-con-dije"), to("/dijes", "/cadenas-con-dije"),
      to("/religiosos", "/cadenas-con-dije"), to("/treboles", "/cadenas-con-dije"),
      to("/collares-con-dije", "/cadenas-con-dije"), to("/en/collares-con-dije", "/en/cadenas-con-dije"),
      to("/topitos", "/aretes?tipo=topitos"), to("/balineria", "/pulseras?tipo=balineria"), to("/pulseras-de-hilo", "/pulseras?tipo=tejida"),
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
export default withNextIntl(nextConfig);

if (process.env.NODE_ENV === "development" && process.env.DORATA_CF_DEV === "1") {
  // Expone bindings de Cloudflare en `next dev` (opcional; requiere wrangler login).
  void initOpenNextCloudflareForDev();
}
