import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, Gift, Lock, MessageCircle, Package, ShieldCheck, Truck } from "lucide-react";
import { InstagramIcon as Instagram, TikTokIcon as Music2 } from "@/components/brand/SocialIcons";
import { Link } from "@/i18n/navigation";
import { ProductImage } from "@/components/tienda/ProductImage";
import { ProductCard } from "@/components/tienda/ProductCard";
import { HeroBanners } from "@/components/tienda/HeroBanners";
import { NewsletterForm } from "@/components/tienda/NewsletterForm";
import { newsletterLabels } from "@/components/tienda/labels";
import { getBanners, getCategories, getHome, getStoreAddons, getStoreModeInfo, getStoreSettings, getWarrantyPolicies, listProducts } from "@/server/catalog";
import { formatUSD } from "@/lib/money";
import { definedByDuration, formatWarranty } from "@/lib/warranty";
import type { ProductCard as Card } from "@/server/types";

export const revalidate = 60;

/** Encabezado de sección compacto: título a la izquierda, «Ver todo» a la derecha. */
function Heading({ id, title, href, link }: { id: string; title: string; href?: string; link?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4 md:mb-6">
      <h2 id={id} className="font-display text-[22px] leading-tight md:text-[28px]">{title}</h2>
      {href && link && <Link href={href} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-[14px] font-bold text-ink underline decoration-pink decoration-2 underline-offset-4">{link}<ArrowRight aria-hidden="true" size={15} /></Link>}
    </div>
  );
}

function Grid({ items }: { items: Card[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5 md:gap-y-8">
      {items.map((p, i) => <ProductCard key={p.id} product={p} priority={i < 2} />)}
    </div>
  );
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const lang = locale === "en" ? "en" : "es";
  const [t, home, categories, warranties, settings, mode, addons, banners, all] = await Promise.all([
    getTranslations("home"), getHome(), getCategories(), getWarrantyPolicies(), getStoreSettings(), getStoreModeInfo(), getStoreAddons(), getBanners(), listProducts(),
  ]);
  const giftBag = addons.find((a) => a.code === "gift_bag") ?? null;
  const tiles = categories.filter((c) => !c.autoRule).slice(0, 3);
  const sorted = definedByDuration(warranties);
  const shortW = sorted[0], longW = sorted.at(-1);
  const fresh = home.newArrivals.length ? home.newArrivals : home.latest;
  const featured = home.featured.filter((p) => !fresh.slice(0, 4).some((n) => n.id === p.id));
  const waitlist = all.length === 0 || !mode.canSell;
  const heroImage = all.find((p) => p.image.url)?.image ?? null;
  // Foto del bloque de regalos: la de la bolsa si la dueña la subió; si no, una pieza real distinta a la del hero.
  const giftImage = all.filter((p) => p.image.url && p.image.url !== heroImage?.url).at(-1)?.image ?? null;

  // Franja compacta de garantías y beneficios: solo lo que hoy es cierto.
  const benefits = [
    shortW && longW && { Icon: ShieldCheck, title: t("benefitWarrantyShort"), body: `${formatWarranty(shortW.months, lang)} · ${formatWarranty(longW.months, lang)}` },
    { Icon: Package, title: t("benefitBoxTitle"), body: t("benefitBoxBody") },
    settings.whatsappE164 && { Icon: MessageCircle, title: t("benefitWhatsTitle"), body: "WhatsApp" },
    mode.shippingReady && { Icon: Truck, title: t("benefitShipTitle"), body: t("trustShipping") },
    mode.canSell && { Icon: Lock, title: t("benefitPayTitle"), body: "Apple Pay · Google Pay" },
  ].filter(Boolean) as { Icon: typeof ShieldCheck; title: string; body: string }[];

  return (
    <>
      {/* 1 · Banners fotográficos administrables (celular y computadora). Sin banners: portada compacta con la primera foto real. */}
      {banners.length > 0 ? (
        <HeroBanners banners={banners} labels={{ prev: lang === "en" ? "Previous" : "Anterior", next: lang === "en" ? "Next" : "Siguiente", slide: "MAXLO" }} />
      ) : (
        <section aria-labelledby="hero-title" className="bg-pink-soft">
          <div className="mx-auto grid max-w-7xl items-center md:grid-cols-2">
            <div className="px-4 py-8 md:px-10 md:py-14">
              <h1 id="hero-title" className="font-display text-[34px] leading-[1.08] [text-wrap:balance] md:text-[52px]">{t("heroFallbackTitle")}</h1>
              <p className="mt-3 max-w-md text-[16px] leading-[1.5] text-ink-2">{t("heroFallbackSub")}</p>
              <Link href="/tienda" className="press mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-7 text-[15px] font-bold text-on-ink">
                {t("heroCta")} <ArrowRight aria-hidden="true" size={17} />
              </Link>
            </div>
            {heroImage && <ProductImage image={heroImage} priority className="aspect-[4/3] md:aspect-auto md:h-full md:min-h-[440px]" />}
          </div>
        </section>
      )}

      {/* 2 · Categorías grandes con foto */}
      {tiles.length > 0 && (
        <section aria-labelledby="cats-title" className="mx-auto max-w-7xl px-4 pt-8 md:px-6 md:pt-12">
          <Heading id="cats-title" title={t("shopByCategory")} />
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
            {tiles.map((c, i) => (
              <li key={c.slug} className={i === 0 ? "col-span-2 md:col-span-1" : ""}>
                <Link href={`/${c.slug}`} className="group relative block overflow-hidden rounded-[14px]">
                  <ProductImage image={c.image} className={`${i === 0 ? "aspect-[16/10]" : "aspect-square"} transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none md:aspect-[4/5]`} />
                  <span className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-full bg-surface/95 py-2 pl-4 pr-2 shadow-[0_4px_14px_-6px_rgba(17,17,17,.25)]">
                    <span className="truncate font-display text-[16px] md:text-[18px]">{c.name}</span>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-pink"><ArrowRight aria-hidden="true" size={15} /></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 3 · Novedades */}
      {fresh.length > 0 && (
        <section aria-labelledby="new-title" className="mx-auto max-w-7xl px-4 pt-10 md:px-6 md:pt-14">
          <Heading id="new-title" title={t("newTitle")} href="/tienda?orden=nuevos" link={t("seeAll")} />
          <Grid items={fresh.slice(0, 4)} />
        </section>
      )}

      {/* 4 · Destacados */}
      {featured.length > 0 && (
        <section aria-labelledby="featured-title" className="mx-auto max-w-7xl px-4 pt-10 md:px-6 md:pt-14">
          <Heading id="featured-title" title={t("featuredTitle")} href="/tienda" link={t("seeAll")} />
          <Grid items={featured.slice(0, 8)} />
        </section>
      )}

      {/* 5 · Más vendidos: solo con ventas reales */}
      {home.bestSellers.length > 0 && (
        <section aria-labelledby="best-title" className="mx-auto max-w-7xl px-4 pt-10 md:px-6 md:pt-14">
          <Heading id="best-title" title={t("bestTitle")} href="/tienda" link={t("seeAll")} />
          <Grid items={home.bestSellers.slice(0, 4)} />
        </section>
      )}

      {/* 6 · Regalos con la bolsa opcional */}
      <section aria-labelledby="gift-title" className="mx-auto max-w-7xl px-4 pt-10 md:px-6 md:pt-14">
        <div className={`grid overflow-hidden rounded-[18px] bg-pink-soft ${giftBag?.imageUrl || giftImage ? "md:grid-cols-[1fr_1.1fr]" : ""}`}>
          {giftBag?.imageUrl
            // eslint-disable-next-line @next/next/no-img-element -- foto subida desde el panel (ya optimizada)
            ? <img src={giftBag.imageUrl} alt={giftBag.name} width={640} height={640} loading="lazy" className="aspect-[4/3] w-full bg-surface object-cover md:aspect-auto md:h-full" />
            : giftImage && <ProductImage image={giftImage} className="hidden md:block md:h-full md:min-h-[300px]" />}
          <div className="p-6 md:self-center md:p-10">
            <h2 id="gift-title" className="font-display text-[24px] leading-tight md:text-[30px]">{t("giftTitle")}</h2>
            <ul className="mt-4 grid gap-2 text-[15px]">
              <li className="flex items-center gap-2.5"><Package aria-hidden="true" size={18} className="shrink-0 text-gold" />{t("giftBoxIncluded")}</li>
              {giftBag && <li className="flex items-center gap-2.5"><Gift aria-hidden="true" size={18} className="shrink-0 text-gold" />{t("giftBagLine", { price: formatUSD(giftBag.priceCents) })}</li>}
            </ul>
            <Link href="/tienda" className="press mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[15px] font-bold text-on-ink">
              {t("giftCta")} <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </div>
      </section>

      {/* 7 · Franja compacta de garantías y beneficios */}
      {benefits.length > 0 && (
        <section aria-label={t("benefitsTitle")} className="mx-auto mt-10 max-w-7xl px-4 md:mt-14 md:px-6">
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-[18px] border border-line bg-line md:grid-cols-4">
            {benefits.slice(0, 4).map(({ Icon, title, body }) => (
              <li key={title} className="flex items-center gap-3 bg-surface p-4">
                <Icon aria-hidden="true" size={22} strokeWidth={1.5} className="shrink-0 text-gold" />
                <div className="min-w-0"><p className="text-[14px] font-bold leading-tight">{title}</p><p className="mt-0.5 text-[12.5px] leading-tight text-ink-2">{body}</p></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 8 · Redes y correo, en una sola franja */}
      {(settings.social.instagram || settings.social.tiktok || settings.newsletterEnabled) && (
        <section aria-labelledby="social-title" className="mx-auto max-w-7xl px-4 py-10 md:px-6 md:py-14">
          <div className="grid gap-8 md:grid-cols-2 md:items-center">
            {(settings.social.instagram || settings.social.tiktok) && (
              <div>
                <h2 id="social-title" className="font-display text-[22px] md:text-[26px]">{t("socialKicker")} {settings.socialHandle && <span className="text-ink-2">{settings.socialHandle}</span>}</h2>
                <div className="mt-4 flex flex-wrap gap-2">
                  {settings.social.instagram && <a href={settings.social.instagram} target="_blank" rel="noopener noreferrer" className="press flex h-11 items-center gap-2 rounded-full border-[1.5px] border-ink px-5 text-[14px] font-bold hover:bg-pink-soft"><Instagram aria-hidden="true" size={18} strokeWidth={1.5} /> Instagram</a>}
                  {settings.social.tiktok && <a href={settings.social.tiktok} target="_blank" rel="noopener noreferrer" className="press flex h-11 items-center gap-2 rounded-full border-[1.5px] border-ink px-5 text-[14px] font-bold hover:bg-pink-soft"><Music2 aria-hidden="true" size={18} strokeWidth={1.5} /> TikTok</a>}
                </div>
              </div>
            )}
            {settings.newsletterEnabled && (
              <div id="novedades" className="scroll-mt-24">
                <h2 className="font-display text-[22px] md:text-[26px]">{t(waitlist ? "waitlistTitle" : "newsletterTitle")}</h2>
                <div className="mt-4"><NewsletterForm labels={await newsletterLabels(waitlist)} source={waitlist ? "waitlist" : "footer"} /></div>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
