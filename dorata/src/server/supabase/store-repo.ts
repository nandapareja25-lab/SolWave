import "server-only";
import { supabasePublicConfig } from "@/server/supabase/rpc";
import { getLocale } from "next-intl/server";
import { hasDuration } from "@/lib/warranty";
import type { HomeBanner,
  StoreAddon, StoreOffer, Category, ImageRef, JewelKind, LegalPage, LegalPageSummary, ProductDetail, StoreSettings, Variant, WarrantyComponent, WarrantyPolicy,
} from "@/server/types";

/**
 * Lectura de la tienda desde Supabase con la clave PUBLICABLE: todo pasa por RLS
 * (solo productos activos, categorías visibles, políticas publicadas). Caché ISR de 60 s
 * con la etiqueta "catalog" para invalidarla al guardar en el panel (fase 3).
 */
const REVALIDATE = 60;
const TAG = "catalog";

async function rest<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const cfg = supabasePublicConfig();
  if (!cfg) throw new Error("SUPABASE_NOT_CONFIGURED");
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method: init?.method ?? "GET",
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", "Accept-Profile": "public" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    next: { revalidate: REVALIDATE, tags: [TAG] },
  });
  if (!res.ok) throw new Error(`SUPABASE_${res.status}_${path.split("?")[0]}`);
  return (await res.json()) as T;
}

type Lang = "es" | "en";
/** Idioma de la petición; fuera de una petición (o si falla), español. */
async function lang(): Promise<Lang> {
  try { return (await getLocale()) === "en" ? "en" : "es"; } catch { return "es"; }
}
/** Traducción del idioma pedido sobre la base en español. El slug SIEMPRE es el español (mismas URL en ambos idiomas). */
function pick<T extends { locale: string }>(list: T[] | undefined, l: Lang): T | undefined {
  const es = list?.find((x) => x.locale === "es");
  if (!es || l === "es") return es;
  const en = list?.find((x) => x.locale === "en");
  if (!en) return es;
  const merged = { ...es } as Record<string, unknown>;
  for (const [k, v] of Object.entries(en)) if (k !== "slug" && v !== null && v !== "") merged[k] = v;
  return merged as T;
}

