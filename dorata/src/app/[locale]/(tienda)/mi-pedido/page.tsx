import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { PackageSearch, ShieldCheck, Truck } from "lucide-react";
import { OrderLookup } from "@/components/tienda/OrderLookup";
import { whatsappLink } from "@/lib/whatsapp";
import { getStoreSettings } from "@/server/catalog";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mi pedido", description: "Consulta el estado de tu pedido, el envío y la garantía de tus piezas.", robots: { index: false } };

export default async function MyOrderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const settings = await getStoreSettings();
  const contactHref = whatsappLink(settings.whatsappE164, "Hola, tengo una pregunta sobre mi pedido") ?? (settings.contactEmail ? `mailto:${settings.contactEmail}` : null);
  const perks = [
    { icon: Truck, text: "Estado y rastreo del envío" },
    { icon: ShieldCheck, text: "Garantía de cada pieza" },
    { icon: PackageSearch, text: "Certificado de autenticidad" },
  ];
  return (
    <div className="bg-surface px-4 pb-16 pt-8">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <p className="rise text-[12px] font-semibold uppercase tracking-[.2em] text-gold-deep">Atención a clientas</p>
        <h1 className="rise rise-1 mt-2 font-display text-[32px] leading-[1.1]">Mi pedido</h1>
        <p className="rise rise-1 mt-3 text-[15px] leading-[1.55] text-ink-2">Escribe el número de tu pedido y el correo con el que compraste.</p>
        <ul className="rise rise-2 mt-6 grid w-full grid-cols-3 gap-2">
          {perks.map(({ icon: Icon, text }) => (
            <li key={text} className="flex flex-col items-center gap-2 rounded-[4px] bg-cream px-2 py-3 text-[12px] leading-[1.3] text-ink-2">
              <span className="grid size-10 place-items-center rounded-full bg-surface text-gold-deep"><Icon aria-hidden="true" size={18} strokeWidth={1.5} /></span>
              {text}
            </li>
          ))}
        </ul>
        <div className="mt-6 w-full"><OrderLookup contactHref={contactHref} /></div>
      </div>
    </div>
  );
}
