import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PackageSearch, ShieldCheck, Truck } from "lucide-react";
import { OrderLookup } from "@/components/tienda/OrderLookup";
import { whatsappLink } from "@/lib/whatsapp";
import { getStoreSettings } from "@/server/catalog";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages");
  return { title: t("myOrderTitle"), description: t("myOrderDesc"), robots: { index: false } };
}

export default async function MyOrderPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ n?: string }> }) {
  const { locale } = await params;
  const { n } = await searchParams;
  const defaultNumber = n && /^[0-9]{1,10}$/.test(n) ? n : undefined;
  setRequestLocale(locale);
  const [settings, t] = await Promise.all([getStoreSettings(), getTranslations("pages")]);
  const contactHref = whatsappLink(settings.whatsappE164, t("myOrderWa")) ?? (settings.contactEmail ? `mailto:${settings.contactEmail}` : null);
  const perks = [
    { icon: Truck, text: t("perkShip") },
    { icon: ShieldCheck, text: t("perkWarranty") },
    { icon: PackageSearch, text: t("perkClaim") },
  ];
  return (
    <div className="bg-surface px-4 pb-16 pt-8">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <p className="rise text-[12px] font-semibold uppercase tracking-[.2em] text-ink-2">{t("myOrderEyebrow")}</p>
        <h1 className="rise rise-1 mt-2 font-display text-h1">{t("myOrderTitle")}</h1>
        <p className="rise rise-1 mt-3 text-[15px] leading-[1.55] text-ink-2">{t("myOrderIntro")}</p>
        <ul className="rise rise-2 mt-6 grid w-full grid-cols-3 gap-2">
          {perks.map(({ icon: Icon, text }) => (
            <li key={text} className="flex flex-col items-center gap-2 rounded-[16px] bg-cream px-2 py-3 text-[12px] leading-[1.3] text-ink-2">
              <span className="grid size-10 place-items-center rounded-full bg-surface text-gold"><Icon aria-hidden="true" size={18} strokeWidth={1.5} /></span>
              {text}
            </li>
          ))}
        </ul>
        <div className="mt-6 w-full"><OrderLookup contactHref={contactHref} defaultNumber={defaultNumber} /></div>
      </div>
    </div>
  );
}
