import { describe, expect, it } from "vitest";
import { buildGoogleFeed, googleCategoryFor, plainText, validateFeedXml, xmlEscape } from "@/lib/google-feed";
import type { ProductDetail } from "@/server/types";

const base = (over: Partial<ProductDetail> = {}): ProductDetail => ({
  id: "p1", slug: "cubanita-cruz-verde", categorySlug: "cadenas-con-dije", categoryName: "Cadenas con dije", name: "Cubanita + cruz verde",
  priceCents: 5999, compareAtCents: null, isNew: false, isOnSale: false, isFeatured: false, isSet: true, tags: [], warrantyName: null, hasWarranty: true,
  image: { url: "https://cdn.example.com/a.webp", alt: "a" }, defaultVariantId: "v1", variantCount: 1, available: true, publishedAt: "2026-12-01",
  shortDescription: "Corta", descriptionMd: "## Detalle\n**Cadena** cubana con cruz verde & brillo. Oro laminado 18K para todos los días.",
  material: "Oro laminado 18K", measurements: null, color: null, shippingNotes: null,
  images: [{ url: "https://cdn.example.com/a.webp", alt: "a" }, { url: "https://cdn.example.com/b.webp", alt: "b" }],
  variants: [{ id: "v1", sku: "7471", title: "Única", priceCents: 5999, compareAtCents: null, available: true, lowStock: false, swatch: null }],
  warranty: null, warrantyComponents: [], ...over,
} as ProductDetail);
const opts = { site: "https://maxlojewelry.com", storeName: "MAXLO", brand: "MAXLO" };

describe("feed de Google Merchant Center", () => {
  it("genera un XML válido con los campos obligatorios y sin identificadores inventados", () => {
    const f = buildGoogleFeed([base()], opts);
    expect(validateFeedXml(f.xml)).toEqual([]);
    expect(f.items).toHaveLength(1);
    expect(f.xml).toContain("<g:id>v1</g:id>");
    expect(f.xml).toContain("<g:price>59.99 USD</g:price>");
    expect(f.xml).toContain("<g:availability>in_stock</g:availability>");
    expect(f.xml).toContain("<g:brand>MAXLO</g:brand>");
    expect(f.xml).toContain("<g:condition>new</g:condition>");
    expect(f.xml).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(f.xml).toContain("<g:google_product_category>196</g:google_product_category>");
    expect(f.xml).toContain("<link>https://maxlojewelry.com/cadenas-con-dije/cubanita-cruz-verde</link>");
    expect(f.xml).toContain("<g:additional_image_link>https://cdn.example.com/b.webp</g:additional_image_link>");
    expect(f.xml).not.toMatch(/g:gtin|g:mpn/);
    expect(f.xml).toContain("cruz verde &amp; brillo"); // escapado
    expect(f.xml).not.toContain("**");
  });

  it("precio de oferta igual al de la página y el checkout", () => {
    const f = buildGoogleFeed([base({ variants: [{ id: "v1", sku: "7471", title: "Única", priceCents: 4999, compareAtCents: 5999, available: true, lowStock: false, swatch: null }] })], opts);
    expect(f.items[0]).toMatchObject({ price: "59.99 USD", salePrice: "49.99 USD" });
  });

  it("agotados se mantienen como out_of_stock", () => {
    const f = buildGoogleFeed([base({ variants: [{ id: "v1", sku: "7471", title: "Única", priceCents: 5999, compareAtCents: null, available: false, lowStock: false, swatch: null }] })], opts);
    expect(f.items[0]!.availability).toBe("out_of_stock");
  });

  it("excluye y reporta productos sin foto o con precio cero", () => {
    const f = buildGoogleFeed([
      base({ id: "p2", images: [{ url: null, alt: "x", illustration: "chain" }] }),
      base({ id: "p3", variants: [{ id: "v3", sku: "1", title: "Única", priceCents: 0, compareAtCents: null, available: true, lowStock: false, swatch: null }] }),
    ], opts);
    expect(f.items).toHaveLength(0);
    expect(f.issues.filter((i) => i.level === "error")).toHaveLength(2);
    expect(validateFeedXml(f.xml)).toEqual([]);
  });

  it("variantes comparten item_group_id", () => {
    const v = (id: string, title: string) => ({ id, sku: id, title, priceCents: 5999, compareAtCents: null, available: true, lowStock: false, swatch: null });
    const f = buildGoogleFeed([base({ variants: [v("a", "45 cm"), v("b", "50 cm")] })], opts);
    expect(f.items.map((i) => i.groupId)).toEqual(["p1", "p1"]);
    expect(f.items[1]!.title).toBe("Cubanita + cruz verde · 50 cm");
  });

  it("utilidades", () => {
    expect(googleCategoryFor("aretes")).toBe("194");
    expect(googleCategoryFor("pulseras")).toBe("191");
    expect(googleCategoryFor("religiosos")).toBe("188");
    expect(plainText("[Ver](https://x) **hola**")).toBe("Ver hola");
    expect(xmlEscape("a<b>\u0001")).toBe("a&lt;b&gt;");
    expect(validateFeedXml("<rss>")).not.toEqual([]);
  });
});
