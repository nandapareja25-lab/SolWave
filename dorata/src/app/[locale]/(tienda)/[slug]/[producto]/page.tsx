import { configuredSiteUrl } from "@/lib/site";
import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BadgeCheck, Gift, Lock, MessageCircle, ShieldCheck, Truck } from "lucide-react";
import { InstagramIcon as Instagram } from "@/components/brand/SocialIcons";
import { formatPolicy, hasDuration } from "@/lib/warranty";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { ProductCard } from "@/components/tienda/ProductCard";
import { SectionHeading } from "@/components/tienda/SectionHeading";
import { AddToCart } from "@/components/catalogo/AddToCart";
import { ShippingInfo } from "@/components/catalogo/ShippingInfo";
import { deliveryConfig } from "@/server/shipping";
import { NewsletterForm } from "@/components/tienda/NewsletterForm";
import { newsletterLabels } from "@/components/tienda/labels";
import { TrackProductView } from "@/components/tienda/AnalyticsTracker";
import { AdsViewItem } from "@/components/tienda/AdsEvents";
import { ProductGallery } from "@/components/catalogo/ProductGallery";
import { VariantProvider } from "@/components/catalogo/VariantContext";
import { getProduct, getProductRedirect, getRelated, getStoreAddons, getStoreModeInfo, getStoreSettings, getLegalPages, hasLegalPage } from "@/server/catalog";
import { discountPercent } from "@/lib/money";
import { whatsappLink } from "@/lib/whatsapp";

type Params = { locale: string; slug: string; producto: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug, producto } = await params;
  const p = await getProduct(slug, producto);
  if (!p) return {};
  const alternates = localeAlternates(locale, `/${p.categorySlug}/${p.slug}`);
  const url = alternates.canonical as string;
  return {
    title: p.name,
    description: p.shortDescription ?? undefined,
    alternates,
    openGraph: { title: p.name, description: p.shortDescription ?? undefined, url, type: "website" },
  };
}

