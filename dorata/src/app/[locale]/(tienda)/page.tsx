import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, BadgeCheck, Check, Gift, Lock, MessageCircle, ShieldCheck, Truck } from "lucide-react";
import { InstagramIcon as Instagram, TikTokIcon as Music2 } from "@/components/brand/SocialIcons";
import { Link } from "@/i18n/navigation";
import { ProductImage } from "@/components/tienda/ProductImage";
import { ProductCard } from "@/components/tienda/ProductCard";
import { SectionHeading } from "@/components/tienda/SectionHeading";
import { NewsletterForm } from "@/components/tienda/NewsletterForm";
import { newsletterLabels } from "@/components/tienda/labels";
import { getCategories, getHome, getStoreModeInfo, getStoreSettings, getWarrantyPolicies, hasLegalPage } from "@/server/catalog";
import { formatUSD } from "@/lib/money";
import { definedByDuration, formatWarranty as years } from "@/lib/warranty";
import { Reveal } from "@/components/tienda/Reveal";
import { HeartRule } from "@/components/brand/HeartRule";
import { CountInView } from "@/components/tienda/CountInView";

export const revalidate = 60;


export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, home, categories, warranties, settings, mode] = await Promise.all([
    getTranslations("home"), getHome(), getCategories(), getWarrantyPolicies(), getStoreSettings(), getStoreModeInfo(),
  ]);
  // Solo se promete lo que ya funciona (pago, envíos, certificados).
  const trust = [t("trustColor"), mode.certificatesReady && t("trustCertificate"), mode.shippingReady && t("trustShipping")].filter(Boolean) as string[];
  const hero = home.featured[0];
  const stories = categories.filter((c) => !c.autoRule);
  const sorted = definedByDuration(warranties);
  const shortW = sorted[0];
  const longW = sorted.at(-1);

  // La garantía tiene su propia sección: aquí solo lo que suma (sin repetirla).
  // Sin piezas publicadas, el formulario final es la lista de espera (lo que promete el botón del hero).
  const waitlist = home.featured.length === 0 || !mode.canSell;
  const benefits = [
            ...(mode.certificatesReady ? [{ Icon: BadgeCheck, title: t("benefitCertTitle"), body: t("benefitCertBody") }] : []),
            ...(settings.whatsappE164 ? [{ Icon: MessageCircle, title: t("benefitWhatsTitle"), body: t("benefitWhatsBody") }] : []),
            ...(mode.shippingReady ? [{ Icon: Truck, title: t("benefitShipTitle"), body: t("benefitShipBody") }] : []),
            ...(settings.packagingNote ? [{ Icon: Gift, title: t("benefitPackTitle"), body: settings.packagingNote }] : []),
            ...(mode.canSell ? [{ Icon: Lock, title: t("benefitPayTitle"), body: t("benefitPayBody") }] : []),
          ].filter((b) => b.body);

  return (
    <>
      <Reveal />
      {/* ───────── 1 · HERO (identidad rosa B+C: joya en arco rosa, título Bodoni con píldora, ondas de las tarjetas) ───────── */}
      <section aria-labelledby="hero-title" className="ondas bg-surface px-4 pb-10 pt-6 md:px-8 md:py-16">
        <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-[1.05fr_.95fr] md:items-center md:gap-16">
          <div className="rise arco bg-pink p-2 pb-0 md:order-last">
            {hero ? (
              <Link href={`/${hero.categorySlug}/${hero.slug}`} className="block" aria-label={hero.name}>
                <ProductImage image={hero.image} priority className="arco h-[260px] md:h-[460px]" />
              </Link>
            ) : (
              <ProductImage image={{ url: null, illustration: "chain", alt: "Cadena en oro laminado 18K" }} surface="estuche" priority className="arco h-[240px] md:h-[440px]" />
            )}
          </div>
          <div>
            <p className="rise rise-1 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.2em] text-ink">
              <span aria-hidden="true" className="h-px w-6 bg-gold" />{t("heroEyebrow")}
            </p>
            <h1 id="hero-title" className="rise rise-2 mt-3 font-display text-[32px] leading-[1.3] [text-wrap:balance] md:text-[52px]">
              {t("heroTitleA")} <em className="marca">{t("heroTitleB")} {t("heroTitleC")}</em>
            </h1>
            <HeartRule className="rise rise-3 mt-4 max-w-md" />
            <p className="rise rise-3 mt-4 max-w-md text-[15px] leading-[1.55] text-ink-2">{shortW && longW ? t("heroSubWarranty", { short: years(shortW.months), long: years(longW.months) }) : t("heroSub")}</p>
            <div className="rise rise-4 mt-6 flex flex-col gap-2 sm:flex-row">
              {/* Sin venta abierta (catálogo) la única acción real es el aviso de apertura: ese es el botón principal. */}
              {settings.newsletterEnabled && waitlist ? (
                <>
                  <a href="#novedades" className="press btn-gold flex h-[52px] items-center justify-center gap-2 rounded-full px-8 text-[15px] font-semibold">
                    {t("heroCtaSoon")} <ArrowRight aria-hidden="true" size={18} />
                  </a>
                  {home.featured.length > 0 && (
                    <Link href="/tienda" className="press flex h-[52px] items-center justify-center rounded-full border-[1.5px] border-pink px-8 text-[15px] font-semibold text-ink hover:bg-pink-soft">
                      {t("heroCtaBrowse")}
                    </Link>
                  )}
                </>
              ) : (
                <Link href="/tienda" className="press btn-gold flex h-[52px] items-center justify-center gap-2 rounded-full px-8 text-[15px] font-semibold">
                  {t("heroCta")} <ArrowRight aria-hidden="true" size={18} />
                </Link>
              )}
            </div>
            {trust.length >= 2 && <p className="mt-4 text-[12px] font-medium uppercase tracking-[.12em] text-ink-2">{trust.join(" · ")}</p>}
          </div>
        </div>
      </section>

      {/* ───────── 2 · CATEGORÍAS circulares (de la opción A) ───────── */}
      <section aria-labelledby="cats-title" className="pt-2">
        <h2 id="cats-title" className="sr-only">{t("categoriesTitle")}</h2>
        <ul className={`rail mx-auto max-w-6xl gap-4 pb-2 pt-2 md:justify-center ${stories.length <= 4 ? "justify-center" : ""}`}>
          {stories.map((c) => (
            <li key={c.slug} className="w-[76px]">
              <Link href={`/${c.slug}`} className="group flex flex-col items-center gap-2 text-center">
                <span className="grid size-[76px] place-items-center rounded-full p-[3px] ring-[1.5px] ring-pink transition-[box-shadow] duration-200 [box-shadow:0_0_0_4px_var(--ivory),0_0_0_5px_var(--line)] group-hover:[box-shadow:0_0_0_4px_var(--ivory),0_0_0_5px_var(--pink)]">
                  <ProductImage image={c.image} className="size-full rounded-full" />
                </span>
                <span className="line-clamp-2 text-[12px] leading-[1.3] text-ink-2 group-hover:text-ink">{c.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* ───────── 3 · DESTACADOS (claro) ───────── */}
      {home.featured.length > 0 && (
      <section data-reveal aria-labelledby="featured-title" className="mx-auto max-w-6xl px-4 pt-12">
        <SectionHeading id="featured-title" kicker={t("featuredKicker")} title={t("featuredTitle")} href="/tienda" linkLabel={t("seeAll")} />
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-x-6">
          {home.featured.map((p, i) => <div key={p.id} data-reveal-item><ProductCard product={p} priority={i < 2} /></div>)}
        </div>
      </section>
      )}

      {/* ───────── 4 · GARANTÍA 1 / 4 años (como la tarjeta de garantía: único marco dorado de la página) ───────── */}
      {shortW && longW && (
        <section aria-labelledby="warranty-title" className="mt-8 px-4 pb-8">
          <div data-reveal className="ondas ondas-sm mx-auto max-w-3xl rounded-[20px] border-[1.5px] border-gold bg-surface px-6 py-8 text-center md:px-12">
            <p className="flex items-center justify-center gap-2 text-[12px] font-semibold uppercase tracking-[.16em] text-ink">
              <ShieldCheck aria-hidden="true" size={16} strokeWidth={1.75} className="text-gold" /> {t("warrantyKicker")}
            </p>
            <h2 id="warranty-title" className="mt-3 font-display text-[28px] leading-[1.3]"><span className="marca">{t("warrantyTitle")}</span></h2>
            <div className="mt-6 grid grid-cols-2 gap-2">
              {([[shortW, t("warrantyShortScope")], [longW, t("warrantyLongScope")]] as const).map(([w, scope]) => (
                <div key={w.code} className="rounded-[20px] bg-pink-soft p-4">
                  <p className="text-[28px] font-semibold leading-none text-ink">
                    {w.months != null && w.months % 12 === 0
                      ? <CountInView value={w.months / 12} suffix={w.months === 12 ? " año" : " años"} />
                      : years(w.months)}
                  </p>
                  <p className="mt-2 text-[13px] leading-[1.4] text-ink-2">{scope}</p>
                </div>
              ))}
            </div>
            <ul className="mt-6 grid text-left text-[14px] text-ink">
              {[t("warrantyCovers"), ...(mode.certificatesReady ? [t("warrantyCertificate")] : [])].map((line) => (
                <li key={line} className="flex items-center gap-3 border-b border-pink py-3 last:border-b-0">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-pink-soft text-gold"><Check aria-hidden="true" size={13} strokeWidth={2.5} /></span>
                  {line}
                </li>
              ))}
            </ul>
            {(await hasLegalPage("garantia")) && (
              <Link href="/garantia" className="press mt-4 inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-ink underline decoration-pink decoration-2 underline-offset-4">
                {t("warrantyLink")} <ArrowRight aria-hidden="true" size={16} />
              </Link>
            )}
          </div>
        </section>
      )}

      {/* ───────── 5 · NUEVOS INGRESOS (claro, carrusel) ───────── */}
      {home.newArrivals.length > 0 && (
        <section data-reveal aria-labelledby="new-title" className="mx-auto max-w-6xl pt-16">
          <div className="px-4"><SectionHeading id="new-title" kicker={t("newKicker")} title={t("newTitle")} href="/nuevos" linkLabel={t("seeAll")} /></div>
          <ul className="rail pb-2">
            {home.newArrivals.map((p) => <li key={p.id} data-reveal-item className="w-[calc((100vw-44px)/2.2)] max-w-[240px] md:w-[240px]"><ProductCard product={p} /></li>)}
          </ul>
        </section>
      )}

      {/* ───────── 6 · SETS (tarjeta champán): solo si hay un set publicado; lleva a ese set ───────── */}
      {home.setProduct && (
      <section data-reveal aria-labelledby="sets-title" className="mx-auto max-w-6xl px-4 pt-16">
        <Link href={`/${home.setProduct.categorySlug}/${home.setProduct.slug}`} className="group block overflow-hidden rounded-[20px] bg-pink-soft md:grid md:grid-cols-2 md:items-center">
          <ProductImage image={home.setProduct.image} surface="velvet" className="h-[200px] md:h-[360px]" />
          <div className="p-6 pt-4 text-center text-on-dark md:p-12 md:text-left">
            <h2 id="sets-title" className="font-display text-[32px] leading-[1.1]">{t("setsTitle")}</h2>
            <p className="mx-auto mt-2 max-w-xs text-[14px] text-on-dark-2 md:mx-0">{t("setsSub")}</p>
            <p className="mt-4 flex items-center justify-center gap-2 md:justify-start text-[14px] font-semibold text-ink">
              <span className="tabular">{formatUSD(home.setProduct.priceCents)} ·</span>
              {t("setsCta")} <ArrowRight aria-hidden="true" size={16} className="transition-transform duration-200 group-hover:translate-x-1" />
            </p>
          </div>
        </Link>
      </section>
      )}

      {/* ───────── 7 · QUÉ ES EL ORO LAMINADO 18K (crema) ───────── */}
      <section data-reveal aria-labelledby="explain-title" className={`${home.setProduct || home.newArrivals.length > 0 ? "mt-16" : ""} border-t border-line bg-surface px-6 py-12 text-center`}>
        <div className="mx-auto max-w-xl">
          <p className="text-[12px] font-semibold uppercase tracking-[.2em] text-ink-2">{t("explainKicker")}</p>
          <h2 id="explain-title" className="mt-3 font-display text-[28px] leading-[1.1]">{t("explainTitle")}</h2>
          <div aria-hidden="true" className="mx-auto my-8 grid w-56 gap-1">
            <div className="grid h-8 place-items-center rounded-full bg-gold text-[12px] font-semibold uppercase tracking-[.12em] text-ink">{t("explainLayerGold")}</div>
            <div className="grid h-11 place-items-center rounded-full border border-line bg-pink-soft text-[12px] font-semibold uppercase tracking-[.12em] text-ink-2">{t("explainLayerBase")}</div>
          </div>
          <p className="text-[15px] leading-[1.6] text-ink-2">{t("explainBody")}</p>
        </div>
      </section>

      {/* ───────── 8 · BENEFICIOS (claro) ───────── */}
      {benefits.length >= 2 && (
      <section data-reveal aria-labelledby="benefits-title" className="mx-auto max-w-6xl px-4 pt-16">
        <SectionHeading id="benefits-title" title={t("benefitsTitle")} />
        <ul className="grid gap-2 md:grid-cols-2">
          {benefits.map(({ Icon, title, body }) => (
            <li key={title} className="flex items-center gap-4 rounded-[20px] border border-line bg-surface p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-pink-soft text-gold"><Icon aria-hidden="true" size={20} strokeWidth={1.5} /></span>
              <div><p className="text-[15px] font-semibold">{title}</p><p className="text-[14px] text-ink-2">{body}</p></div>
            </li>
          ))}
        </ul>
      </section>
      )}

      {/* Testimonios: solo con reseñas reales publicadas (settings.testimonialsEnabled) — hoy no hay. */}

      {/* ───────── 9 · REDES (claro, con filete dorado) ───────── */}
      {(settings.social.instagram || settings.social.tiktok) && !settings.newsletterEnabled && (
        <section aria-labelledby="social-title" className={`${benefits.length >= 2 ? "mt-16 border-t" : ""} border-b border-line bg-surface px-4 py-10`}>
          <div className="mx-auto max-w-xl text-center">
            <h2 id="social-title" className="font-display text-[28px] leading-[1.1]">{t("socialTitle")}</h2>
            <p className="mt-2 text-[14px] text-ink-2">{t("socialBody")}{settings.socialHandle ? <> <strong className="font-semibold text-ink">{settings.socialHandle}</strong></> : null}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {settings.social.instagram && (
                <a href={settings.social.instagram} target="_blank" rel="noopener noreferrer" className="press flex h-12 items-center justify-center gap-2 rounded-full border border-ink px-6 text-[14px] font-semibold text-ink hover:bg-ink hover:text-on-ink">
                  <Instagram aria-hidden="true" size={18} strokeWidth={1.5} /> Instagram
                </a>
              )}
              {settings.social.tiktok && (
                <a href={settings.social.tiktok} target="_blank" rel="noopener noreferrer" className="press flex h-12 items-center justify-center gap-2 rounded-full border border-ink px-6 text-[14px] font-semibold text-ink hover:bg-ink hover:text-on-ink">
                  <Music2 aria-hidden="true" size={18} strokeWidth={1.5} /> TikTok
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ───────── 10 · NOVEDADES (crema) ───────── */}
      {settings.newsletterEnabled && (
        <section id="novedades" aria-labelledby="news-title" className="scroll-mt-20 bg-cream px-4 py-12">
          <div className="mx-auto max-w-md text-center">
            <h2 id="news-title" className="font-display text-[28px] leading-[1.1]">{t(waitlist ? "waitlistTitle" : "newsletterTitle")}</h2>
            <p className="mb-6 mt-2 text-[15px] text-ink-2">{t(waitlist ? "waitlistBody" : "newsletterBody")}</p>
            <NewsletterForm labels={await newsletterLabels(waitlist)} source={waitlist ? "waitlist" : "footer"} />
            {/* Canal humano: redes oficiales (Instagram/TikTok) para dudas, dentro del mismo bloque. */}
            {(settings.social.instagram || settings.social.tiktok) && (
              <div className="mt-8 border-t border-pink pt-6">
                <p className="text-[15px] font-semibold text-ink">{t("questionsTitle")}</p>
                <p className="mt-1 text-[14px] text-ink-2">{t("socialBody")}{settings.socialHandle ? <> <strong className="font-semibold text-ink">{settings.socialHandle}</strong></> : null}</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {settings.social.instagram && (
                    <a href={settings.social.instagram} target="_blank" rel="noopener noreferrer" className="press flex h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-surface px-6 text-[14px] font-semibold text-ink hover:bg-ink hover:text-on-ink">
                      <Instagram aria-hidden="true" size={18} strokeWidth={1.5} /> {t("askInstagram")}
                    </a>
                  )}
                  {settings.social.tiktok && (
                    <a href={settings.social.tiktok} target="_blank" rel="noopener noreferrer" className="press flex h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-surface px-6 text-[14px] font-semibold text-ink hover:bg-ink hover:text-on-ink">
                      <Music2 aria-hidden="true" size={18} strokeWidth={1.5} /> TikTok
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
