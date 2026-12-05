import { describe, expect, it } from "vitest";
import { type CatalogItem, type CatalogVariant, isUpToDate, priceLookupKey, productPayload, shouldSell, stripeProductId, syncHash, variantsNeedingPrice } from "@/lib/stripe-catalog-plan";

const v0: CatalogVariant = { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", sku: "7326", code: "P00012", title: null, price_cents: 2999, stripe_price_id: null, stripe_amount: null };
const base = (): CatalogItem => ({
  kind: "product", id: "11111111-2222-3333-4444-555555555555", status: "active", name: "Topitos circón negro 4 mm", name_en: "Black zircon studs 4 mm",
  description: "Topitos  en oro laminado.", category: "Aretes", image_path: "x/y-800.webp",
  variants: [v0],
  sync: null,
});

describe("sincronización del catálogo con Stripe", () => {
  it("usa identificadores fijos (reintentar no duplica)", () => {
    expect(stripeProductId(base())).toBe("maxlo_11111111222233334444555555555555");
    expect(stripeProductId({ kind: "addon", id: base().id })).toBe("maxlo_addon_11111111222233334444555555555555");
    expect(priceLookupKey("product", v0.id)).toBe("maxlo_v_aaaaaaaabbbbccccddddeeeeeeeeeeee");
  });

  it("solo vende piezas publicadas con precio", () => {
    expect(shouldSell(base())).toBe(true);
    expect(shouldSell({ ...base(), status: "draft" })).toBe(false);
    expect(shouldSell({ ...base(), variants: [] })).toBe(false);
  });

  it("no envía costos y guarda el SKU en metadatos", () => {
    const p = productPayload(base(), "https://img/x.webp");
    expect(p.metadata.sku).toBe("7326");
    expect(p.metadata.internal_code).toBe("P00012");
    expect(p.description).toBe("Topitos en oro laminado.");
    expect(JSON.stringify(p)).not.toMatch(/cost|margin|costo|margen/i);
  });

  it("detecta cambios de precio, texto o foto", () => {
    const synced: CatalogItem = { ...base(), variants: [{ ...v0, stripe_price_id: "price_1", stripe_amount: 2999 }] };
    synced.sync = { stripe_product_id: "maxlo_x", status: "synced", synced_hash: syncHash(synced, "u"), last_error: null, last_synced_at: null, livemode: true };
    expect(isUpToDate(synced, "u")).toBe(true);
    expect(isUpToDate(synced, "otra-foto")).toBe(false);
    const nuevoPrecio = { ...synced, variants: [{ ...v0, stripe_price_id: "price_1", stripe_amount: 2999, price_cents: 3499 }] };
    expect(variantsNeedingPrice(nuevoPrecio)).toHaveLength(1);
    expect(isUpToDate(nuevoPrecio, "u")).toBe(false);
    expect(isUpToDate({ ...synced, name: "Otro nombre" }, "u")).toBe(false);
  });

  it("una pieza retirada queda al día solo cuando está archivada en Stripe", () => {
    const off: CatalogItem = { ...base(), status: "archived", sync: { stripe_product_id: "maxlo_x", status: "synced", synced_hash: null, last_error: null, last_synced_at: null, livemode: true } };
    expect(isUpToDate(off, null)).toBe(false);
    expect(isUpToDate({ ...off, sync: { ...off.sync!, status: "archived" } }, null)).toBe(true);
  });
});