export default async function ProductPage({ params }: { params: Promise<Params> }) {
  const { locale, slug, producto } = await params;
  setRequestLocale(locale);
  // Las redirecciones conservan el idioma (/en/...); sin esto, una dirección vieja en inglés abría la página en español.
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  const p = await getProduct(slug, producto);
  if (!p) {
    const moved = await getProductRedirect(producto);
    if (moved && moved !== producto) permanentRedirect(`${prefix}/${slug}/${moved}`);
    notFound();
  }
  if (p.categorySlug !== slug) permanentRedirect(`${prefix}/${p.categorySlug}/${p.slug}`); // URL canónica única

  const [t, related, settings, mode, warrantyPage, legal, delivery] = await Promise.all([getTranslations("product"), getRelated(p), getStoreSettings(), getStoreModeInfo(), hasLegalPage("garantia"), getLegalPages(), deliveryConfig(locale === "en" ? "en" : "es")]);
  const legalHref = (kind: string) => { const x = legal.find((l) => l.kind === kind); return x ? `/${x.slug}` : null; };
  const pct = discountPercent(p.priceCents, p.compareAtCents);
  const firstSku = p.variants[0]?.sku ?? "";
  const details = ([[t("material"), p.material], [t("measurements"), p.measurements], [p.variants.some((x) => x.swatch) ? t("metalColor") : t("color"), p.color]] as const)
    .filter((d): d is readonly [string, string] => !!d[1]);
  const ask = whatsappLink(settings.whatsappE164, t("whatsappMessage", { name: p.name, sku: firstSku }));
  const site = configuredSiteUrl() ?? "";

  // Datos estructurados (schema.org/Product) para Google.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.shortDescription,
    sku: firstSku,
    brand: { "@type": "Brand", name: "Maxlo" },
    material: p.material,
    offers: p.variants.map((v) => ({
      "@type": "Offer",
      sku: v.sku,
      price: (v.priceCents / 100).toFixed(2),
      priceCurrency: "USD",
      availability: v.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${site}/${p.categorySlug}/${p.slug}`,
    })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <TrackProductView productId={p.id} />
      {p.variants[0] && <AdsViewItem item={{ item_id: p.variants[0].id, item_name: p.name, price: p.variants[0].priceCents / 100 }} />}
      <VariantProvider variants={p.variants}>
      <div className="mx-auto max-w-6xl md:grid md:grid-cols-2 md:gap-12 md:px-8 md:pt-8">
        {/* Galería: carrusel con miniaturas, flechas, deslizar y vista ampliada */}
        <div className="relative">
          <ProductGallery images={p.images} labels={{ photos: t("photos"), prev: t("prevPhoto"), next: t("nextPhoto"), zoom: t("zoomPhoto"), close: t("closeZoom"), photoN: t.raw("photoN") as string, zoomHint: t("zoomHint") }} />
          <div className="absolute left-4 top-4 z-[2] flex gap-1">
            {p.isNew && <span className="rounded-full bg-surface px-2 py-1 text-[12px] font-semibold uppercase tracking-[.1em]">{t("new")}</span>}
            {p.tags?.includes("artesanal") && <span className="rounded-full bg-pink px-2 py-1 text-[12px] font-semibold text-ink">{t("handmade")}</span>}
            {pct && <span className="rounded-[8px] btn-primary px-2 py-1 text-[12px] font-semibold uppercase tracking-[.1em]">{t("save", { percent: pct })}</span>}
          </div>
        </div>

        <div className="px-4 pb-12 pt-6 md:px-0 md:pt-0">
          <nav aria-label={t("breadcrumb")} className="-my-2 text-[13px] text-ink-2">
            <Link href="/" className="inline-block py-2 hover:underline">{t("home")}</Link> <span aria-hidden="true">/</span>{" "}
            <Link href={`/${p.categorySlug}`} className="inline-block py-2 hover:underline">{p.categoryName}</Link>
          </nav>
          <h1 className="rise rise-1 mt-2 font-display text-h1">{p.name}</h1>
          {(() => {
            // Garantía REAL de esta pieza en la primera vista (sale de su política; sin duración definida, no se muestra).
            const lg = locale === "en" ? "en" : "es";
            const parts = p.warrantyComponents.length > 0
              ? p.warrantyComponents.filter((c) => hasDuration(c.policy)).map((c) => `${c.label}: ${formatPolicy(c.policy, lg)}`)
              : p.warranty && hasDuration(p.warranty) ? [`${p.warranty.name}: ${formatPolicy(p.warranty, lg)}`] : [];
            return parts.length > 0 && (
              <p className="rise rise-1 mt-2 flex items-start gap-2 text-[14px] font-semibold leading-[1.4] text-ink">
                <ShieldCheck aria-hidden="true" size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-gold" /><span>{parts.join(" · ")}</span>
              </p>
            );
          })()}
          {p.shortDescription && <p className="rise rise-2 mt-3 text-[15px] leading-[1.55] text-ink-2">{p.shortDescription}</p>}

          <div className="rise rise-3 mt-6">
            <AddToCart
              product={{ slug: p.slug, categorySlug: p.categorySlug, name: p.name, image: p.image, hasWarranty: p.hasWarranty }}
              labels={{ variant: p.variants.some((x) => x.swatch) ? t("optionLabel") : t("variant"), soldOutShort: t("soldOut"), quantity: t("quantity"), decrease: t("decrease"), increase: t("increase"), addToCart: t("addToCart"), added: t("added"), soldOut: t("soldOut"), lowStock: t("lowStock"), notForSale: t("notForSale"), giftAdd: t("giftAdd"), giftLater: t("giftLater"), giftSoldOut: t("giftSoldOut") }}
              canSell={mode.canSell}
              giftBag={(await getStoreAddons()).find((a) => a.code === "gift_bag") ?? null}
            />
          </div>

          {!mode.canSell && settings.newsletterEnabled && (
            <div className="mt-4 rounded-[16px] border border-line bg-surface p-4 shadow-[0_4px_16px_rgba(17,17,17,.06)]">
              <p className="mb-3 text-[15px] font-semibold">{t("notifyTitle")}</p>
              <NewsletterForm labels={await newsletterLabels(true)} source="waitlist" />
            </div>
          )}

          {!ask && settings.social.instagram && (
            <a href={settings.social.instagram} target="_blank" rel="noopener noreferrer" className="press btn-secondary mt-3 flex h-11 items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold">
              <Instagram aria-hidden="true" size={18} strokeWidth={1.5} /> {t("askInstagram")}
            </a>
          )}
          {ask && (
            <a href={ask} target="_blank" rel="noopener noreferrer" className="press btn-secondary mt-3 flex h-11 items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold">
              <MessageCircle aria-hidden="true" size={18} strokeWidth={1.5} /> {t("askWhatsapp")}
            </a>
          )}

          {/* Garantía: tarjeta destacada solo cuando la pieza tiene garantía con nombre */}
          {p.warrantyComponents.length > 0 ? (
            <div className="rise rise-4 bloque-garantia mt-6 p-5">
              <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2"><ShieldCheck aria-hidden="true" size={16} strokeWidth={1.75} /> {t("components")}</p>
              <ul className="mt-3 grid gap-3">
                {p.warrantyComponents.map((c) => (
                  <li key={c.label}>
                    <p className="flex items-baseline justify-between gap-3">
                      <span className="text-[15px] font-semibold text-on-dark">{c.label}</span>
                      {hasDuration(c.policy) ? <span className="shrink-0 font-display text-[20px] leading-none text-ink">{formatPolicy(c.policy, locale === "en" ? "en" : "es")}</span> : null}
                    </p>
                    <p className="mt-1 text-[13px] leading-[1.45] text-on-dark-2">{hasDuration(c.policy) ? c.policy!.summary : <>{t("componentPending")}{" "}<Link href="/contacto" className="font-semibold text-on-dark underline decoration-gold underline-offset-4">{t("noWarrantyContact")}</Link></>}</p>
                  </li>
                ))}
              </ul>
              {warrantyPage && <Link href="/garantia" className="mt-3 inline-flex min-h-11 items-center text-[15px] font-semibold text-ink underline decoration-pink decoration-2 underline-offset-4">{t("warrantyLink")}</Link>}
            </div>
          ) : p.warranty ? (
            <div className="rise rise-4 bloque-garantia mt-6 p-5">
              <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2"><ShieldCheck aria-hidden="true" size={16} strokeWidth={1.75} /> {t("warranty")}</p>
              <p className="mt-3 flex items-baseline justify-between gap-3"><span className="font-display text-[22px] leading-[1.3]">{p.warranty.name}</span>{hasDuration(p.warranty) && <span className="shrink-0 font-display text-[22px] leading-none text-ink">{formatPolicy(p.warranty, locale === "en" ? "en" : "es")}</span>}</p>
              <p className="mt-1 text-[15px] leading-[1.5] text-on-dark-2">{p.warranty.summary}</p>
              {warrantyPage && <Link href="/garantia" className="mt-3 inline-flex min-h-11 items-center text-[15px] font-semibold text-ink underline decoration-pink decoration-2 underline-offset-4">{t("warrantyLink")}</Link>}
            </div>
          ) : null}

          <ul className="mt-6 grid gap-3 text-[15px] text-ink-2">
            {mode.certificatesReady && <li className="flex gap-3"><BadgeCheck aria-hidden="true" size={18} className="shrink-0 text-gold" strokeWidth={1.5} />{t("certificate")}</li>}
            {!p.warranty && p.warrantyComponents.length === 0 && (
              <li className="flex gap-3"><ShieldCheck aria-hidden="true" size={18} className="shrink-0 text-gold" strokeWidth={1.5} />
                <span>{t("noWarranty")}{" "}<Link href="/contacto" className="font-semibold text-ink underline decoration-gold underline-offset-4">{t("noWarrantyContact")}</Link></span>
              </li>
            )}
            {settings.packagingNote && <li className="flex gap-3"><Gift aria-hidden="true" size={18} className="shrink-0 text-gold" strokeWidth={1.5} />{locale === "en" ? settings.packagingNote.en ?? settings.packagingNote.es : settings.packagingNote.es}</li>}
            {p.shippingNotes && <li className="flex gap-3"><Truck aria-hidden="true" size={18} className="shrink-0 text-gold" strokeWidth={1.5} />{p.shippingNotes}</li>}
            {mode.canSell && <li className="flex gap-3"><Lock aria-hidden="true" size={18} className="shrink-0 text-gold" strokeWidth={1.5} />{t("payMethods")}</li>}
          </ul>

          {mode.canSell && delivery && <ShippingInfo delivery={delivery} returnsHref={legalHref("returns")} faqHref={legalHref("faq")} />}

          {/* Sin datos cargados no se muestra el título "Detalles" vacío. */}
          {details.length > 0 && (
          <section aria-labelledby="details-title" className="mt-8 border-t border-line pt-6">
            <h2 id="details-title" className="text-[13px] font-semibold uppercase tracking-[.14em] text-ink-2">{t("details")}</h2>
            <dl className="mt-3 divide-y divide-line">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-3 text-[15px]"><dt className="text-ink-2">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
              ))}
            </dl>
          </section>
          )}
        </div>
      </div>

      </VariantProvider>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="mx-auto max-w-6xl pb-16">
          <div className="px-4"><SectionHeading id="related-title" kicker={t("relatedKicker")} title={t("relatedTitle")} /></div>
          <ul className="rail">
            {related.map((r) => <li key={r.id} className="w-[168px] md:w-[240px]"><ProductCard product={r} /></li>)}
          </ul>
        </section>
      )}
    </>
  );
}
