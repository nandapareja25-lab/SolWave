import Link from "next/link";
import { ArrowLeft, FileText, PackageCheck, Search } from "lucide-react";
import { BulkBuyForm } from "@/components/admin/orders/BulkBuyForm";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader, helpCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { TRACKING_LABEL } from "@/lib/shipping-labels";
import { easypostConfigured, easypostTestMode } from "@/server/easypost";
import { buyLabels, quoteLabels } from "../label-actions";

export const metadata = { title: "Etiquetas USPS" };

type Row = { id: string; order_number: number; customer_name: string | null; shipping_cents: number; quoted_zip: string | null;
  zip_mismatch: boolean; shipping_address: { postal_code?: string | null; city?: string | null; state?: string | null } | null;
  shipments: { provider: string; refund_status: string | null }[] };
type Draft = { order_id: string; rate_cents: number; to_zip: string | null; created_at: string };

/** Etiquetas en lote: cotizar todos los pedidos por enviar y comprar los elegidos con una sola confirmación. */
export default async function LabelsPage() {
  const { sb } = await requireAdmin("admin");
  const [{ data: orders }, { data: drafts }, { data: recent }] = await Promise.all([
    sb.from("orders").select("id,order_number,customer_name,shipping_cents,quoted_zip,zip_mismatch,shipping_address,shipments(provider,refund_status)")
      .in("status", ["paid", "preparing"]).eq("delivery_mode", "ship").neq("channel", "in_person").order("paid_at", { ascending: true }).limit(100),
    sb.from("label_drafts").select("order_id,rate_cents,to_zip,created_at"),
    sb.from("shipments").select("id,tracking_number,label_url,tracking_status,label_cost_cents,orders(id,order_number,customer_name)")
      .eq("provider", "easypost").is("refund_status", null).is("shipped_at", null).order("created_at", { ascending: false }).limit(50),
  ]);
  const pending = ((orders ?? []) as Row[]).filter((o) => !o.shipments.some((s) => s.provider === "easypost" && s.refund_status !== "refunded"));
  const draftBy = new Map(((drafts ?? []) as Draft[]).map((d) => [d.order_id, d]));
  const fresh = (d: Draft | undefined) => !!d && Date.now() - new Date(d.created_at).getTime() < 12 * 3600_000;
  const toQuote = pending.filter((o) => !fresh(draftBy.get(o.id)));
  const toBuy = pending.filter((o) => fresh(draftBy.get(o.id)));
  const connected = easypostConfigured();
  const where = (o: Row) => [o.shipping_address?.city, o.shipping_address?.state, o.shipping_address?.postal_code].filter(Boolean).join(", ");
  const toPrint = (recent ?? []) as unknown as { id: string; tracking_number: string; label_url: string | null; tracking_status: string | null; label_cost_cents: number | null; orders: { id: string; order_number: number; customer_name: string | null } }[];

  return (
    <>
      <Link href="/admin/pedidos" className="press mb-3 inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Pedidos</Link>
      <PageHeader title="Etiquetas USPS" description="Cotiza todos los pedidos por enviar, revisa la diferencia y compra las etiquetas con un clic. El seguimiento, el correo a la clienta y el registro en Contabilidad son automáticos." />
      {easypostTestMode() && <p className="mb-4 rounded-[4px] bg-gold/15 px-4 py-3 text-[14px] font-semibold">Modo prueba: las etiquetas no se cobran ni sirven para enviar.</p>}
      {!connected && <p role="note" className="mb-4 rounded-[4px] border border-gold/50 bg-gold/10 p-4 text-[14px]">EasyPost todavía no está conectado. Cuando agregues la clave en Cloudflare, aquí podrás cotizar y comprar.</p>}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card title={`1 · Por cotizar (${toQuote.length})`}>
          {toQuote.length === 0 ? <p className="text-[14px] text-ink-2">Todo al día. Cuando entre un pedido pagado con envío, aparecerá aquí para cotizarlo.</p> : (
            <ActionForm action={quoteLabels} submitLabel="Cotizar seleccionados" primary icon={<Search aria-hidden="true" size={16} />}>
              <ul className="grid divide-y divide-line">
                {toQuote.map((o) => (
                  <li key={o.id}>
                    <label className="flex min-h-11 items-center gap-3 py-2 text-[14px]">
                      <input type="checkbox" name="order_id" value={o.id} defaultChecked className="size-5 accent-[var(--ink)]" />
                      <span className="min-w-0 flex-1"><b>#{o.order_number}</b> · {o.customer_name ?? "Sin nombre"}<span className="block truncate text-ink-2">{where(o) || "Sin dirección"}</span></span>
                      <span className="tabular text-ink-2">{formatUSD(o.shipping_cents)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className={helpCls}>Cotizar no compra nada: pide la tarifa real con la dirección final.</p>
            </ActionForm>
          )}
        </Card>

        <Card title={`2 · Listos para comprar (${toBuy.length})`}>
          {toBuy.length === 0 ? <p className="text-[14px] text-ink-2">Cotiza primero los pedidos de la izquierda.</p> : (
            <BulkBuyForm action={buyLabels} testMode={easypostTestMode()} rows={toBuy.map((o) => { const d = draftBy.get(o.id)!; return {
              id: o.id, orderNumber: o.order_number, customer: o.customer_name ?? "Sin nombre", chargedCents: o.shipping_cents,
              rateCents: d.rate_cents, zipMismatch: o.zip_mismatch, quotedZip: o.quoted_zip, toZip: d.to_zip }; })} />
          )}
        </Card>
      </div>

      <div className="mt-6">
        <Card title="3 · Para imprimir y entregar a USPS">
          {toPrint.length === 0 ? <p className="text-[14px] text-ink-2">No hay etiquetas esperando el primer escaneo.</p> : (
            <ul className="grid divide-y divide-line text-[14px]">
              {toPrint.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0"><Link href={`/admin/pedidos/${s.orders.id}`} className="font-semibold underline underline-offset-4">#{s.orders.order_number}</Link> · {s.orders.customer_name ?? ""}
                    <span className="block text-ink-2">{s.tracking_number} · {TRACKING_LABEL[s.tracking_status ?? "unknown"]}</span></span>
                  {s.label_url && <a href={s.label_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4"><FileText aria-hidden="true" size={16} /> PDF</a>}
                </li>
              ))}
            </ul>
          )}
          <p className={`${helpCls} mt-3 flex items-start gap-1`}><PackageCheck aria-hidden="true" size={14} className="mt-0.5 shrink-0" /> Cuando USPS escanee el paquete, el pedido pasa solo a “Enviado” y la clienta recibe el correo con el seguimiento.</p>
        </Card>
      </div>
    </>
  );
}
