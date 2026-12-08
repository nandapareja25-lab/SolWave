import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Award, CheckCircle2, XCircle, Clock, ExternalLink, Gift, Receipt, RotateCcw, ShieldCheck, ChevronDown } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader, areaCls, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { CHANNEL_LABEL, PAYMENT_LABEL, STATUS_LABEL, orderActions, type Channel, type OrderStatus, type PaymentStatus } from "@/lib/orders";
import { RETURN_CAUSE_LABEL, RETURN_KIND_LABEL, RETURN_STATUS_LABEL, fmtDay, returnNextSteps, type ReturnCause, type ReturnKind, type ReturnStatus } from "@/lib/after-sale";
import { InspectionFields } from "@/components/admin/orders/InspectionFields";
import { LabelPanel, type LabelDraft, type LabelShipment } from "@/components/admin/orders/LabelPanel";
import { easypostConfigured, easypostTestMode } from "@/server/easypost";
import { addNote, cancelOrder, createReturn, inspectReturn, issueCertificates, markPaid, packOrder, refundOrder, remindPickup, setStatus, shipOrder, updateReturn } from "../actions";

export const metadata = { title: "Pedido" };

type Order = {
  id: string; order_number: number; channel: Channel; status: OrderStatus; payment_status: PaymentStatus; customer_name: string | null;
  email: string | null; phone_e164: string | null; shipping_address: Record<string, string | null> | null; subtotal_cents: number;
  discount_cents: number; shipping_cents: number; tax_cents: number; total_cents: number; refunded_cents: number; discount_code: string | null;
  shipping_method_name: string | null; payment_provider: "stripe" | "manual"; payment_method_label: string | null; customer_note: string | null;
  needs_attention: boolean; attention_reason: string | null; placed_at: string; packaged_at: string | null; warranty_reserve_cents: number;
  restocked_at: string | null; delivered_at: string | null;
  delivery_mode: "ship" | "pickup" | "local"; quoted_zip: string | null; quoted_label_cents: number | null; zip_mismatch: boolean;
};
type Ret = { id: string; request_number: number; order_item_id: string | null; kind: ReturnKind; cause: ReturnCause; reason: string; status: ReturnStatus;
  within_window: boolean | null; excluded_item: boolean; customer_pays_return: boolean; decision_notes: string | null; refund_due_on: string | null; created_at: string;
  source: "admin" | "web"; ship_by: string | null; return_tracking: string | null; inspect_by: string | null; inspection_result: "accepted" | "rejected" | null;
  inspection_notes: string | null; return_shipping_cents: number | null; set_complete: boolean | null };
type Item = { id: string; product_name: string; variant_title: string | null; sku: string; quantity: number; unit_price_cents: number;
  discount_cents: number; line_total_cents: number; warranty_months: number; warranty_ends_on: string | null };
type Event = { id: number; type: string; message: string | null; created_at: string; to_status: OrderStatus | null };

