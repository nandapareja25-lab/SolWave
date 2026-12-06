/**
 * Feed de productos para Google Merchant Center (RSS 2.0 + espacio de nombres g:).
 * Función pura: recibe los productos tal como los ve la tienda (mismos precios y disponibilidad que la página y el
 * checkout) y devuelve el XML, los artículos incluidos y los problemas encontrados.
 * Reglas: nada se inventa. Sin código de barras real → sin GTIN ni MPN (identifier_exists = no).
 */
import type { ProductDetail } from "@/server/types";

export type FeedIssue = { level: "error" | "warning"; productId: string; productName: string; sku: string | null; message: string };
export type FeedItem = {
  id: string; groupId: string | null; title: string; description: string; link: string; imageLink: string; additionalImages: string[];
  price: string; salePrice: string | null; availability: "in_stock" | "out_of_stock"; googleCategory: string; productType: string;
  sku: string; material: string | null;
};
export type FeedResult = { xml: string; items: FeedItem[]; issues: FeedIssue[]; excludedProducts: number };

/** Categoría de Google (taxonomía oficial, ID numérico) según la categoría de la tienda. */
const GOOGLE_CATEGORY: Record<string, string> = {
  "cadenas-con-dije": "196", cadenas: "196",          // Apparel & Accessories > Jewelry > Necklaces
  aretes: "194", topitos: "194",                      // … > Jewelry > Earrings
  pulseras: "191", "pulseras-de-hilo": "191", balineria: "191", // … > Jewelry > Bracelets
  dijes: "192",                                       // … > Jewelry > Charms & Pendants
};
const JEWELRY = "188";                                // … > Jewelry
export const googleCategoryFor = (categorySlug: string) => GOOGLE_CATEGORY[categorySlug] ?? JEWELRY;

const usd = (cents: number) => `${(cents / 100).toFixed(2)} USD`;

