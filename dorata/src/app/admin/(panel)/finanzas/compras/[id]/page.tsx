import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { loadPurchaseOptions } from "@/server/admin/finance";
import { PurchaseEditor } from "@/components/admin/finance/PurchaseEditor";
import { Card, helpCls } from "@/components/admin/ui";
import { formatCOP } from "@/lib/cop";

export const metadata = { title: "Compra" };

type Line = { id: string; kind: "product" | "material"; variant_id: string | null; material_id: string | null; description: string; quantity: number; unit_amount: number; position: number; allocated_usd: number | null; unit_cost_usd: number | null; line_total_usd: number | null };
type Charge = { kind: "shipping" | "transfer_fee" | "customs" | "packaging" | "tax" | "discount" | "other"; description: string | null; currency: "COP" | "USD"; amount: number };
type P = { id: string; supplier_id: string | null; reference: string; purchased_at: string; currency: "COP" | "USD"; fx_cop_per_usd: number | null; fx_note: string | null; allocation_method: "value" | "units"; status: string; notes: string | null; confirmed_at: string | null; suppliers: { name: string } | null; purchase_lines: Line[]; purchase_charges: Charge[] };

const CHARGE: Record<Charge["kind"], string> = { shipping: "Envío", transfer_fee: "Comisión de giro", customs: "Aduana", tax: "Impuestos", discount: "Descuento (se resta)", packaging: "Empaque", other: "Otro" };
const amountText = (v: number, cur: string) => (cur === "COP" ? formatCOP(v) : `$${v.toFixed(2)}`);
const copInput = (v: number) => Math.round(v * 100) / 100 === Math.round(v) ? Math.round(v).toLocaleString("es-CO") : v.toLocaleString("es-CO", { maximumFractionDigits: 2 });

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { sb } = await requireAdmin("admin");
  const { data } = await sb.from("purchases")
    .select("id,supplier_id,reference,purchased_at,currency,fx_cop_per_usd,fx_note,allocation_method,status,notes,confirmed_at,suppliers(name),purchase_lines(id,kind,variant_id,material_id,description,quantity,unit_amount,position,allocated_usd,unit_cost_usd,line_total_usd),purchase_charges(kind,description,currency,amount)")
    .eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as unknown as P;
  const lines = [...p.purchase_lines].sort((a, b) => a.position - b.position);
  const back = <Link href="/admin/finanzas/compras" className="mb-2 inline-flex h-11 items-center gap-2 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} />Compras</Link>;

  if (p.status === "draft") {
    const opts = await loadPurchaseOptions(sb);
    const fmt = (v: number, cur: string) => (cur === "COP" ? copInput(Number(v)) : String(Number(v)));
    return (
      <div>
        {back}
        <h2 className="mb-4 font-display text-[28px] leading-[1.15]">Compra {p.reference} <span className="ml-1 inline-flex h-6 items-center rounded-[4px] bg-cream px-2.5 align-middle font-sans text-[12px] font-semibold text-ink-2">Borrador</span></h2>
        <PurchaseEditor {...opts} initial={{
          id: p.id, supplier_id: p.supplier_id ?? "", reference: p.reference, purchased_at: p.purchased_at, currency: p.currency,
          fx: p.fx_cop_per_usd != null ? String(Number(p.fx_cop_per_usd)) : "", fx_note: p.fx_note ?? "", allocation_method: p.allocation_method, notes: p.notes ?? "",
          lines: lines.map((l) => ({ kind: l.kind, ref_id: (l.kind === "product" ? l.variant_id : l.material_id) ?? "", description: l.description, quantity: String(Number(l.quantity)), unit_amount: fmt(l.unit_amount, p.currency) })),
          charges: p.purchase_charges.map((c) => ({ kind: c.kind, description: c.description ?? "", currency: c.currency, amount: fmt(c.amount, c.currency) })),
        }} />
      </div>
    );
  }

  const totalUsd = lines.reduce((s, l) => s + (l.line_total_usd != null ? Number(l.line_total_usd) : Number(l.quantity) * Number(l.unit_cost_usd ?? 0)), 0);
  const allocated = lines.reduce((s, l) => s + Number(l.allocated_usd ?? 0), 0);
  return (
    <div className="grid grid-cols-1 gap-6">
      <div>
        {back}
        <h2 className="font-display text-[28px] leading-[1.15]">Compra {p.reference}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-ink-2"><Lock aria-hidden="true" size={14} />Confirmada el {new Date(p.confirmed_at!).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" })} · los costos quedaron fijos</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <Card title={`Costo final por unidad (${lines.length})`} step={1}>
          <ul className="divide-y divide-line">
            {lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">{l.description}</p>
                  <p className="text-[13px] text-ink-2 tabular">{Number(l.quantity)} × {amountText(Number(l.unit_amount), p.currency)} · {l.allocated_usd != null ? `${Number(l.allocated_usd) < 0 ? "descuento" : "gastos e impuestos"} $${Math.abs(Number(l.allocated_usd)).toFixed(2)}` : "—"}</p>
                </div>
                <span className="shrink-0 text-right tabular"><span className="block text-[15px] font-semibold">{l.unit_cost_usd != null ? `$${Number(l.unit_cost_usd).toFixed(Number(l.unit_cost_usd) < 1 ? 4 : 2)}` : "—"}</span>{l.line_total_usd != null && Number(l.quantity) !== 1 && <span className={helpCls}>total ${Number(l.line_total_usd).toFixed(2)}</span>}</span>
              </li>
            ))}
          </ul>
          <p className={`mt-3 ${helpCls}`}>¿Ves un error? Corrige el costo desde la ficha de precio de la pieza o en Materiales: queda en el historial con su motivo.</p>
        </Card>
        <Card title="Resumen" step={2}>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[14px]">
            <dt className="text-ink-2">Proveedor</dt><dd className="text-right">{p.suppliers?.name ?? "—"}</dd>
            <dt className="text-ink-2">Fecha</dt><dd className="text-right">{new Date(`${p.purchased_at}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" })}</dd>
            {p.fx_cop_per_usd != null && <><dt className="text-ink-2">Tasa</dt><dd className="text-right tabular">{Number(p.fx_cop_per_usd).toLocaleString("es-CO")} COP/USD</dd></>}
            {p.purchase_charges.map((c, i) => <Fragment key={i}><dt className="text-ink-2">{CHARGE[c.kind]}{c.description ? ` · ${c.description}` : ""}</dt><dd className="text-right tabular">{c.kind === "discount" ? "−" : ""}{amountText(Number(c.amount), c.currency)}</dd></Fragment>)}
            <dt className="text-ink-2">Repartido {p.allocation_method === "value" ? "por valor" : "por unidades"}</dt><dd className="text-right tabular">${allocated.toFixed(2)}</dd>
            <dt className="border-t border-line pt-1 font-semibold">Total</dt><dd className="border-t border-line pt-1 text-right text-[20px] font-semibold tabular">${totalUsd.toFixed(2)}</dd>
          </dl>
          {p.fx_note && <p className={`mt-2 ${helpCls}`}>Tasa: {p.fx_note}</p>}
          {p.notes && <p className="mt-2 text-[13px] text-ink-2">{p.notes}</p>}
        </Card>
      </div>
    </div>
  );
}
