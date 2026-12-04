import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InstagramIcon as Instagram, TikTokIcon as Music2 } from "@/components/brand/SocialIcons";
import { Logo } from "@/components/brand/Logo";
import { ProductImage } from "@/components/tienda/ProductImage";
import { BigCountdown } from "@/components/tienda/BigCountdown";
import { NewsletterForm } from "@/components/tienda/NewsletterForm";
import { newsletterLabels } from "@/components/tienda/labels";
import { definedByDuration, formatWarranty } from "@/lib/warranty";
import { getAnnouncement, getStoreModeInfo, getStoreSettings, getWarrantyPolicies } from "@/server/catalog";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Muy pronto", description: "Maxlo · Oro laminado 18K. Muy pronto." };

export default async function ComingSoonPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, settings, announcement, mode, warranties] = await Promise.all([getTranslations("comingSoon"), getStoreSettings(), getAnnouncement(locale), getStoreModeInfo(), getWarrantyPolicies()]);
  const defined = definedByDuration(warranties);
  // Contador solo si la dueña anunció una fecha (en el banner o como fecha anunciada). La tienda no abre sola.
  const target = announcement?.countdown_target_at ?? mode.liveAt;

  const launchDate = target
    ? new Intl.DateTimeFormat("es-US", { day: "numeric", month: "long", year: "numeric", timeZone: mode.timezone }).format(new Date(target))
    : null;

  return (
    <div className="flex flex-1 flex-col">
      {/* Estuche negro con el logo (estilo B2) */}
      <section className="bg-surface px-4 pt-4">
        <div className="estuche mx-auto flex max-w-lg flex-col items-center rounded-[6px] px-4 pb-6 pt-6">
          <Logo logoUrl={settings.logoUrl} tone="dark" size="md" className="rise" />
          <ProductImage image={{ url: null, illustration: "chain", alt: "Cadena en oro laminado 18K" }} surface="estuche" priority className="rise rise-1 mt-4 h-[120px] w-full rounded-[4px] md:h-[260px]" />
        </div>
      </section>
      <div className="flex-1 bg-surface px-4 pb-12 pt-8">
        <div className="mx-auto flex max-w-lg flex-col items-center text-center">
          <p className="rise rise-2 text-[12px] font-semibold uppercase tracking-[.2em] text-gold-deep">{t("eyebrow")}</p>
          <h1 className="rise rise-2 mt-2 font-display text-[32px] leading-[1.1]">{t("title")}</h1>
          <p className="rise rise-3 mt-3 text-[15px] leading-[1.55] text-ink-2">{t("body")}</p>
          {/* Lista de espera: solo con el interruptor "novedades por correo" encendido en Configuración (hoy apagada por decisión de la dueña). */}
          {settings.newsletterEnabled && (
            <div className="rise rise-3 mt-6 w-full">
              <p className="mb-3 text-[15px]">{t("benefit")}</p>
              <NewsletterForm labels={await newsletterLabels(true)} source="waitlist" />
            </div>
          )}
          {target && (
            <div className="rise rise-4 mt-8 w-full">
              <BigCountdown tone="light" target={target} serverNow={Date.now()} labels={{ days: t("days"), hours: t("hours"), minutes: t("minutes"), seconds: t("seconds"), arrived: t("arrived") }} />
              {launchDate && <p className="mt-3 text-[13px] text-ink-2">{t("launch", { date: launchDate })}</p>}
            </div>
          )}
          {!target && defined.length > 1 && (
            <div className="rise rise-4 mt-8 grid w-full grid-cols-2 gap-2">
              {([[defined[0]!, t("shortScope")], [defined.at(-1)!, t("longScope")]] as const).map(([w, scope]) => (
                <div key={w.code} className="rounded-[4px] border border-line bg-surface p-4">
                  <p className="font-display text-[28px] leading-none text-gold-deep">{formatWarranty(w.months)}</p>
                  <p className="mt-2 text-[13px] leading-[1.4] text-ink-2">de garantía de color {scope}</p>
                </div>
              ))}
            </div>
          )}
          {(settings.social.instagram || settings.social.tiktok) && (
            <div className="mt-8 flex items-center gap-3">
              {settings.socialHandle && <span className="text-[14px] text-ink-2">Síguenos <strong className="font-semibold text-ink">{settings.socialHandle}</strong></span>}
              {settings.social.instagram && <a href={settings.social.instagram} target="_blank" rel="noopener noreferrer" aria-label={`Instagram ${settings.socialHandle ?? ""}`} className="press grid size-11 place-items-center rounded-full border border-gold-deep/60 text-gold-deep"><Instagram aria-hidden="true" size={20} strokeWidth={1.5} /></a>}
              {settings.social.tiktok && <a href={settings.social.tiktok} target="_blank" rel="noopener noreferrer" aria-label={`TikTok ${settings.socialHandle ?? ""}`} className="press grid size-11 place-items-center rounded-full border border-gold-deep/60 text-gold-deep"><Music2 aria-hidden="true" size={20} strokeWidth={1.5} /></a>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
