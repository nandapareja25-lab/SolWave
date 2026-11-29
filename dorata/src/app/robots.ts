import type { MetadataRoute } from "next";
import { siteUrl } from "@/server/site";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const site = await siteUrl();
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] }], sitemap: `${site}/sitemap.xml` };
}
