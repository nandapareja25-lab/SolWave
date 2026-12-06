import "server-only";
import { buildGoogleFeed, validateFeedXml, type FeedResult } from "@/lib/google-feed";
import { getStoreSettings, listProductDetails } from "@/server/catalog";
import { siteUrl } from "@/server/site";

export const GOOGLE_FEED_PATH = "/feeds/google-products.xml";

/** Feed de Google Merchant Center desde Supabase: solo productos publicados, mismos precios y disponibilidad que la tienda. */
export async function getGoogleFeed(): Promise<FeedResult & { validation: string[]; generatedAt: string; site: string }> {
  const [products, settings, site] = await Promise.all([listProductDetails(), getStoreSettings(), siteUrl()]);
  const feed = buildGoogleFeed(products, { site, storeName: settings.storeName || "MAXLO", brand: "MAXLO" });
  return { ...feed, validation: validateFeedXml(feed.xml), generatedAt: new Date().toISOString(), site };
}
