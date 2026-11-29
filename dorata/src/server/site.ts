import "server-only";
import { headers } from "next/headers";
import { configuredSiteUrl } from "@/lib/site";

/** Origen absoluto para enlaces canónicos, sitemap y datos de Google. */
export async function siteUrl(): Promise<string> {
  const configured = configuredSiteUrl();
  if (configured) return configured;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host && /^[a-z0-9.:-]+$/i.test(host)) {
      const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
      return `${proto === "http" ? "http" : "https"}://${host}`;
    }
  } catch { /* fuera de una petición (build) */ }
  return "http://localhost:3000";
}
