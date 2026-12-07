import { BadgeCheck, MapPin, ShieldCheck, Store, Truck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { formatUSD } from "@/lib/money";
import { formatWarranty } from "@/lib/warranty";
import type { DeliveryConfig } from "@/server/shipping";

type Item = { Icon: typeof Truck; title: string; body: string; wide?: boolean };

/**
 * Franja de confianza bajo el banner. TODO sale de la configuración real (envíos y garantías del panel):
 * si un dato no está configurado, su tarjeta no aparece. Recogida y entrega local van separadas a propósito.
 */
export async function TrustStrip({ delivery, warranty, lang }: { delivery: DeliveryConfig | null; warranty: { short: number; long: number } | null; lang: "es" | "en" }) {
  const t = await getTranslations("home");
  const items = [
    delivery?.ship && delivery.freeOverCents != null && delivery.flatCents != null && delivery.etaMin != null && delivery.etaMax != null && {
      Icon: Truck, wide: true, title: t("trustFreeShipTitle", { amount: formatUSD(delivery.freeOverCents).replace(".00", "") }),
      body: t("trustFreeShipBody", { flat: formatUSD(delivery.flatCents), min: delivery.etaMin, max: delivery.etaMax }),
    },
    delivery?.pickup?.area && { Icon: Store, title: t("trustPickupTitle"), body: t("trustPickupBody", { area: delivery.pickup.area }) },
    delivery?.local?.area && delivery.local.radius != null && delivery.local.etaMin != null && delivery.local.etaMax != null && {
      Icon: MapPin, title: t("trustLocalTitle"), body: t("trustLocalBody", { radius: delivery.local.radius, area: delivery.local.area, min: delivery.local.etaMin, max: delivery.local.etaMax }),
    },
    warranty && { Icon: ShieldCheck, title: t("trustWarrantyTitle"), body: t("trustWarrantyBody", { short: formatWarranty(warranty.short, lang), long: formatWarranty(warranty.long, lang) }) },
    { Icon: BadgeCheck, title: t("trustCertTitle"), body: t("trustCertBody") },
  ].filter(Boolean) as Item[];
  const odd = items.length % 2 === 1;
  return (
    <section aria-label={t("trustTitle")} className="border-b border-line bg-surface">
      <ul className={`mx-auto grid max-w-7xl grid-cols-2 gap-x-3 gap-y-3 px-4 py-4 md:gap-x-6 md:px-6 md:py-5 ${items.length >= 5 ? "md:grid-cols-5" : "md:grid-cols-4"}`}>
        {items.map(({ Icon, title, body, wide }) => (
          <li key={title} className={`flex min-w-0 items-center gap-2.5 ${wide && odd ? "col-span-2 md:col-span-1" : ""}`}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-pink-soft"><Icon aria-hidden="true" size={18} strokeWidth={1.6} className="text-gold-deep" /></span>
            <div className="min-w-0">
              <p className="text-[13px] font-bold leading-tight md:text-[14px]">{title}</p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-2">{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
