import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { discountPercent, formatUSD } from "@/lib/money";
import { ProductImage } from "./ProductImage";
import { QuickAdd } from "./QuickAdd";
import type { ProductCard as Card } from "@/server/types";
import { getStoreModeInfo } from "@/server/catalog";

export async function ProductCard({ product, priority }: { product: Card; priority?: boolean }) {
  const [t, mode] = await Promise.all([getTranslations("product"), getStoreModeInfo()]);
  /* Sin venta abierta no se muestra "+" (prometería carrito): todas las tarjetas llevan la misma flecha a la ficha. */
  const quickAdd = mode.canSell && product.available && product.variantCount === 1;
  const href = `/${product.categorySlug}/${product.slug}`;
  const pct = discountPercent(product.priceCents, product.compareAtCents);
  return (
    <article className="relative min-w-0 overflow-hidden rounded-[16px] border border-line bg-surface shadow-[0_1px_2px_rgba(17,17,17,.04)]">
      <Link href={href} className="group block">
        <div className="relative">
          <ProductImage image={product.image} className="aspect-[4/5]" priority={priority} />
          <div className="absolute left-2 top-2 z-[2] flex flex-col items-start gap-1">
            {product.isNew && <span className="rounded-full bg-surface px-2 py-1 text-[12px] font-semibold uppercase tracking-[.1em]">{t("new")}</span>}
            {pct && <span className="rounded-full bg-ink px-2 py-1 text-[12px] font-semibold uppercase tracking-[.1em] text-on-ink">−{pct}%</span>}
            {product.tags?.includes("artesanal") && <span className="rounded-full bg-pink px-2 py-1 text-[12px] font-semibold text-ink">{t("handmade")}</span>}
            {!product.available && <span className="rounded-full bg-surface px-2 py-1 text-[12px] font-semibold uppercase tracking-[.1em] text-ink-2">{t("soldOut")}</span>}
          </div>
        </div>
        <div className="px-3 pb-3"><h3 className="mt-3 line-clamp-2 min-h-[2.7em] font-display text-[16px] leading-[1.35] group-hover:underline group-hover:decoration-gold group-hover:underline-offset-4">{product.name}</h3>
        <p className="tabular mt-1 text-[15px] font-semibold">
          {formatUSD(product.priceCents)}
          {product.compareAtCents && <s className="ml-2 text-[13px] font-normal text-ink-3">{formatUSD(product.compareAtCents)}</s>}
        </p>
        <p className="mt-1 min-h-[1.4em] text-[12px] font-medium text-ink-2">{product.warrantyName ?? ""}</p></div>
      </Link>
      {quickAdd && (
        <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[4/5] [&>*]:pointer-events-auto">
          <QuickAdd
            label={t("quickAdd", { name: product.name })}
            addedLabel={t("added")}
            line={{ variantId: product.defaultVariantId, productSlug: product.slug, categorySlug: product.categorySlug, name: product.name, variantTitle: null, priceCents: product.priceCents, image: product.image, hasWarranty: product.hasWarranty }}
          />
        </div>
      )}
      {!quickAdd && (product.available || !mode.canSell) && (
        <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[4/5] [&>*]:pointer-events-auto">
          <Link href={href} aria-label={`${mode.canSell ? t("chooseOption") : t("viewPiece")}: ${product.name}`}
            className="press absolute bottom-2 right-2 z-[2] grid size-11 place-items-center rounded-full bg-surface text-ink shadow-[0_2px_8px_rgba(40,30,15,.14)]">
            <ChevronRight aria-hidden="true" size={18} strokeWidth={1.75} />
          </Link>
        </div>
      )}
    </article>
  );
}
