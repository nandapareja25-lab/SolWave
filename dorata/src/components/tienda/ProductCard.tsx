import { getTranslations } from "next-intl/server";
import { discountPercent, formatUSD } from "@/lib/money";
import { ProductImage } from "./ProductImage";
import { FavoriteButton } from "./Favorites";
import { QuickView } from "./QuickView";
import type { ProductCard as Card } from "@/server/types";
import { getStoreModeInfo } from "@/server/catalog";
import { Link } from "@/i18n/navigation";

/** Tarjeta de producto: foto grande protagonista, nombre, precio, disponibilidad, favoritos y vista rápida. */
export async function ProductCard({ product, priority }: { product: Card; priority?: boolean }) {
  const [t, mode] = await Promise.all([getTranslations("product"), getStoreModeInfo()]);
  const href = `/${product.categorySlug}/${product.slug}`;
  const pct = discountPercent(product.priceCents, product.compareAtCents);
  // Máximo 2 etiquetas sobre la foto; «Agotado» primero. Sin «Última unidad»: presentación sin presión (decisión de la dueña).
  const soldOut = !product.available ? t("soldOut") : null;
  const badges = ([soldOut, product.isNew && t("new"), pct && `−${pct}%`, product.tags?.includes("artesanal") && t("handmade")].filter(Boolean) as string[]).slice(0, 2);
  const canQuickBuy = mode.canSell && product.available && product.variantCount === 1;
  return (
    <article className="group relative min-w-0">
      <div className="relative overflow-hidden rounded-[14px] bg-pink-soft">
        <Link href={href} tabIndex={-1} aria-hidden="true" className="block">
          <ProductImage image={product.image} className="aspect-[4/5] transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none" priority={priority} />
        </Link>
        {badges.length > 0 && (
          <div className="pointer-events-none absolute left-2 top-2 z-[2] flex flex-col items-start gap-1">
            {badges.map((b, i) => <span key={b} className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-[.06em] ${b === soldOut ? "bg-ink/80 text-on-ink" : b === t("new") ? "bg-surface text-ink" : "bg-pink text-ink"}`}>{b}</span>)}
          </div>
        )}
        <FavoriteButton id={product.id} name={product.name} addLabel={t("favAdd")} removeLabel={t("favRemove")} />
        <QuickView
          data={{
            name: product.name, href, price: formatUSD(product.priceCents), compare: product.compareAtCents ? formatUSD(product.compareAtCents) : null,
            imageUrl: product.image.url, imageAlt: product.image.alt, available: product.available, warranty: product.warrantyName, badges,
            line: canQuickBuy ? { variantId: product.defaultVariantId, productSlug: product.slug, categorySlug: product.categorySlug, name: product.name, variantTitle: null, priceCents: product.priceCents, image: product.image, hasWarranty: product.hasWarranty } : null,
          }}
          labels={{ open: t("quickView"), close: t("close"), details: t("viewDetails"), add: t("addToCart"), added: t("added"), available: t("inStock"), soldOut: t("soldOut"), noPhoto: t("noPhoto"), giftReady: t("giftReady") }}
        />
      </div>
      <Link href={href} className="mt-2.5 block px-0.5">
        <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.35] text-ink group-hover:underline group-hover:decoration-pink group-hover:decoration-2 group-hover:underline-offset-4 md:text-[15px]">{product.name}</h3>
        <p className="tabular mt-1 text-[15px] font-extrabold">
          {formatUSD(product.priceCents)}
          {product.compareAtCents && <s className="ml-2 text-[13px] font-normal text-ink-3">{formatUSD(product.compareAtCents)}</s>}
        </p>
        <p className={`mt-0.5 text-[12px] font-semibold ${product.available ? "text-ink-2" : "text-ink-3"}`}>{product.available ? t("inStock") : t("soldOut")}</p>
      </Link>
    </article>
  );
}
