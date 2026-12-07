import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InstagramIcon } from "@/components/brand/SocialIcons";
import { ContactForm, type ContactLabels } from "@/components/tienda/ContactForm";
import { LegalView } from "@/components/catalogo/LegalView";
import { getLegalPage, getStoreSettings } from "@/server/catalog";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations("pages");
  return { title: t("contactTitle"), description: t("contactDesc"), alternates: localeAlternates(locale, "/contacto") };
}

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, settings, legal] = await Promise.all([getTranslations("contact"), getStoreSettings(), getLegalPage("contacto")]);
  const keys = ["name", "email", "topic", "order", "orderHelp", "message", "submit", "submitting", "success", "invalid", "tooMany", "unavailable", "offline", "privacy"] as const;
  const labels = { ...Object.fromEntries(keys.map((k) => [k, t(k)])), topics: t.raw("topics") as Record<string, string> } as ContactLabels;
  return (
    <div className="bg-surface px-4 pb-16 pt-8">
      <div className="mx-auto max-w-md">
        <h1 className="rise font-display text-h1">{t("title")}</h1>
        <p className="rise rise-1 mt-3 text-[15px] leading-[1.55] text-ink-2">{t("intro")}</p>
        <div className="rise rise-2 mt-6 rounded-[20px] border border-line bg-surface p-5 shadow-[0_4px_16px_rgba(17,17,17,.06)]">
          <ContactForm labels={labels} />
        </div>
        {settings.social.instagram && (
          <a href={settings.social.instagram} target="_blank" rel="noopener noreferrer"
            className="press btn-secondary rise rise-3 mt-6 flex h-11 items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold text-ink">
            <InstagramIcon size={18} /> {t("instagram")}
          </a>
        )}
      </div>
      {/* Datos legales de contacto (MAFER STUDIO LLC) cuando la dueña publique esa página */}
      {legal && !legal.inReview && <LegalView page={legal} />}
    </div>
  );
}
