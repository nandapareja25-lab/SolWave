import type { MetadataRoute } from "next";
import { siteUrl } from "@/server/site";
import { getCategories, getCollections, getLegalPages, listProducts } from "@/server/catalog";

export const revalidate = 3600;

type Entry = MetadataRoute.Sitemap[number];

/** Cada página pública en sus dos idiomas, con hreflang (español sin prefijo, inglés en /en, x-default = español). */
function both(site: string, path: string, rest: Omit<Entry, "url" | "alternates">): Entry[] {
  const p = path === "/" ? "" : path;
  const es = `${site}${p}` || site;
  const en = `${site}/en${p}`;
  const alternates = { languages: { es, en, "x-default": es } };
  return [{ url: es, alternates, ...rest }, { url: en, alternates, ...rest }];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await siteUrl();
  const base: MetadataRoute.Sitemap = [
    ...both(site, "/", { changeFrequency: "daily", priority: 1 }),
    ...both(site, "/tienda", { changeFrequency: "daily", priority: 0.9 }),
  ];
  try {
    const [cats, products, legal, cols] = await Promise.all([getCategories(), listProducts(), getLegalPages(), getCollections()]);
    return [
      ...base,
      ...cats.flatMap((c) => both(site, `/${c.slug}`, { changeFrequency: "daily", priority: 0.8 })),
      ...products.flatMap((p) => both(site, `/${p.categorySlug}/${p.slug}`, { lastModified: p.publishedAt, changeFrequency: "weekly", priority: 0.7 })),
      ...cols.flatMap((c) => both(site, `/colecciones/${c.slug}`, { changeFrequency: "weekly", priority: 0.6 })),
      ...legal.filter((l) => l.slug !== "contacto").flatMap((l) => both(site, `/${l.slug}`, { changeFrequency: "monthly", priority: 0.3 })),
      ...both(site, "/contacto", { changeFrequency: "monthly", priority: 0.3 }),
    ];
  } catch (e) {
    console.error("sitemap_degraded", e instanceof Error ? e.message : "unknown");
    return base; // si la base no responde, un mapa mínimo antes que romper el despliegue
  }
}
