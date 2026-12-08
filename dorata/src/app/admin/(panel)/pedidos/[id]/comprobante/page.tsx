import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { PrintButton } from "@/components/admin/PrintButton";
import { formatUSD } from "@/lib/money";
import { CHANNEL_LABEL, PAYMENT_LABEL, type Channel, type PaymentStatus } from "@/lib/orders";

export const metadata = { title: "Comprobante" };

const MODE: Record<string, string> = { pickup: "Recogida local", local: "Entrega local", ship: "Envío" };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-US", { day: "numeric", month: "long", year: "numeric", timeZone: "America/New_York" }) : "—");

/** Comprobante de venta para entregar o enviar a la clienta. No muestra la dirección de la tienda. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { sb } = await requireAdmin("staff");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data: o }, { data: items }, { data: adds }, { data: certs }, { data: refunds }] = await Promise.all([
    sb.from("orders").select("order_number,channel,payment_status,customer_name,subtotal_cents,discount_cents,discount_code,shipping_cents,tax_cents,total_cents,refunded_cents,payment_method_label,paid_at,placed_at,delivery_mode").eq("id", id).maybeSingle(),
    sb.from("order_items").select("id,product_name,variant_title,sku,quantity,unit_price_cents,line_total_cents,warranty_months,warranty_ends_on").eq("order_id", id).order("created_at"),
    sb.from("order_addons").select("id,name,quantity,line_total_cents").eq("order_id", id).order("created_at"),
    sb.from("authenticity_certificates").select("public_code").eq("order_id", id).order("sequence"),
    sb.from("refunds").select("amount_cents,created_at").eq("order_id", id).order("created_at"),
  ]);
  if (!o) notFound();
  const paid = !!o.paid_at;
  return (
    <div className="mx-auto max-w-[640px]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/admin/pedidos/${id}`} className="press inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Pedido #{o.order_number}</Link>
        <PrintButton />
      </div>
      <article className="rounded-[16px] border border-line bg-surface p-6 text-[14px] print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="font-display text-[26px] leading-none tracking-[.08em]">MAXLO</p>
            <p className="mt-1 text-[12px] text-ink-2">maxlojewelry.com</p>
          </div>
          <div className="text-right">
            <p className="text-[17px] font-semibold">{paid ? "Comprobante de pago" : "Comprobante de apartado"}</p>
            <p className="text-ink-2">Pedido #{o.order_number}</p>
            <p className="text-ink-2">{day(o.paid_at ?? o.placed_at)}</p>
          </div>
        </header>
        <dl className="grid grid-cols-2 gap-3 border-b border-line py-4">
          <div><dt className="text-[12px] text-ink-2">Clienta</dt><dd className="font-medium">{o.customer_name ?? "—"}</dd></div>
          <div><dt className="text-[12px] text-ink-2">Entrega</dt><dd>{MODE[o.delivery_mode] ?? "—"} · {CHANNEL_LABEL[o.channel as Channel]}</dd></div>
          <div><dt className="text-[12px] text-ink-2">Pago</dt><dd>{PAYMENT_LABEL[o.payment_status as PaymentStatus]}{o.payment_method_label ? ` · ${o.payment_method_label}` : ""}</dd></div>
          {(certs ?? []).length > 0 && <div><dt className="text-[12px] text-ink-2">Tarjeta de autenticidad</dt><dd className="tabular font-medium tracking-[.06em]">{(certs ?? []).map((c) => c.public_code).join(", ")}</dd></div>}
        </dl>
        <table className="w-full border-b border-line">
          <caption className="sr-only">Piezas</caption>
          <thead><tr className="text-left text-[12px] text-ink-2"><th className="py-2 font-medium">Pieza</th><th className="py-2 text-right font-medium">Importe</th></tr></thead>
          <tbody>
            {(items ?? []).map((l) => (
              <tr key={l.id} className="border-t border-line align-top">
                <td className="py-2 pr-3">{l.product_name}{l.variant_title ? ` · ${l.variant_title}` : ""}
                  <span className="block text-[12px] text-ink-2">{l.sku} · {l.quantity} × {formatUSD(l.unit_price_cents)}{l.warranty_months > 0 && l.warranty_ends_on ? ` · garantía hasta ${new Date(`${l.warranty_ends_on}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" })}` : ""}</span></td>
                <td className="tabular py-2 text-right">{formatUSD(l.line_total_cents)}</td>
              </tr>
            ))}
            {(adds ?? []).map((a) => (
              <tr key={a.id} className="border-t border-line"><td className="py-2">{a.name} × {a.quantity}</td><td className="tabular py-2 text-right">{formatUSD(a.line_total_cents)}</td></tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto grid max-w-[280px] gap-1 py-4">
          <div className="flex justify-between"><dt className="text-ink-2">Subtotal</dt><dd className="tabular">{formatUSD(o.subtotal_cents)}</dd></div>
          {o.discount_cents > 0 && <div className="flex justify-between"><dt className="text-ink-2">Descuento{o.discount_code ? ` (${o.discount_code})` : ""}</dt><dd className="tabular">−{formatUSD(o.discount_cents)}</dd></div>}
          {o.shipping_cents > 0 && <div className="flex justify-between"><dt className="text-ink-2">Envío</dt><dd className="tabular">{formatUSD(o.shipping_cents)}</dd></div>}
          {o.tax_cents > 0 && <div className="flex justify-between"><dt className="text-ink-2">Impuesto sobre las ventas</dt><dd className="tabular">{formatUSD(o.tax_cents)}</dd></div>}
          <div className="flex justify-between text-[17px] font-semibold"><dt>Total</dt><dd className="tabular">{formatUSD(o.total_cents)}</dd></div>
          {(refunds ?? []).map((r, i) => (
            <div key={i} className="flex justify-between text-danger"><dt>Reembolso {day(r.created_at)}</dt><dd className="tabular">−{formatUSD(r.amount_cents)}</dd></div>
          ))}
        </dl>
        <p className="border-t border-line pt-4 text-[12px] text-ink-2">Gracias por tu compra. Las condiciones de garantía y devoluciones están en maxlojewelry.com.</p>
      </article>
    </div>
  );
}
