import type { Announcement } from "@/lib/announcement";
import type { StoreMode } from "@/lib/store-mode";

export type JewelKind = "chain" | "hoops" | "studs" | "clover" | "beads" | "thread" | "set" | "medal" | "links";

export type ImageRef = {
  url: string | null;          // foto real (Storage). null → ilustración de respaldo
  thumb?: string | null;       // miniatura (400 px) para la galería de la ficha
  srcSet?: string | null;      // tarjetas: variantes 400w/800w para que el celular baje la más liviana
  illustration: JewelKind;
  tint?: string;               // color del hilo en ilustraciones de pulsera de hilo
  alt: string;
  variantId?: string | null;   // foto de una variante concreta (null = de todas)
};

export type StoreSettings = {
  storeName: string;
  descriptor: string;
  logoUrl: string | null;
  whatsappE164: string | null;
  contactEmail: string | null;
  social: { instagram?: string; tiktok?: string; facebook?: string };
  socialHandle: string | null;
  testimonialsEnabled: boolean;
  /** Texto de empaque configurable (null = no se menciona). */
  packagingNote: { es: string; en: string | null } | null;
  newsletterEnabled: boolean;
  isDemo: boolean;
};

export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  image: ImageRef;
  autoRule: "new" | "sale" | null;
  showInNav: boolean;
};

export type WarrantyPolicy = {
  code: string;
  /** null = duración aún no definida por la dueña ("por definir"). */
  months: number | null;
  /** Duración en días para lo que no se mide en meses (hilo y neopreno: 30 días). */
  days?: number | null;
  name: string;
  summary: string;
  coverageMd: string;
  exclusionsMd: string;
  /** Categorías que usan esta garantía por defecto (se configura en cada categoría). */
  categoryNames: string[];
};

export type ProductCard = {
  id: string;
  slug: string;
  categorySlug: string;
  name: string;
  priceCents: number;
  compareAtCents: number | null;
  isNew: boolean;
  isOnSale: boolean;
  isFeatured: boolean;
  isSet: boolean;
  /** Etiquetas del panel: tipo de pulsera (tejida, neopreno, balineria, oro-laminado), «artesanal», «topitos»… */
  tags: string[];
  warrantyName: string | null;
  /** Toda la pieza tiene garantía con duración definida (parcial o pendiente → false). */
  hasWarranty: boolean;
  image: ImageRef;
  defaultVariantId: string;
  variantCount: number;
  available: boolean;
  publishedAt: string;
};

export type Variant = {
  id: string;
  sku: string;
  title: string;
  priceCents: number;
  compareAtCents: number | null;
  available: boolean;
  lowStock: boolean;
  swatch: string | null;
};

export type ProductDetail = ProductCard & {
  categoryName: string;
  /** Categorías extra donde también aparece (panel › "También aparece en"). */
  extraCategorySlugs?: string[];
  collectionSlugs?: string[];
  shortDescription: string | null;
  descriptionMd: string | null;
  material: string | null;
  measurements: string | null;
  color: string | null;
  shippingNotes: string | null;
  images: ImageRef[];
  variants: Variant[];
  warranty: WarrantyPolicy | null;
  /** Si hay componentes, mandan sobre `warranty` (p. ej. balines 4 años + hilo por definir). */
  warrantyComponents: WarrantyComponent[];
};

export type WarrantyComponent = { label: string; policy: WarrantyPolicy | null };

export type LegalPageSummary = { kind: string; slug: string; title: string; inFooter?: boolean };
export type LegalPage = LegalPageSummary & {
  bodyMd: string;
  versionLabel: string | null;
  effectiveAt: string | null;
  inReview: boolean;
  /** true = se pidió otro idioma y se muestra la versión en español. */
  fallback?: boolean;
};

export type StoreModeInfo = {
  mode: StoreMode; liveAt: string | null; timezone: string;
  /** Capacidades reales (la tienda no promete lo que todavía no funciona). */
  canSell: boolean; shippingReady: boolean; certificatesReady: boolean;
};

export type ProductQuery = {
  categorySlug?: string;
  collectionSlug?: string;
  filter?: "new" | "sale";
  /** Tipo dentro de la categoría (etiqueta del producto), p. ej. «balineria». */
  type?: string;
  sort?: "featured" | "new" | "price-asc" | "price-desc";
  /** Texto del buscador (ya limpio con cleanQuery). */
  search?: string;
};

export type { Announcement };

/** Extra opcional del carrito (p. ej. bolsa de regalo). Precio y existencias los confirma la base al pagar. */
/** Oferta visible en la tienda (Panel › Descuentos › "Mostrar en la tienda"). */
export type StoreOffer = { code: string; percentOff: number | null; amountOffCents: number | null; freeShipping: boolean; minSubtotalCents: number | null; firstOrderOnly: boolean };

export type StoreAddon = { code: string; name: string; description: string; priceCents: number; maxPerItem: number; available: number; imageUrl: string | null };

/** Banner de portada (Panel › Configuración › Portada): foto para computadora y para celular. */
export type HomeBanner = { id: string; title: string; subtitle: string; ctaLabel: string; href: string; imageDesktop: string; imageMobile: string; textTone: "dark" | "light";
  /** false = banner diseñado por la dueña: solo la imagen, sin textos ni botón encima. */
  showText: boolean; textPosition: "left" | "center" | "right"; textPositionMobile: "top" | "bottom" };
