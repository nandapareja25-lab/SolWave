import { MapPin, RotateCcw, Store, Truck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatUSD } from "@/lib/money";
import type { DeliveryConfig } from "@/server/shipping";

/**
 * Envíos y devoluciones en la ficha, con los valores REALES de la configuración de envíos (nunca escritos a mano).
 * Recogida en Dover y entrega local (radio en millas) van en líneas separadas: son dos servicios distintos.
 */
export async function ShippingInfo({ delivery, returnsHref, faqHref }: { delivery: DeliveryConfig; returnsHref: string | null; faqHref: string | null }) {
  const t = await getTranslations("product");
  const rows: { Icon: typeof Truck; title: string; body: string }[] = [];
  if (delivery.ship && delivery.flatCents != null) rows.push({
    Icon: Truck, title: t("shipStandard", { flat: formatUSD(delivery.flatCents) }),
    body: [delivery.freeOverCents != null && t("shipFree", { amount: formatUSD(delivery.freeOverCents).replace(".00", "") }), delivery.etaMin != null && delivery.etaMax != null && t("shipEta", { min: delivery.etaMin, max: delivery.etaMax })].filter(Boolean).join(" · "),
  });
  if (delivery.pickup?.area) rows.push({ Icon: Store, title: t("shipPickup"), body: delivery.pickup.area });
  if (delivery.local?.area && delivery.local.radius != null) rows.push({ Icon: MapPin, title: t("shipLocal"), body: t("shipLocalBody", { radius: delivery.local.radius, area: delivery.local.area }) });
  if (returnsHref) rows.push({ Icon: RotateCcw, title: t("returnsTitle"), body: t("returnsBody") });
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="ship-title" className="mt-6 rounded-[16px] border border-line bg-surface p-5">
      <h2 id="ship-title" className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">{t("shipTitle")}</h2>
      <ul className="mt-3 grid gap-3">
        {rows.map(({ Icon, title, body }) => (
          <li key={title} className="flex gap-3">
            <Icon aria-hidden="true" size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-gold-deep" />
            <div className="min-w-0"><p className="text-[14px] font-semibold leading-snug">{title}</p>{body && <p className="text-[13px] leading-snug text-ink-2">{body}</p>}</div>
          </li>
        ))}
      </ul>
      {(returnsHref || faqHref) && (
        <p className="mt-2 flex flex-wrap gap-x-5">
          {returnsHref && <Link href={returnsHref} className="inline-flex min-h-11 items-center text-[14px] font-semibold underline decoration-pink decoration-2 underline-offset-4">{t("returnsLink")}</Link>}
          {faqHref && <Link href={faqHref} className="inline-flex min-h-11 items-center text-[14px] font-semibold underline decoration-pink decoration-2 underline-offset-4">{t("faqLink")}</Link>}
        </p>
      )}
    </section>
  );
}
