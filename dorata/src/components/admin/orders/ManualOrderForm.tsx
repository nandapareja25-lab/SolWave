"use client";

import { useActionState, useMemo, useState } from "react";
import { Loader2, Minus, Plus, Save, Trash2 } from "lucide-react";
import { Card, btnPrimary, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import type { ActionResult } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { parseDollarsToCents } from "@/lib/pricing";
import { CHANNEL_LABEL, MANUAL_CHANNELS } from "@/lib/orders";
import { createManualOrder } from "@/app/admin/(panel)/pedidos/actions";

export type SellableVariant = { id: string; sku: string; name: string; priceCents: number; available: number };
type Line = { id: string; qty: number; price: string };

export function ManualOrderForm({ variants }: { variants: SellableVariant[] }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(createManualOrder, null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pick, setPick] = useState("");
  const [paid, setPaid] = useState(true);
  const [discount, setDiscount] = useState("");
  const [shipping, setShipping] = useState("");
  const byId = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const cents = (s: string) => (s.trim() === "" ? 0 : parseDollarsToCents(s) ?? 0);
  const subtotal = lines.reduce((n, l) => n + l.qty * cents(l.price), 0);
  const total = Math.max(0, subtotal - cents(discount)) + cents(shipping);
  const add = (id: string) => {
    const v = byId.get(id); if (!v) return;
    setLines((p) => (p.some((l) => l.id === id) ? p : [...p, { id, qty: 1, price: (v.priceCents / 100).toFixed(2) }]));
    setPick("");
  };
  const items = JSON.stringify(lines.map((l) => ({ variant_id: l.id, quantity: l.qty, unit_price_cents: cents(l.price) })));

  if (variants.length === 0) {
    return <Card title="No hay piezas con unidades disponibles"><p className="text-[14px] text-ink-2">Agrega existencias en Inventario para poder registrar una venta.</p></Card>;
  }
  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <input type="hidden" name="items" value={items} />
      <div className="grid gap-6">
        <Card title="Piezas vendidas" step={1}>
          <label className={labelCls}>Agregar pieza
            <select value={pick} onChange={(e) => add(e.target.value)} className={inputCls}>
              <option value="">Elige una pieza…</option>
              {variants.filter((v) => !lines.some((l) => l.id === v.id)).map((v) => (
                <option key={v.id} value={v.id}>{v.name} · {v.sku} · {v.available} disp.</option>
              ))}
            </select>
          </label>
          {lines.length === 0 ? <p className="mt-3 text-[14px] text-ink-2">Todavía no agregas piezas.</p> : (
            <ul className="mt-3 divide-y divide-line">
              {lines.map((l) => {
                const v = byId.get(l.id)!;
                const set = (patch: Partial<Line>) => setLines((p) => p.map((x) => (x.id === l.id ? { ...x, ...patch } : x)));
                return (
                  <li key={l.id} className="grid gap-2 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-[15px] font-medium">{v.name}<span className="block text-[12px] font-normal text-ink-2">{v.sku} · {v.available} disponibles</span></p>
                      <button type="button" onClick={() => setLines((p) => p.filter((x) => x.id !== l.id))} aria-label={`Quitar ${v.name}`} className="press grid size-11 shrink-0 place-items-center text-ink-2 hover:text-danger"><Trash2 aria-hidden="true" size={18} /></button>
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex items-center rounded-full border border-line" role="group" aria-label="Cantidad">
                        <button type="button" onClick={() => set({ qty: Math.max(1, l.qty - 1) })} disabled={l.qty <= 1} aria-label="Menos" className="press grid size-11 place-items-center disabled:opacity-40"><Minus aria-hidden="true" size={16} /></button>
                        <span className="tabular w-6 text-center">{l.qty}</span>
                        <button type="button" onClick={() => set({ qty: Math.min(v.available, l.qty + 1) })} disabled={l.qty >= v.available} aria-label="Más" className="press grid size-11 place-items-center disabled:opacity-40"><Plus aria-hidden="true" size={16} /></button>
                      </div>
                      <label className={`${labelCls} w-32`}>Precio c/u (US$)
                        <input value={l.price} onChange={(e) => set({ price: e.target.value })} inputMode="decimal" className={`${inputCls} tabular`} />
                      </label>
                      <span className="tabular ml-auto pb-3 text-[15px] font-semibold">{formatUSD(l.qty * cents(l.price))}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Clienta" step={2}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelCls}>Canal
              <select name="channel" defaultValue="instagram" className={inputCls}>{MANUAL_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}</select>
            </label>
            <label className={labelCls}>Nombre<input name="customer_name" required maxLength={120} className={inputCls} /></label>
            <label className={labelCls}>Correo (opcional)<input name="email" type="email" maxLength={254} className={inputCls} /><span className={helpCls}>Con correo, la clienta queda en tu lista de clientas.</span></label>
            <label className={labelCls}>Teléfono (opcional)<input name="phone" inputMode="tel" maxLength={20} placeholder="+1 305 555 0100" className={inputCls} /></label>
            <label className={labelCls}>Instagram (opcional)<input name="instagram" maxLength={60} placeholder="@usuaria" className={inputCls} /></label>
          </div>
          <label className={`${labelCls} mt-4`}>Nota (opcional)<textarea name="note" rows={2} maxLength={500} className="w-full rounded-[4px] border border-line bg-ivory p-3 text-[15px]" /></label>
        </Card>
      </div>

      <div className="lg:sticky lg:top-20">
        <Card title="Cobro" step={3}>
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <label className={labelCls}>Descuento (US$)<input name="discount" value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /></label>
              <label className={labelCls}>Envío cobrado (US$)<input name="shipping" value={shipping} onChange={(e) => setShipping(e.target.value)} inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /></label>
            </div>
            <fieldset className="grid gap-2 text-[14px]">
              <legend className="mb-1 text-[13px] font-medium text-ink-2">¿Ya pagó?</legend>
              <label className="flex items-center gap-3"><input type="radio" name="paid" value="yes" checked={paid} onChange={() => setPaid(true)} className="size-5 accent-[var(--ink)]" /> Sí, ya pagó</label>
              <label className="flex items-center gap-3"><input type="radio" name="paid" value="no" checked={!paid} onChange={() => setPaid(false)} className="size-5 accent-[var(--ink)]" /> No, la aparto y cobro después</label>
            </fieldset>
            {paid && (
              <div className="grid grid-cols-2 gap-3">
                <label className={labelCls}>Cómo pagó<input name="method_label" maxLength={40} placeholder="Zelle, efectivo…" className={inputCls} /></label>
                <label className={labelCls}>Comisión (US$)<input name="fee" inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /></label>
              </div>
            )}
            <dl className="grid gap-1 border-t border-line pt-3 text-[14px]">
              <div className="flex justify-between"><dt className="text-ink-2">Piezas</dt><dd className="tabular">{formatUSD(subtotal)}</dd></div>
              <div className="flex justify-between text-[20px] font-semibold"><dt>Total</dt><dd className="tabular">{formatUSD(total)}</dd></div>
            </dl>
            {state && !state.ok && <p role="alert" className="text-[14px] text-danger">{state.message}</p>}
            <button type="submit" disabled={pending || lines.length === 0} className={`${btnPrimary} w-full`}>
              {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <Save aria-hidden="true" size={16} />}
              {paid ? "Registrar venta" : "Apartar piezas"}
            </button>
            <p className={helpCls}>Al registrar se descuentan las unidades del inventario.</p>
          </div>
        </Card>
      </div>
    </form>
  );
}