export function publicStorageUrl(bucket: string, path: string | null | undefined): string | null {
  const cfg = supabasePublicConfig();
  if (!cfg || !path) return null;
  return `${cfg.url}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Ilustración de respaldo según la categoría mientras la pieza no tenga foto. */
const FALLBACK: Record<string, JewelKind> = {
  cadenas: "chain", dijes: "clover", "collares-con-dije": "set", "cadenas-con-dije": "set", aretes: "hoops", topitos: "studs", pulseras: "links", "pulseras-de-hilo": "thread",
  balineria: "beads", sets: "set", religiosos: "medal", treboles: "clover", nuevos: "studs", ofertas: "hoops",
};
const fallbackFor = (slug: string): JewelKind => FALLBACK[slug] ?? "chain";

// ---------- ajustes ----------
type SettingsRow = {
  store_name: string; descriptor: string; logo_path: string | null; whatsapp_e164: string | null; contact_email: string | null;
  social_links: Record<string, string>; newsletter_enabled: boolean; testimonials_enabled: boolean; packaging_note: Record<string, string>;
};

export async function sbSettings(): Promise<StoreSettings> {
  const [s] = await rest<SettingsRow[]>(
    "store_settings?select=store_name,descriptor,logo_path,whatsapp_e164,contact_email,social_links,newsletter_enabled,testimonials_enabled,packaging_note&id=eq.1");
  if (!s) throw new Error("SETTINGS_MISSING");
  const ig = s.social_links?.instagram ?? null;
  const handle = ig ? `@${ig.replace(/\/+$/, "").split("/").pop()}` : null;
  return {
    storeName: s.store_name, descriptor: s.descriptor, logoUrl: publicStorageUrl("brand", s.logo_path),
    whatsappE164: s.whatsapp_e164, contactEmail: s.contact_email,
    social: { instagram: s.social_links?.instagram, tiktok: s.social_links?.tiktok, facebook: s.social_links?.facebook },
    socialHandle: handle, testimonialsEnabled: s.testimonials_enabled, newsletterEnabled: s.newsletter_enabled,
    packagingNote: s.packaging_note?.es ? { es: s.packaging_note.es, en: s.packaging_note.en || null } : null, isDemo: false,
  };
}

// ---------- garantías y categorías ----------
type PolicyRow = { id: string; code: string; duration_months: number | null; duration_days: number | null; sort_order: number;
  warranty_policy_translations: { locale: string; name: string; summary: string; coverage_md: string; exclusions_md: string }[] };
type CategoryRow = { id: string; image_path: string | null; is_visible: boolean; show_in_nav: boolean; sort_order: number;
  auto_rule: "new" | "sale" | null; default_warranty_policy_id: string | null;
  category_translations: { locale: string; name: string; slug: string; description: string | null }[] };

async function policyRows() {
  return rest<PolicyRow[]>("warranty_policies?select=id,code,duration_months,duration_days,sort_order,warranty_policy_translations(locale,name,summary,coverage_md,exclusions_md)&is_active=is.true&order=sort_order");
}
async function categoryRows() {
  return rest<CategoryRow[]>("categories?select=id,image_path,is_visible,show_in_nav,sort_order,auto_rule,default_warranty_policy_id,category_translations(locale,name,slug,description)&order=sort_order");
}

function toPolicy(p: PolicyRow, categoryNames: string[], l: Lang = "es"): WarrantyPolicy | null {
  const t = pick(p.warranty_policy_translations, l);
  if (!t) return null;
  return { code: p.code, months: p.duration_months, days: p.duration_days, name: t.name, summary: t.summary, coverageMd: t.coverage_md, exclusionsMd: t.exclusions_md, categoryNames };
}

export async function sbCategories(): Promise<Category[]> {
  const [rows, l] = await Promise.all([categoryRows(), lang()]);
  return rows.flatMap((c) => {
    const t = pick(c.category_translations, l);
    if (!t) return [];
    return [{
      id: c.id, slug: t.slug, name: t.name, description: t.description, autoRule: c.auto_rule, showInNav: c.show_in_nav,
      image: { url: publicStorageUrl("category-media", c.image_path), illustration: fallbackFor(t.slug), alt: t.name },
    }];
  });
}

type CollectionRow = { id: string; image_path: string | null; starts_at: string | null; ends_at: string | null;
  collection_translations: { locale: string; name: string; slug: string; description: string | null }[] };

/** Colecciones visibles y dentro de sus fechas (si las tienen). Se muestran como Category para reutilizar la vista. */
export async function sbCollections(): Promise<Category[]> {
  const rows = await rest<CollectionRow[]>("collections?select=id,image_path,starts_at,ends_at,collection_translations(locale,name,slug,description)&is_visible=is.true&order=sort_order");
  const now = Date.now(); const l = await lang();
  return rows.flatMap((c) => {
    const t = pick(c.collection_translations, l);
    if (!t || (c.starts_at && Date.parse(c.starts_at) > now) || (c.ends_at && Date.parse(c.ends_at) <= now)) return [];
    return [{ id: c.id, slug: t.slug, name: t.name, description: t.description, autoRule: null, showInNav: false,
      image: { url: publicStorageUrl("category-media", c.image_path), illustration: "set" as JewelKind, alt: t.name } }];
  });
}

export async function sbWarranties(): Promise<WarrantyPolicy[]> {
  const [policies, cats, l] = await Promise.all([policyRows(), categoryRows(), lang()]);
  return policies.flatMap((p) => {
    const names = cats.filter((c) => c.default_warranty_policy_id === p.id && !c.auto_rule)
      .map((c) => pick(c.category_translations, l)?.name).filter((n): n is string => !!n);
    const pol = toPolicy(p, names, l);
    return pol ? [pol] : [];
  });
}

// ---------- productos ----------
type ProductRow = {
  id: string; is_featured: boolean; is_new: boolean; is_on_sale: boolean; published_at: string | null; created_at: string;
  material: string | null; measurements: string | null; color: string | null; shipping_notes: string | null;
  warranty_policy_id: string | null; tags: string[] | null;
  product_translations: { locale: string; name: string; slug: string; short_description: string | null; description_md: string | null }[];
  product_variants: { id: string; sku: string; title: string; price_cents: number; compare_at_cents: number | null; is_default: boolean;
    is_active: boolean; position: number; options: Record<string, string> }[];
  product_media: { storage_path: string; variants: Record<string, string>; alt: Record<string, string>; position: number; kind: string; variant_id: string | null }[];
  product_warranty_components: { position: number; label: Record<string, string>; warranty_policy_id: string | null }[];
  category: { id: string; default_warranty_policy_id: string | null; category_translations: { locale: string; name: string; slug: string }[] } | null;
  product_collections: { collections: { is_set: boolean; is_visible: boolean; collection_translations: { locale: string; slug: string }[] } | null }[];
  product_categories: { categories: { is_visible: boolean; category_translations: { locale: string; slug: string }[] } | null }[];
};

const PRODUCT_SELECT = [
  "id,is_featured,is_new,is_on_sale,published_at,created_at,material,measurements,color,shipping_notes,warranty_policy_id,tags",
  "product_translations(locale,name,slug,short_description,description_md)",
  "product_variants(id,sku,title,price_cents,compare_at_cents,is_default,is_active,position,options)",
  "product_media(storage_path,variants,alt,position,kind,variant_id)",
  "product_warranty_components(position,label,warranty_policy_id)",
  "category:categories!products_primary_category_id_fkey(id,default_warranty_policy_id,category_translations(locale,name,slug))",
  "product_collections(collections(is_set,is_visible,collection_translations(locale,slug)))",
  "product_categories(categories(is_visible,category_translations(locale,slug)))",
].join(",");

/** Colores de hilo para la muestra de color de la variante (solo presentación; editable en el panel en fase 3). */
const SWATCH_HINTS: [RegExp, string][] = [
  [/negr/i, "#1C1915"], [/roj/i, "#7A1E22"], [/azul/i, "#22406E"], [/rosad|rosa/i, "#C2456E"], [/blanc/i, "#F5F1EA"], [/verde/i, "#2F5D46"],
];
const swatchFor = (title: string) => SWATCH_HINTS.find(([re]) => re.test(title))?.[1] ?? null;

function mediaUrl(m: ProductRow["product_media"][number], size: "400" | "800" | "1600"): string | null {
  return publicStorageUrl("product-media", m.variants?.[size] ?? m.variants?.["800"] ?? m.storage_path);
}

/** 400w/800w solo si existen ambas variantes (si falta una, la tarjeta usa la de 800 como siempre). */
function cardSrcSet(m: ProductRow["product_media"][number]): string | null {
  const a = m.variants?.["400"], b = m.variants?.["800"];
  return a && b ? `${publicStorageUrl("product-media", a)} 400w, ${publicStorageUrl("product-media", b)} 800w` : null;
}

export async function sbProducts(): Promise<ProductDetail[]> {
  const [rows, policies, l] = await Promise.all([
    rest<ProductRow[]>(`products?select=${PRODUCT_SELECT}&status=eq.active&order=published_at.desc.nullslast`),
    policyRows(), lang(),
  ]);
  const policyById = new Map(policies.map((p) => [p.id, toPolicy(p, [], l)] as const));
  const variantIds = rows.flatMap((r) => r.product_variants.filter((v) => v.is_active).map((v) => v.id));
  const availability = variantIds.length
    ? await rest<{ variant_id: string; available: boolean; low_stock: boolean }[]>("rpc/variant_availability", { method: "POST", body: { p_variant_ids: variantIds } })
    : [];
  const stock = new Map(availability.map((a) => [a.variant_id, a]));

  return rows.flatMap((r): ProductDetail[] => {
    const t = pick(r.product_translations, l);
    const ct = pick(r.category?.category_translations, l);
    const variantsRaw = r.product_variants.filter((v) => v.is_active).sort((a, b) => a.position - b.position);
    if (!t || !ct || variantsRaw.length === 0) return [];
    const def = variantsRaw.find((v) => v.is_default) ?? variantsRaw[0]!;
    const variants: Variant[] = variantsRaw.map((v) => ({
      id: v.id, sku: v.sku, title: v.title, priceCents: v.price_cents, compareAtCents: v.compare_at_cents,
      available: stock.get(v.id)?.available ?? false, lowStock: stock.get(v.id)?.low_stock ?? false,
      swatch: variantsRaw.length > 1 ? swatchFor(v.title) : null,
    }));
    const media = [...r.product_media].filter((m) => m.kind === "image").sort((a, b) => a.position - b.position);
    const illustration = fallbackFor(ct.slug);
    const images: ImageRef[] = media.length
      ? media.map((m) => ({ url: mediaUrl(m, "1600"), thumb: mediaUrl(m, "400"), illustration, alt: m.alt?.[l] || m.alt?.es || t.name, variantId: m.variant_id }))
      : [{ url: null, illustration, alt: t.name }];
    const cardImage: ImageRef = media[0] ? { url: mediaUrl(media[0], "800"), srcSet: cardSrcSet(media[0]), illustration, alt: media[0].alt?.[l] || media[0].alt?.es || t.name } : images[0]!;

    const warranty = policyById.get(r.warranty_policy_id ?? r.category?.default_warranty_policy_id ?? "") ?? null;
    const components: WarrantyComponent[] = [...r.product_warranty_components].sort((a, b) => a.position - b.position)
      .map((c) => ({ label: c.label?.[l] || c.label?.es || "", policy: c.warranty_policy_id ? policyById.get(c.warranty_policy_id) ?? null : null }));
    const firstDefined = components.find((c) => c.policy?.months) ?? components.find((c) => hasDuration(c.policy));
    // Cobertura COMPLETA: si hay componentes, todos deben tener duración definida (regla de integridad del carrito).
    const hasWarranty = components.length ? components.every((c) => hasDuration(c.policy)) : hasDuration(warranty);
    const warrantyName = components.length
      ? firstDefined ? `${firstDefined.label.split(" ")[0]}: ${firstDefined.policy!.name.replace("Garantía ", "garantía ")}` : null
      : warranty?.name ?? null;

    return [{
      id: r.id, slug: t.slug, categorySlug: ct.slug, categoryName: ct.name, name: t.name,
      priceCents: def.price_cents, compareAtCents: def.compare_at_cents,
      isNew: r.is_new, isOnSale: r.is_on_sale, isFeatured: r.is_featured,
      tags: r.tags ?? [],
      isSet: ct.slug === "sets" || ct.slug === "collares-con-dije" || ct.slug === "cadenas-con-dije" || r.product_collections.some((pc) => pc.collections?.is_set),
      extraCategorySlugs: r.product_categories.flatMap((pc) => (pc.categories?.is_visible ? pc.categories.category_translations.filter((x) => x.locale === "es").map((x) => x.slug) : [])),
      collectionSlugs: r.product_collections.flatMap((pc) => (pc.collections?.is_visible ? pc.collections.collection_translations.filter((x) => x.locale === "es").map((x) => x.slug) : [])),
      warrantyName, hasWarranty, image: cardImage, images,
      defaultVariantId: def.id, variantCount: variants.length, available: variants.some((v) => v.available),
      publishedAt: r.published_at ?? r.created_at,
      shortDescription: t.short_description, descriptionMd: t.description_md,
      material: r.material, measurements: r.measurements, color: r.color, shippingNotes: r.shipping_notes,
      variants, warranty, warrantyComponents: components,
    }];
  });
}

// ---------- políticas ----------
type LegalListRow = { kind: string; slug: string; title: string; show_in_footer: boolean; has_published_version: boolean };
type LegalRow = { kind: string; slug: string; title: string; body_md: string | null; version_label: string | null;
  effective_at: string | null; legal_review_status: string | null; locale: string | null } | null;

export async function sbLegalPages(): Promise<LegalPageSummary[]> {
  const rows = await rest<LegalListRow[]>("rpc/public_legal_pages", { method: "POST", body: { p_locale: await lang() } });
  return rows.filter((r) => r.has_published_version).map(({ kind, slug, title, show_in_footer }) => ({ kind, slug, title, inFooter: show_in_footer }));
}

export async function sbLegalPage(slug: string): Promise<LegalPage | null> {
  const l = await lang();
  const r = await rest<LegalRow>("rpc/public_legal_page", { method: "POST", body: { p_slug: slug, p_locale: l } });
  if (!r) return null;
  return {
    kind: r.kind, slug: r.slug, title: r.title, bodyMd: r.body_md ?? "",
    versionLabel: r.version_label, effectiveAt: r.effective_at,
    // Se pidió inglés pero solo existe la versión en español: se muestra con un aviso.
    fallback: l !== "es" && r.locale === "es",
    // Sin versión publicada, o publicada pero sin aprobación legal → se muestra el aviso "en preparación".
    inReview: !r.body_md || r.legal_review_status !== "approved",
  };
}

// ---------- extras del carrito (bolsa de regalo) ----------
type AddonRow = { code: string; name: Record<string, string>; description: Record<string, string>; price_cents: number;
  image_path: string | null; max_per_item: number; available: number };

type OfferRow = { code: string; type: string; percent_off: string | number | null; amount_off_cents: number | null; min_subtotal_cents: number | null; first_order_only: boolean };
export async function sbStoreOffer(): Promise<StoreOffer | null> {
  const rows = await rest<OfferRow[]>("rpc/public_store_offer", { method: "POST", body: {} });
  const r = rows[0];
  if (!r) return null;
  return { code: r.code, percentOff: r.percent_off == null ? null : Number(r.percent_off), amountOffCents: r.amount_off_cents,
    freeShipping: r.type === "free_shipping", minSubtotalCents: r.min_subtotal_cents, firstOrderOnly: r.first_order_only };
}

export async function sbAddons(): Promise<StoreAddon[]> {
  const [rows, locale] = await Promise.all([rest<AddonRow[]>("rpc/public_store_addons", { method: "POST", body: {} }), lang()]);
  return rows.map((r) => ({
    code: r.code, name: r.name?.[locale] ?? r.name?.es ?? r.code, description: r.description?.[locale] ?? r.description?.es ?? "",
    priceCents: r.price_cents, maxPerItem: r.max_per_item, available: Math.max(0, Math.floor(r.available)),
    imageUrl: r.image_path ? (r.image_path.startsWith("/") ? r.image_path : publicStorageUrl(r.image_path.startsWith("addons/") ? "category-media" : "brand", r.image_path)) : null,
  }));
}

// ---------- portada: banners y más vendidos ----------
type BannerRow = { id: string; title: Record<string, string>; subtitle: Record<string, string>; cta_label: Record<string, string>; href: string;
  image_desktop: string; image_mobile: string; text_tone: "dark" | "light";
  show_text?: boolean; text_position?: "left" | "center" | "right"; text_position_mobile?: "top" | "bottom" };

export async function sbBanners(): Promise<HomeBanner[]> {
  const [rows, locale] = await Promise.all([rest<BannerRow[]>("rpc/public_home_banners", { method: "POST", body: {} }), lang()]);
  const tx = (o: Record<string, string> | null) => o?.[locale] || o?.es || "";
  return rows.map((r) => ({ id: r.id, title: tx(r.title), subtitle: tx(r.subtitle), ctaLabel: tx(r.cta_label), href: r.href, textTone: r.text_tone,
    showText: r.show_text ?? true, textPosition: r.text_position ?? "left", textPositionMobile: r.text_position_mobile ?? "bottom",
    imageDesktop: publicStorageUrl("category-media", r.image_desktop) ?? "", imageMobile: publicStorageUrl("category-media", r.image_mobile) ?? "" }));
}

/** Ids de productos con ventas pagadas reales, de más a menos vendidos. */
export async function sbBestSellerIds(): Promise<string[]> {
  return rest<string[]>("rpc/public_best_sellers", { method: "POST", body: { p_limit: 8 } });
}

/** Dirección antigua de un producto renombrado ('/p/<slug-viejo>' → '/p/<slug-nuevo>'). */
export async function sbProductRedirect(oldSlug: string): Promise<string | null> {
  if (!/^[a-z0-9-]{1,160}$/.test(oldSlug)) return null;
  // Las direcciones de producto usan el enlace en español en ambos idiomas (/en/<categoría>/<enlace-es>),
  // así que la redirección se busca siempre en la tabla española.
  const rows = await rest<{ to_path: string }[]>(`slug_redirects?select=to_path&locale=eq.es&from_path=eq.${encodeURIComponent(`/p/${oldSlug}`)}&limit=1`);
  const to = rows[0]?.to_path;
  return to?.startsWith("/p/") ? to.slice(3) : null;
}
