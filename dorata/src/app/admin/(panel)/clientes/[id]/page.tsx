import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, ShieldCheck, ShoppingBag, Ticket } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader, areaCls, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { CHANNEL_LABEL, STATUS_LABEL, type Channel, type OrderStatus } from "@/lib/orders";
import { CLAIM_STATUS_LABEL, type ClaimStatus } from "@/lib/customer-service";
import { addCustomerNote, anonymizeCustomer, updateCustomer } from "../actions";

export const metadata = { title: "Clienta" };

const day = (s: string) => new Date(s).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/New_York" });
const when = (s: string) => new Date(s).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

type Customer = { id: string; email: string; full_name: string | null; phone_e164: string | null; instagram_handle: string | null; anonymized_at: string | null; created_at: string };
type Order = { id: string; order_number: number; placed_at: string; channel: Channel; status: OrderStatus; payment_status: string; total_cents: number; tax_cents: number; refunded_cents: number };

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ anonimizada?: string }> }) {
  const { sb, role } = await requireAdmin("staff");
  const { id } = await params;
  const { anonimizada } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const admin = role !== "staff";
  const [{ data: c }, { data: orders }, { data: notes }, { data: claims }, coupons] = await Promise.all([
    sb.from("customers").select("id,email,full_name,phone_e164,instagram_handle,anonymized_at,created_at").eq("id", id).maybeSingle(),
    sb.from("orders").select("id,order_number,placed_at,channel,status,payment_status,total_cents,tax_cents,refunded_cents").eq("customer_id", id).order("placed_at", { ascending: false }).limit(50),
    sb.from("customer_notes").select("id,body,created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
    sb.from("warranty_claims").select("id,claim_number,status,created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(20),
    admin ? sb.from("discounts").select("id,code,times_used,is_active,delivered_at,created_at").eq("customer_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  if (!c) notFound();
  const cust = c as Customer;
  const list = (orders ?? []) as Order[];
  const paid = list.filter((o) => o.payment_status === "paid" || o.payment_status === "partially_refunded");
  const spent = paid.reduce((s, o) => s + o.total_cents - o.tax_cents - o.refunded_cents, 0);
  const hidden = <input type="hidden" name="customer_id" value={cust.id} />;
  const anon = !!cust.anonymized_at;

  return (
    <>
      <Link href="/admin/clientes" className="press mb-3 inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Clientas</Link>
      <PageHeader eyebrow={`Clienta desde ${day(cust.created_at)}`} title={anon ? "Clienta anonimizada" : cust.full_name ?? cust.email}
        description={anon ? `Datos personales borrados el ${day(cust.anonymized_at!)}. Se conservan montos y fechas por obligación fiscal.` : undefined} />

      {anonimizada && <p role="status" className="mb-4 flex items-center gap-2 rounded-[4px] bg-success/10 px-4 py-3 text-[14px] text-success"><CheckCircle2 aria-hidden="true" size={18} /> Datos personales borrados. Los registros de venta se conservan sin nombre.</p>}

      <dl className="rise mb-6 grid grid-cols-3 gap-2">
        {[["Gastado", formatUSD(spent)], ["Pedidos pagados", String(paid.length)], ["Reclamos", String((claims ?? []).length)]].map(([k, v]) => (
          <div key={k} className="rounded-[4px] border border-line bg-surface p-3">
            <dt className="text-[12px] text-ink-2">{k}</dt>
            <dd className="tabular mt-1 font-display text-[24px] leading-none">{v}</dd>
          </div>
        ))}
      </dl>
      <p className={`${helpCls} -mt-4 mb-6`}>Gastado = lo cobrado sin impuesto sobre las ventas y menos reembolsos.</p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="grid gap-6">
          <Card title="Pedidos" step={1}>
            {list.length === 0 ? (
              <p className="flex items-center gap-2 text-[14px] text-ink-2"><ShoppingBag aria-hidden="true" size={16} /> Aún no tiene pedidos.</p>
            ) : (
              <ul className="divide-y divide-line">
                {list.map((o) => (
                  <li key={o.id}>
                    <Link href={`/admin/pedidos/${o.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-cream/60">
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold tabular">#{o.order_number}</span>
                        <span className="block text-[13px] text-ink-2">{day(o.placed_at)} · {CHANNEL_LABEL[o.channel]} · {STATUS_LABEL[o.status]}</span>
                      </span>
                      <span className="tabular shrink-0 text-[15px] font-semibold">{formatUSD(o.total_cents)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {(claims ?? []).length > 0 && (
            <Card title="Garantías" step={2}>
              <ul className="divide-y divide-line">
                {(claims ?? []).map((w) => (
                  <li key={w.id}>
                    <Link href={`/admin/garantias/${w.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-cream/60">
                      <span className="flex items-center gap-2 text-[15px]"><ShieldCheck aria-hidden="true" size={16} className="text-gold-deep" /> Reclamo #{w.claim_number}</span>
                      <span className="text-[13px] text-ink-2">{CLAIM_STATUS_LABEL[w.status as ClaimStatus]} · {day(w.created_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {!anon && (
            <Card title="Notas internas" step={3}>
              <ActionForm action={addCustomerNote} submitLabel="Guardar nota">
                {hidden}
                <label className={labelCls}>Nueva nota (solo la ve el equipo)
                  <textarea name="body" rows={2} maxLength={1000} required className={areaCls} placeholder="Ej: prefiere cadenas finas, cumpleaños en marzo" />
                </label>
              </ActionForm>
              {(notes ?? []).length > 0 && (
                <ol className="mt-4 grid gap-3 border-t border-line pt-4">
                  {(notes ?? []).map((n) => (
                    <li key={n.id} className="grid gap-0.5 text-[14px]">
                      <span className="text-[12px] text-ink-2">{when(n.created_at)}</span>
                      <span className="whitespace-pre-line">{n.body}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          )}
        </div>

        <div className="grid gap-6">
          {!anon && (
            <Card title="Datos de contacto" step={1}>
              <p className="mb-3 break-all text-[14px]"><a href={`mailto:${cust.email}`} className="underline underline-offset-4">{cust.email}</a></p>
              <ActionForm action={updateCustomer} submitLabel="Guardar datos">
                {hidden}
                <label className={labelCls}>Nombre<input name="full_name" defaultValue={cust.full_name ?? ""} maxLength={120} className={inputCls} /></label>
                <label className={labelCls}>Teléfono<input name="phone" type="tel" defaultValue={cust.phone_e164 ?? ""} maxLength={20} placeholder="+1 201 555 0123" className={inputCls} /></label>
                <label className={labelCls}>Instagram<input name="instagram" defaultValue={cust.instagram_handle ? `@${cust.instagram_handle}` : ""} maxLength={31} placeholder="@usuario" className={inputCls} /></label>
                <p className={helpCls}>El correo no se cambia aquí: es el que identifica sus compras.</p>
              </ActionForm>
            </Card>
          )}

          {admin && (coupons.data ?? []).length > 0 && (
            <Card title="Cupones de Instagram" step={2}>
              <ul className="grid gap-2">
                {(coupons.data ?? []).map((d) => (
                  <li key={d.id}>
                    <Link href="/admin/descuentos/instagram" className="flex items-center justify-between gap-3 rounded-[4px] border border-line px-3 py-2 hover:bg-cream/60">
                      <span className="flex items-center gap-2 text-[14px] font-semibold tracking-[.06em]"><Ticket aria-hidden="true" size={16} className="text-gold-deep" />{d.code}</span>
                      <span className="text-[12px] text-ink-2">{d.times_used > 0 ? "Usado" : d.delivered_at ? "Entregado" : d.is_active ? "Sin entregar" : "Inactivo"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {admin && !anon && (
            <Card title="Borrar datos personales" collapsible summary="Si la clienta pide que borres sus datos">
              <ActionForm action={anonymizeCustomer} submitLabel="Borrar datos personales" danger>
                {hidden}
                <p className="text-[14px]">Se borran nombre, correo, teléfono, Instagram, direcciones y notas. Los pedidos quedan con montos, fechas y estado para impuestos. <b>No se puede deshacer.</b></p>
                <label className={labelCls}>Escribe BORRAR para confirmar<input name="confirm" autoComplete="off" required className={inputCls} /></label>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