const when = (s: string) => new Date(s).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const addr = (a: Record<string, string | null>) => [a.name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(", "), a.country].filter(Boolean);

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nuevo?: string; certificado?: string }> }) {
  const { sb, role } = await requireAdmin("staff");
  const { id } = await params;
  const { nuevo, certificado } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data: o }, { data: items }, { data: events }, { data: ships }, { data: types }, { data: certs }, { data: rets }, { data: refunds }, { data: adds }, { data: draft }] = await Promise.all([
    sb.from("orders").select("id,order_number,channel,status,payment_status,customer_name,email,phone_e164,shipping_address,subtotal_cents,discount_cents,shipping_cents,tax_cents,total_cents,refunded_cents,discount_code,shipping_method_name,payment_provider,payment_method_label,customer_note,needs_attention,attention_reason,placed_at,packaged_at,warranty_reserve_cents,restocked_at,delivered_at,delivery_mode,quoted_zip,quoted_label_cents,zip_mismatch").eq("id", id).maybeSingle(),
    sb.from("order_items").select("id,product_name,variant_title,sku,quantity,unit_price_cents,discount_cents,line_total_cents,warranty_months,warranty_ends_on").eq("order_id", id).order("created_at"),
    sb.from("order_events").select("id,type,message,created_at,to_status").eq("order_id", id).order("created_at", { ascending: false }),
    sb.from("shipments").select("id,provider,carrier,tracking_number,tracking_url,label_url,label_cost_cents,label_refund_cents,tracking_status,refund_status,shipped_at,created_at").eq("order_id", id).order("created_at"),
    sb.from("packaging_types").select("id,name").order("name"),
    sb.from("authenticity_certificates").select("id,sequence,public_code,issued_on,certificate_items(position)").eq("order_id", id).order("sequence"),
    sb.from("return_requests").select("id,request_number,order_item_id,kind,cause,reason,status,within_window,excluded_item,customer_pays_return,decision_notes,refund_due_on,created_at,source,ship_by,return_tracking,inspect_by,inspection_result,inspection_notes,return_shipping_cents,set_complete").eq("order_id", id).order("created_at", { ascending: false }),
    sb.from("refunds").select("id,amount_cents,created_at").eq("order_id", id).order("created_at", { ascending: false }),
    sb.from("order_addons").select("id,sku,name,quantity,unit_price_cents,line_total_cents").eq("order_id", id).order("created_at"),
    sb.from("label_drafts").select("rate_cents,to_zip,parcel,created_at").eq("order_id", id).maybeSingle(),
  ]);
  const { data: priv } = await sb.from("private_settings").select("return_address").eq("id", 1).maybeSingle();
  const hasReturnAddress = !!priv?.return_address;
  if (!o) notFound();
  const order = o as Order;
  const { data: finRaw } = role !== "staff" ? await sb.rpc("admin_order_financials", { p_order: id }) : { data: null };
  const fin = finRaw as Financials | null;
  const can = orderActions(order);
  /** Con EasyPost conectado, la etiqueta USPS es el camino principal; marcar el envío a mano queda plegado. */
  const labelFlow = easypostConfigured() && order.delivery_mode === "ship" && order.channel !== "in_person";
  const admin = role !== "staff";
  /** La tarjeta solo muestra el envío manual plegado: ya no es "el siguiente paso". */
  const onlyManualShip = labelFlow && can.ship && !(can.markPaid && admin) && !(can.pack && admin && (types ?? []).length > 0) && !(can.prepare && !can.pack) && !can.deliver;
  const lines = (items ?? []) as Item[];
  const addons = (adds ?? []) as { id: string; sku: string; name: string; quantity: number; unit_price_cents: number; line_total_cents: number }[];
  const hidden = <input type="hidden" name="order_id" value={order.id} />;
  const paid = order.payment_status === "paid" || order.payment_status === "partially_refunded";
  const returns = (rets ?? []) as Ret[];
  /** Devolución aceptada en inspección que aún espera su reembolso: no se puede cerrar sin pagar. */
  const owesRefund = (r: Ret) => r.kind === "return" && r.inspection_result === "accepted" && !["refunded", "closed", "rejected"].includes(r.status);
  const anyOwed = returns.some(owesRefund) && (refunds ?? []).length === 0;
  const itemName = (iid: string | null) => { const l = lines.find((x) => x.id === iid); return l ? `${l.product_name}${l.variant_title ? ` · ${l.variant_title}` : ""}` : "Todo el pedido"; };

  return (
    <>
      <Link href="/admin/pedidos" className="press mb-3 inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Pedidos</Link>
      <PageHeader eyebrow={`${CHANNEL_LABEL[order.channel]} · ${when(order.placed_at)}`} title={`Pedido #${order.order_number}`}
        description={<span className="font-semibold text-ink">{STATUS_LABEL[order.status]}{order.status === "paid" && order.payment_status === "paid" ? "" : ` · ${PAYMENT_LABEL[order.payment_status]}`}</span>}
        actions={<Link href={`/admin/pedidos/${order.id}/comprobante`} className="press inline-flex h-11 items-center gap-2 rounded-[8px] border border-line bg-surface px-4 text-[14px]"><Receipt aria-hidden="true" size={16} /> Comprobante</Link>} />

      {nuevo && <p role="status" className="mb-4 flex items-center gap-2 rounded-[4px] bg-success/10 px-4 py-3 text-[14px] text-success"><CheckCircle2 aria-hidden="true" size={18} /> Venta registrada. El inventario ya se descontó.</p>}
      {certificado === "pendiente" && <p role="alert" className="mb-4 flex items-center gap-2 rounded-[4px] border border-danger/40 bg-danger/5 px-4 py-3 text-[14px] text-danger"><AlertTriangle aria-hidden="true" size={18} /> La tarjeta de autenticidad no se pudo emitir. Regístrala abajo en «Certificados físicos».</p>}
      {order.needs_attention && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-[4px] border border-danger/40 bg-danger/5 px-4 py-3 text-[14px] text-danger">
          <AlertTriangle aria-hidden="true" size={18} className="mt-0.5 shrink-0" /> Revisar: {order.attention_reason ?? "hay algo que no cuadra"}.
        </p>
      )}

      {returns.filter((r) => (r.status === "received" && !r.inspection_result) || r.status === "requested").map((r) => (
        <a key={r.id} href="#devoluciones" className="press mb-4 flex items-start gap-2 rounded-[16px] border border-pink bg-pink-soft px-4 py-3 text-[14px] text-ink">
          <RotateCcw aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-gold-deep" />
          <span><b>{RETURN_KIND_LABEL[r.kind]} #{r.request_number}: {r.status === "requested" ? "espera tu respuesta" : `inspecciona la pieza${r.inspect_by ? ` antes del ${fmtDay(r.inspect_by)}` : ""}`}.</b> <span className="underline underline-offset-4">Ir a la solicitud</span></span>
        </a>
      ))}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="grid gap-6">
          <Card title="Piezas">
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <li key={l.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium">{l.product_name}{l.variant_title ? ` · ${l.variant_title}` : ""}</p>
                    <p className="text-[13px] text-ink-2">{l.sku} · {l.quantity} × {formatUSD(l.unit_price_cents)}{l.discount_cents > 0 ? ` · −${formatUSD(l.discount_cents)}` : ""}</p>
                    {l.warranty_months > 0 && <p className="mt-1 flex items-center gap-1 text-[12px] text-ink-2"><ShieldCheck aria-hidden="true" size={14} className="text-gold-deep" /> Garantía hasta {new Date(`${l.warranty_ends_on}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}</p>}
                  </div>
                  <span className="tabular shrink-0 text-[15px] font-semibold">{formatUSD(l.line_total_cents)}</span>
                </li>
              ))}
              {addons.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[15px] font-medium"><Gift aria-hidden="true" size={15} className="text-ink-2" />{a.name}</p>
                    <p className="text-[13px] text-ink-2">{a.sku} · {a.quantity} × {formatUSD(a.unit_price_cents)} · empácala con la joya</p>
                  </div>
                  <span className="tabular shrink-0 text-[15px] font-semibold">{formatUSD(a.line_total_cents)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-2 grid gap-1 border-t border-line pt-3 text-[14px]">
              <div className="flex justify-between"><dt className="text-ink-2">Subtotal</dt><dd className="tabular">{formatUSD(order.subtotal_cents)}</dd></div>
              {addons.length > 0 && <div className="flex justify-between"><dt className="text-ink-2">Bolsas de regalo</dt><dd className="tabular">{formatUSD(addons.reduce((t, a) => t + a.line_total_cents, 0))}</dd></div>}
              {order.discount_cents > 0 && <div className="flex justify-between"><dt className="text-ink-2">Descuento{order.discount_code ? ` (${order.discount_code})` : ""}</dt><dd className="tabular">−{formatUSD(order.discount_cents)}</dd></div>}
              {(order.shipping_cents > 0 || order.delivery_mode !== "pickup") && <div className="flex justify-between gap-3"><dt className="min-w-0 text-ink-2">Envío{order.shipping_method_name ? ` · ${order.shipping_method_name}` : ""}</dt><dd className="tabular">{order.shipping_cents === 0 ? "Gratis" : formatUSD(order.shipping_cents)}</dd></div>}
              {order.tax_cents > 0 && <div className="flex justify-between"><dt className="text-ink-2">Impuesto sobre las ventas (pagado por la clienta)</dt><dd className="tabular">{formatUSD(order.tax_cents)}</dd></div>}
              <div className="flex justify-between text-[17px] font-semibold"><dt>Total</dt><dd className="tabular">{formatUSD(order.total_cents)}</dd></div>
              {order.refunded_cents > 0 && <div className="flex justify-between text-danger"><dt>Reembolsado</dt><dd className="tabular">−{formatUSD(order.refunded_cents)}</dd></div>}
              {admin && order.warranty_reserve_cents > 0 && <p className={helpCls}>Reserva de garantía apartada: {formatUSD(order.warranty_reserve_cents)}</p>}
            </dl>
          </Card>

          {fin && fin.paid_at && <FinancialCard f={fin} />}

          <Card title="Clienta y entrega">
            <div className="grid gap-4 text-[14px] sm:grid-cols-2">
              <div>
                <p className="font-semibold">{order.customer_name ?? "Sin nombre"}</p>
                {order.email && <a href={`mailto:${order.email}`} className="block break-all text-ink-2 underline underline-offset-4">{order.email}</a>}
                {order.phone_e164 && <a href={`tel:${order.phone_e164}`} className="block text-ink-2 underline underline-offset-4">{order.phone_e164}</a>}
                <p className="mt-2 text-ink-2">Pago: {order.payment_method_label ?? (order.payment_provider === "stripe" ? "Stripe" : "manual")}</p>
              </div>
              <div>
                {order.delivery_mode === "pickup" && <p className="mb-1 font-semibold">Recogida en Dover{order.delivered_at ? " · entregada" : " · coordina el día por WhatsApp"}</p>}
                {order.delivery_mode === "local" && <p className="mb-1 font-semibold">Entrega local gratis · llévalo tú y coordina por WhatsApp</p>}
                {order.shipping_address ? addr(order.shipping_address).map((l, i) => <p key={i}>{l}</p>) : <p className="text-ink-2">{order.delivery_mode === "pickup" ? "Sin dirección (no hace falta)" : order.channel === "in_person" ? "Entrega en persona" : "Sin dirección registrada"}</p>}
                {order.delivery_mode === "pickup" && paid && !order.delivered_at && order.email && (
                  <div className="mt-3">
                    <ActionForm action={remindPickup} submitLabel="Enviar recordatorio de recogida">
                      {hidden}
                      <p className={helpCls}>Guardamos el pedido 14 días desde el pago. Pasado ese plazo se cancela y se reembolsa.</p>
                    </ActionForm>
                  </div>
                )}
                {(ships ?? []).filter((s) => s.provider !== "easypost").map((s, i) => (
                  <p key={i} className="mt-2 text-ink-2">
                    {[s.carrier, s.tracking_number].filter(Boolean).join(" · ") || "Enviado"}
                    {s.tracking_url && <a href={s.tracking_url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 underline underline-offset-4">seguimiento <ExternalLink aria-hidden="true" size={12} /></a>}
                    {admin && s.label_cost_cents != null && ` · guía ${formatUSD(s.label_cost_cents)}`}
                  </p>
                ))}
              </div>
            </div>
            {order.customer_note && <p className="mt-3 rounded-[4px] bg-cream px-3 py-2 text-[14px]">Nota: {order.customer_note}</p>}
          </Card>

          <Card title="Historial">
            <ol className="grid gap-3">
              {((events ?? []) as Event[]).map((e) => (
                <li key={e.id} className="grid grid-cols-[132px_1fr] gap-3 text-[14px]">
                  <span className="whitespace-nowrap text-[13px] text-ink-2">{when(e.created_at)}</span>
                  <span>{e.message ? eventText(e.message) : e.to_status ? STATUS_LABEL[e.to_status] : e.type}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 border-t border-line pt-4">
              <ActionForm action={addNote} submitLabel="Guardar nota">
                {hidden}
                <label className={labelCls}>Nota interna (solo la ve el equipo)
                  <textarea name="note" rows={2} maxLength={1000} required className="w-full rounded-[4px] border border-line bg-ivory p-3 text-[15px]" />
                </label>
              </ActionForm>
            </div>
          </Card>
        </div>

        <div className="grid gap-6">
          {admin && order.delivery_mode === "ship" && order.channel !== "in_person" && (can.ship || (ships ?? []).some((s) => s.provider === "easypost")) && (
            <LabelPanel orderId={order.id} chargedCents={order.shipping_cents} quotedCents={order.quoted_label_cents} quotedZip={order.quoted_zip}
              zipMismatch={order.zip_mismatch} canBuy={can.ship} connected={easypostConfigured()} testMode={easypostTestMode()}
              draft={(draft as LabelDraft | null) ?? null} shipments={(ships ?? []) as LabelShipment[]} />
          )}
          {(can.markPaid || can.prepare || can.pack || can.ship || can.deliver) && (
            <Card title={onlyManualShip ? "Otras opciones de envío" : "Siguiente paso"} step={onlyManualShip ? undefined : 1}>
              <div className="grid gap-5">
                {can.markPaid && admin && (
                  <ActionForm action={markPaid} submitLabel="Registrar pago" primary>
                    {hidden}
                    <label className={labelCls}>Cómo pagó<input name="method_label" maxLength={40} placeholder="Zelle, efectivo, Cash App…" className={inputCls} /></label>
                    <label className={labelCls}>Comisión que te cobraron (opcional)<input name="fee" inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /></label>
                  </ActionForm>
                )}
                {can.pack && admin && (types ?? []).length > 0 && (
                  <ActionForm action={packOrder} submitLabel="Empacar pedido">
                    {hidden}
                    <label className={labelCls}>Empaque
                      <select name="packaging_type_id" defaultValue="" className={inputCls}>
                        <option value="">El de cada joya (recomendado)</option>
                        {(types ?? []).map((t) => <option key={t.id} value={t.id}>Si alguna joya no tiene: {t.name}</option>)}
                      </select>
                      <span className={helpCls}>Descuenta de Materiales el empaque de cada joya según su cantidad. La bolsa de regalo ya se descontó al venderse. Se hace una sola vez.</span>
                    </label>
                  </ActionForm>
                )}
                {can.prepare && !can.pack && <ActionForm action={setStatus} submitLabel="Marcar como preparando">{hidden}<input type="hidden" name="to" value="preparing" /></ActionForm>}
                {can.ship && (labelFlow ? (
                  <details className="group rounded-[8px] border border-line px-3 py-2">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[14px] font-medium text-ink-2 [&::-webkit-details-marker]:hidden">¿Enviaste por otra vía? Regístralo aquí<ChevronDown aria-hidden="true" size={16} className="shrink-0 text-ink-3 transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary>
                    <div className="pb-2 pt-3">
                  <ActionForm action={shipOrder} submitLabel="Marcar como enviado" primary={!labelFlow}>
                    {hidden}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                      <label className={labelCls}>Transportadora<input name="carrier" maxLength={40} placeholder="USPS, UPS…" className={inputCls} /></label>
                      <label className={labelCls}>Número de guía<input name="tracking_number" maxLength={80} className={inputCls} /></label>
                    </div>
                    <label className={labelCls}>Enlace de seguimiento (opcional)<input name="tracking_url" type="url" maxLength={200} placeholder="https://…" className={inputCls} /></label>
                    {admin && <label className={labelCls}>Lo que pagaste por la guía<input name="label_cost" inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /><span className={helpCls}>Entra en Finanzas como costo de envío.</span></label>}
                  </ActionForm>
                    </div>
                  </details>
                ) : (
                  <ActionForm action={shipOrder} submitLabel="Marcar como enviado" primary={!labelFlow}>
                    {hidden}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                      <label className={labelCls}>Transportadora<input name="carrier" maxLength={40} placeholder="USPS, UPS…" className={inputCls} /></label>
                      <label className={labelCls}>Número de guía<input name="tracking_number" maxLength={80} className={inputCls} /></label>
                    </div>
                    <label className={labelCls}>Enlace de seguimiento (opcional)<input name="tracking_url" type="url" maxLength={200} placeholder="https://…" className={inputCls} /></label>
                    {admin && <label className={labelCls}>Lo que pagaste por la guía<input name="label_cost" inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /><span className={helpCls}>Entra en Finanzas como costo de envío.</span></label>}
                  </ActionForm>
                ))}
                {can.deliver && <ActionForm action={setStatus} submitLabel="Marcar como entregado" primary={!can.ship && !returns.some((r) => ["requested", "approved", "received"].includes(r.status))}>{hidden}<input type="hidden" name="to" value="delivered" /></ActionForm>}
              </div>
            </Card>
          )}

          {admin && (can.cancel || can.refund) && (
            <Card id={can.cancel ? undefined : "reembolsar"} defaultOpen={!can.cancel && anyOwed} title={can.cancel ? "Cancelar" : "Reembolsar"} collapsible summary={can.cancel ? "Si la clienta no pagó" : `Hasta ${formatUSD(can.refundableCents)}`}>
              {can.cancel ? (
                <ActionForm action={cancelOrder} submitLabel="Cancelar pedido">
                  {hidden}
                  <label className={labelCls}>Motivo<input name="reason" maxLength={300} required className={inputCls} /></label>
                  <p className={helpCls}>Las piezas vuelven al inventario. El pedido queda en el historial.</p>
                </ActionForm>
              ) : (
                <ActionForm action={refundOrder} submitLabel="Reembolsar">
                  {hidden}
                  <label className={labelCls}>Monto a devolver (US$)
                    <input name="amount" inputMode="decimal" required defaultValue={(can.refundableCents / 100).toFixed(2)} className={`${inputCls} tabular`} />
                    <span className={helpCls}>{order.payment_provider === "stripe" ? "Se devuelve a la tarjeta de la clienta por Stripe (tarda 5–10 días en verse). La comisión de Stripe no se recupera." : "Registra lo que ya le devolviste por tu cuenta (Zelle, efectivo…)."}</span>
                  </label>
                  <label className={labelCls}>Motivo<input name="reason" maxLength={300} required className={inputCls} /></label>
                  {!order.restocked_at && (
                    <label className="flex items-start gap-3 text-[14px]">
                      <input type="checkbox" name="restock" className="mt-1 size-5 accent-[var(--ink)]" />
                      <span>Las piezas volvieron y están en buen estado: <b>devolverlas al inventario</b>.</span>
                    </label>
                  )}
                </ActionForm>
              )}
            </Card>
          )}

          {paid && (
            <Card title="Certificados físicos" collapsible defaultOpen={(certs ?? []).length === 0}
              summary={(certs ?? []).length ? `${(certs ?? []).length} ${(certs ?? []).length === 1 ? "tarjeta registrada" : "tarjetas registradas"}` : "Aún sin registrar"}>
              {(certs ?? []).length === 0 ? (
                <ActionForm action={issueCertificates} submitLabel="Registrar certificados entregados">
                  {hidden}
                  <p className="text-[14px]">Registra las tarjetas que van en la caja (hasta 3 joyas por tarjeta). Cada una recibe un código para escribirlo en la tarjeta física. Se hace una sola vez.</p>
                </ActionForm>
              ) : (
                <ul className="grid gap-2">
                  {(certs ?? []).map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 rounded-[4px] border border-line px-3 py-2">
                      <span className="flex items-center gap-2 text-[14px] font-semibold tracking-[.06em] tabular"><Award aria-hidden="true" size={16} className="text-gold-deep" />{c.public_code}</span>
                      <span className="text-[12px] text-ink-2">{c.certificate_items.length} {c.certificate_items.length === 1 ? "joya" : "joyas"} · {fmtDay(c.issued_on)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {paid && (
            <Card id="devoluciones" title="Cambios y devoluciones" collapsible defaultOpen={returns.some((r) => returnNextSteps(r).length > 0)}
              summary={returns.length ? `${returns.length} ${returns.length === 1 ? "solicitud" : "solicitudes"}` : "14 días desde que la clienta recibe el pedido"}>
              <div className="grid gap-4">
                {returns.map((r) => {
                  const awaitingInspection = r.status === "received" && !r.inspection_result;
                  const next = returnNextSteps(r).filter((s) => ((s !== "refunded" && s !== "exchanged") || r.inspection_result === "accepted") && (s !== "refunded" || (refunds ?? []).length > 0));
                  const refundPending = owesRefund(r) && (refunds ?? []).length === 0;
                  return (
                    <div key={r.id} className="relative overflow-hidden rounded-[8px] border border-line bg-surface p-4">
                      {(next.length > 0 || awaitingInspection) && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-pink" />}
                      <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold"><RotateCcw aria-hidden="true" size={16} className="text-gold-deep" /> {RETURN_KIND_LABEL[r.kind]} #{r.request_number} · {RETURN_STATUS_LABEL[r.status]}
                        {r.source === "web" && <span className="rounded-full border border-line bg-panel px-2 py-0.5 text-[12px] font-semibold text-ink-2">Desde Mi pedido</span>}
                        {r.inspection_result && <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold ${r.inspection_result === "accepted" ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>{r.inspection_result === "accepted" ? <CheckCircle2 aria-hidden="true" size={13} /> : <XCircle aria-hidden="true" size={13} />}{r.inspection_result === "accepted" ? "Inspección aprobada" : "Inspección no aprobada"}</span>}</p>
                      <p className="mt-1 text-[13px] text-ink-2">{itemName(r.order_item_id)} · {RETURN_CAUSE_LABEL[r.cause]} · {fmtDay(r.created_at)}</p>
                      <p className="mt-1 text-[14px]">{r.reason}</p>
                      <ul className="mt-3 grid divide-y divide-line rounded-[8px] border border-line bg-panel px-3 text-[13px] [&>li]:py-1.5">
                        <li className={r.within_window === false ? "text-danger" : "text-ink-2"}>{r.within_window === null ? "Sin fecha de entrega registrada: revisa a mano los 14 días." : r.within_window ? "Dentro de los 14 días." : "Fuera de los 14 días."}</li>
                        {r.excluded_item && r.cause === "change_of_mind" && <li className="text-danger">Aretes/topitos: no aplica por cambio de opinión (solo por defecto o error).</li>}
                        <li className="text-ink-2">Envío de devolución: {r.customer_pays_return ? "lo paga la clienta" : "lo paga MAXLO"}.</li>
                        {r.set_complete !== null && <li className="text-ink-2">Set: {r.set_complete ? "la clienta confirma que lo devuelve completo" : "no confirmó que esté completo"}.</li>}
                        {r.status === "approved" && r.customer_pays_return && r.ship_by && <li className="text-ink-2">La clienta debe enviarla a más tardar el {fmtDay(r.ship_by)}.</li>}
                        {r.status === "approved" && r.customer_pays_return && <li className={r.return_tracking ? "" : "text-ink-2"}>Seguimiento: {r.return_tracking ? <b className="tabular">{r.return_tracking}</b> : "todavía no lo envía"}.</li>}
                        {r.status === "approved" && !r.customer_pays_return && <li className="text-ink-2">Defecto o error nuestro: organiza y paga tú el envío de vuelta.</li>}
                        {r.status === "approved" && r.customer_pays_return && !hasReturnAddress && <li className="text-danger">Falta la dirección de devoluciones en Configuración: el correo le dice a la clienta que se la enviarás tú.</li>}
                        {r.inspection_notes && <li>Inspección: {r.inspection_notes}</li>}
                        {r.return_shipping_cents ? <li className="text-ink-2">Costo del envío de vuelta: {formatUSD(r.return_shipping_cents)}.</li> : null}
                        {r.decision_notes && <li>Nota: {r.decision_notes}</li>}
                      </ul>
                      {((awaitingInspection && r.inspect_by) || (refundPending && r.refund_due_on)) && (
                        <p className="mt-3 flex items-center gap-2 rounded-[8px] bg-pink-soft px-3 py-2 text-[14px] font-semibold">
                          <Clock aria-hidden="true" size={16} className="shrink-0 text-gold-deep" />
                          {awaitingInspection ? `Inspeccionar a más tardar el ${fmtDay(r.inspect_by)}` : `Reembolsar a más tardar el ${fmtDay(r.refund_due_on)}`}
                        </p>
                      )}
                      {refundPending && (
                        <p className="mt-3 text-[14px]">El siguiente paso es el reembolso: <a href="#reembolsar" className="font-semibold underline underline-offset-4">ir a «Reembolsar»</a>. Después vuelve aquí para marcarla como reembolsada.</p>
                      )}
                      {awaitingInspection && (
                        <div className="mt-3 border-t border-line pt-3">
                          <ActionForm action={inspectReturn} submitLabel="Guardar inspección" primary>
                            {hidden}<input type="hidden" name="return_id" value={r.id} />
                            <InspectionFields maxloPays={!r.customer_pays_return} />
                          </ActionForm>
                        </div>
                      )}
                      {next.length > 0 && !awaitingInspection && !refundPending && (
                        <div className="mt-3 border-t border-line pt-3">
                          <ActionForm action={updateReturn} submitLabel="Actualizar">
                            {hidden}<input type="hidden" name="return_id" value={r.id} />
                            <label className={labelCls}>Siguiente paso
                              <select name="status" required defaultValue="" className={inputCls}><option value="" disabled>Elegir…</option>{next.map((s) => <option key={s} value={s}>{RETURN_STATUS_LABEL[s]}</option>)}</select>
                            </label>
                            {next.includes("refunded") && (refunds ?? []).length > 0 && (
                              <label className={labelCls}>Reembolso hecho (en «Reembolsar»)
                                <select name="refund_id" className={inputCls}><option value="">Elegir el reembolso…</option>{(refunds ?? []).map((f) => <option key={f.id} value={f.id}>{formatUSD(f.amount_cents)} · {fmtDay(f.created_at)}</option>)}</select>
                              </label>
                            )}
                            <label className={labelCls}>{next.includes("rejected") ? "Nota (obligatoria si se rechaza)" : "Nota (opcional)"}<input name="notes" maxLength={1000} className={inputCls} /></label>
                          </ActionForm>
                        </div>
                      )}
                    </div>
                  );
                })}
                <details className="group">
                  <summary className="press inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-[14px] font-semibold underline underline-offset-4 [&::-webkit-details-marker]:hidden">Registrar una solicitud</summary>
                  <div className="mt-3">
                    <ActionForm action={createReturn} submitLabel="Registrar solicitud">
                      {hidden}
                      {!order.delivered_at && <p className={helpCls}>El pedido no está marcado como entregado: los 14 días se cuentan desde la entrega.</p>}
                      <label className={labelCls}>Pieza
                        <select name="order_item_id" className={inputCls}><option value="">Todo el pedido</option>{lines.map((l) => <option key={l.id} value={l.id}>{l.product_name}{l.variant_title ? ` · ${l.variant_title}` : ""}</option>)}</select>
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <label className={labelCls}>Tipo<select name="kind" className={inputCls}><option value="exchange">Cambio</option><option value="return">Devolución</option></select></label>
                        <label className={labelCls}>Causa<select name="cause" className={inputCls}>{(Object.keys(RETURN_CAUSE_LABEL) as ReturnCause[]).map((c) => <option key={c} value={c}>{RETURN_CAUSE_LABEL[c]}</option>)}</select></label>
                      </div>
                      <label className={labelCls}>Qué pidió la clienta<textarea name="reason" rows={2} maxLength={1000} required className={areaCls} /></label>
                    </ActionForm>
                  </div>
                </details>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

type Financials = {
  paid_at: string | null; tax_payer: "customer" | "maxlo" | null; tax_state: string | null; tax_status: string | null;
  tax_collected_cents: number; tax_absorbed_cents: number; tax_due_cents: number | null; refunded_cents: number; refunded_tax_cents: number;
  net_revenue_cents: number; cogs_cents: number; packaging_cents: number; label_cents: number; payment_fee_cents: number;
  profit_cents: number; warranty_reserve_cents: number; profit_after_reserve_cents: number; margin_pct: number | null;
};
const TAX_STATUS: Record<string, string> = { pending: "por declarar", filed: "declarado", paid: "pagado al estado" };

/** Lo que dejó esta venta: ingreso sin impuestos, costos reales y ganancia (solo administradoras). */
function FinancialCard({ f }: { f: Financials }) {
  const row = (label: string, v: number, opts: { neg?: boolean; strong?: boolean; muted?: boolean } = {}) => (
    <div className={`flex justify-between ${opts.strong ? "text-[16px] font-semibold" : ""} ${opts.muted ? "text-[13px] text-ink-2" : ""}`}>
      <dt className={opts.strong ? "" : "text-ink-2"}>{label}</dt><dd className="tabular">{opts.neg && v > 0 ? "−" : ""}{formatUSD(Math.abs(v))}{!opts.neg && v < 0 ? " (pérdida)" : ""}</dd>
    </div>
  );
  return (
    <Card title="Desglose financiero" collapsible defaultOpen summary={`Ganancia ${formatUSD(f.profit_cents)}${f.margin_pct != null ? ` · ${f.margin_pct} %` : ""}`}>
      <dl className="grid gap-1 text-[14px]">
        {row("Ingreso neto (sin impuesto ni reembolsos)", f.net_revenue_cents, { strong: true })}
        {f.refunded_cents > 0 && row(`Reembolsado (incluye ${formatUSD(f.refunded_tax_cents)} de impuesto devuelto)`, f.refunded_cents, { muted: true })}
        {row("Costo de las joyas", f.cogs_cents, { neg: true })}
        {f.packaging_cents > 0 && row("Empaque", f.packaging_cents, { neg: true })}
        {f.label_cents > 0 && row("Etiqueta de envío", f.label_cents, { neg: true })}
        {row("Comisión real de pago", f.payment_fee_cents, { neg: true })}
        {f.tax_absorbed_cents > 0 && row("Impuesto que asume MAXLO", f.tax_absorbed_cents, { neg: true })}
        <div className="my-1 border-t border-line" />
        {row("Ganancia de la venta", f.profit_cents, { strong: true })}
        {f.warranty_reserve_cents > 0 && row("Reserva de garantía (se aparta, no es gasto)", f.warranty_reserve_cents, { muted: true })}
        {f.warranty_reserve_cents > 0 && row("Ganancia después de la reserva", f.profit_after_reserve_cents)}
      </dl>
      {f.tax_state && (
        <p className={`${helpCls} mt-3`}>Impuesto sobre las ventas ({f.tax_state}): {formatUSD(f.tax_due_cents ?? 0)} en total
          {f.tax_collected_cents > 0 ? ` · ${formatUSD(f.tax_collected_cents)} lo pagó la clienta` : ""}
          {f.tax_absorbed_cents > 0 ? ` · ${formatUSD(f.tax_absorbed_cents)} lo asume MAXLO` : ""}
          {f.tax_status ? ` · ${TAX_STATUS[f.tax_status] ?? f.tax_status}` : ""}. Lo cobrado a la clienta no es ingreso: se le debe al estado.</p>
      )}
    </Card>
  );
}

/** Mensajes guardados con valores internos → texto legible. */
function eventText(m: string): string {
  const manual = /^Venta manual por (\w+)$/.exec(m);
  if (manual) return `Venta manual · ${CHANNEL_LABEL[manual[1] as Channel] ?? manual[1]}`;
  const cards = /^(\d+) tarjeta\(s\) de autenticidad emitida\(s\)$/.exec(m);
  if (cards) return cards[1] === "1" ? "1 tarjeta de autenticidad emitida" : `${cards[1]} tarjetas de autenticidad emitidas`;
  return m;
}