/** Texto plano desde markdown sencillo (títulos, negritas, listas, enlaces). */
export function plainText(md: string | null | undefined): string {
  if (!md) return "";
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/[*_`>|]/g, "")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Escapa para XML y quita caracteres de control que invalidan el documento. */
export function xmlEscape(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

const isHttps = (u: string | null | undefined): u is string => !!u && /^https:\/\/[^\s]+$/.test(u);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function buildGoogleFeed(products: ProductDetail[], opts: { site: string; storeName: string; brand: string }): FeedResult {
  const items: FeedItem[] = [];
  const issues: FeedIssue[] = [];
  let excludedProducts = 0;

  for (const p of products) {
    const link = `${opts.site}/${p.categorySlug}/${p.slug}`;
    const imgs = p.images.map((i) => i.url).filter(isHttps);
    const description = cut(plainText(p.descriptionMd) || plainText(p.shortDescription), 5000);
    const problems: string[] = [];
    if (!imgs.length) problems.push("No tiene fotografía (Google exige una imagen principal).");
    if (!description) problems.push("No tiene descripción.");
    if (!isHttps(link)) problems.push("La dirección del producto no es https.");
    if (problems.length) {
      excludedProducts++;
      for (const message of problems) issues.push({ level: "error", productId: p.id, productName: p.name, sku: p.variants[0]?.sku ?? null, message });
      continue;
    }
    if (description.length < 50) issues.push({ level: "warning", productId: p.id, productName: p.name, sku: p.variants[0]?.sku ?? null, message: "Descripción muy corta: Google recomienda más detalle." });
    if (imgs.length === 1) issues.push({ level: "warning", productId: p.id, productName: p.name, sku: p.variants[0]?.sku ?? null, message: "Solo tiene una fotografía." });

    const multi = p.variants.length > 1;
    if (multi && new Set(p.variants.map((v) => v.priceCents)).size > 1) {
      issues.push({ level: "warning", productId: p.id, productName: p.name, sku: null, message: "Sus variantes tienen precios distintos y la página abre con la principal: Google podría marcar diferencia de precio." });
    }
    for (const v of p.variants) {
      if (!(v.priceCents > 0)) {
        issues.push({ level: "error", productId: p.id, productName: p.name, sku: v.sku, message: "Precio en cero: no se incluye." });
        continue;
      }
      const onSale = v.compareAtCents != null && v.compareAtCents > v.priceCents;
      // Fotos de la variante (p. ej. la talla) + las generales, igual que la ficha.
      const own = p.images.filter((i) => !i.variantId || i.variantId === v.id).map((i) => i.url).filter(isHttps);
      const vImgs = own.length ? own : imgs;
      items.push({
        id: v.id, groupId: multi ? p.id : null,
        title: cut(multi && v.title ? `${p.name} · ${v.title}` : p.name, 150),
        description, link,
        imageLink: vImgs[0]!, additionalImages: vImgs.slice(1, 11),
        // Igual que la página: si hay precio anterior mayor, ese es el precio y el actual es la oferta (lo que cobra el checkout).
        price: usd(onSale ? v.compareAtCents! : v.priceCents), salePrice: onSale ? usd(v.priceCents) : null,
        availability: v.available ? "in_stock" : "out_of_stock",
        googleCategory: googleCategoryFor(p.categorySlug), productType: p.categoryName,
        sku: v.sku, material: p.material,
      });
    }
  }

  const tag = (name: string, value: string | null | undefined) => (value ? `      <g:${name}>${xmlEscape(value)}</g:${name}>\n` : "");
  const body = items.map((i) =>
    "    <item>\n" +
    tag("id", i.id) +
    `      <title>${xmlEscape(i.title)}</title>\n` +
    `      <description>${xmlEscape(i.description)}</description>\n` +
    `      <link>${xmlEscape(i.link)}</link>\n` +
    tag("image_link", i.imageLink) +
    i.additionalImages.map((u) => tag("additional_image_link", u)).join("") +
    tag("availability", i.availability) +
    tag("price", i.price) +
    tag("sale_price", i.salePrice) +
    tag("brand", opts.brand) +
    tag("condition", "new") +
    tag("identifier_exists", "no") +
    tag("google_product_category", i.googleCategory) +
    tag("product_type", i.productType) +
    tag("item_group_id", i.groupId) +
    tag("material", i.material) +
    `    </item>\n`).join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n` +
    `    <title>${xmlEscape(opts.storeName)}</title>\n    <link>${xmlEscape(opts.site)}</link>\n` +
    `    <description>${xmlEscape(`Productos de ${opts.storeName}`)}</description>\n` + body + "  </channel>\n</rss>\n";
  return { xml, items, issues, excludedProducts };
}

/** Validación del documento antes de servirlo: estructura y campos obligatorios de cada artículo. */
export function validateFeedXml(xml: string): string[] {
  const errors: string[] = [];
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) errors.push("Falta la declaración XML.");
  if (!/<rss version="2\.0" xmlns:g="http:\/\/base\.google\.com\/ns\/1\.0">/.test(xml)) errors.push("Falta el encabezado RSS de Google.");
  // etiquetas balanceadas (el documento no usa atributos en artículos ni CDATA)
  const stack: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([a-z_:]+)(?:\s[^>]*)?>/gi)) {
    const [, close, name] = m;
    if (name === "xml") continue;
    if (close) { if (stack.pop() !== name) { errors.push(`Etiqueta mal cerrada: ${name}`); break; } }
    else stack.push(name!);
  }
  if (stack.length) errors.push(`Etiquetas sin cerrar: ${stack.join(", ")}`);
  if (/&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml)) errors.push("Hay un & sin escapar.");
  for (const item of xml.split("<item>").slice(1)) {
    for (const req of ["g:id", "title", "description", "link", "g:image_link", "g:availability", "g:price", "g:brand", "g:condition"]) {
      if (!item.includes(`<${req}>`)) { errors.push(`Un artículo no tiene ${req}.`); break; }
    }
  }
  return errors;
}
