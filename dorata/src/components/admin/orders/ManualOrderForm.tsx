"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Info, Loader2, Minus, Plus, Save, Trash2 } from "lucide-react";
import { Card, btnPrimary, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import type { ActionResult } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { parseDollarsToCents } from "@/lib/pricing";
import { CHANNEL_LABEL, MANUAL_CHANNELS } from "@/lib/orders";
import { createManualOrder, quoteManualOrder, type QuoteResult } from "@/app/admin/(panel)/pedidos/actions";

export type SellableVariant = { id: string; sku: string; name: string; priceCents: number; available: number };
type Line = { id: string; qty: number; price: string };
type Mode = "pickup" | "local" | "ship";

const METHODS = ["Efectivo", "Zelle", "Tarjeta", "Venmo", "Cash App", "Otro"];
const MODE_LABEL: Record<Mode, { title: string; help: string }> = {
  pickup: { title: "Recogida en Dover", help: "Sin envío. Impuesto de NJ." },
  local: { title: "Entrega local", help: "La llevas tú. Impuesto de NJ." },
  ship: { title: "Envío", help: "Impuesto según el estado de destino." },
};
const dateEs = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "long", year: "numeric" });

export function ManualOrderForm({ variants }: { variants: SellableVariant[] }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(createManualOrder, null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pick, setPick] = useState("");
  const [paid, setPaid] = useState(true);
  const [mode, setMode] = useState<Mode>("pickup");
  const [useCode, setUseCode] = useState(false);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoting, startQuote] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const byId = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const cents = (s: string) => (s.trim() === "" ? 0 : parseDollarsToCents(s) ?? 0);
  const add = (id: string) => {
    const v = byId.get(id); if (!v) return;
    setLines((p) => (p.some((l) => l.id === id) ? p : [...p, { id, qty: 1, price: (v.priceCents / 100).toFixed(2) }]));
    setPick("");
  };
  const items = JSON.stringify(lines.map((l) => ({ variant_id: l.id, quantity: l.qty, unit_price_cents: cents(l.price) })));

  // La cuenta (impuesto, descuento, total) la hace el servidor con la misma regla que al guardar.
  const requote = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const f = formRef.current; if (!f) return;
      if (lines.length === 0) { setQuote(null); return; }
      startQuote(async () => setQuote(await quoteManualOrder(new FormData(f))));
    }, 350);
  };
  useEffect(requote, [items, mode, useCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = quote?.ok ? quote.quote : null;
  const collectible = q?.tax.taxable && q.tax.collectible;

  if (variants.length === 0) {
    return <Card title="No hay piezas con unidades disponibles"><p className="text-[14px] text-ink-2">Agrega existencias en Inventario para poder registrar una venta.</p></Card>;
  }
  return (
    <form ref={formRef} action={action} onChange={requote} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <input type="hidden" name="items" value={items} />
      <input type="hidden" name="delivery_mode" value={mode} />
      <div className="grid gap-6">
        <Card title="Piezas vendidas" step={1}>
          <label className={labelCls}>Agregar pieza del inventario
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
              <select name="channel" defaultValue="in_person" className={inputCls}>{MANUAL_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}</select>
            </label>
            <label className={labelCls}>Nombre<input name="customer_name" required maxLength={120} className={inputCls} /></label>
            <label className={labelCls}>Correo (opcional)<input name="email" type="email" maxLength={254} className={inputCls} /><span className={helpCls}>Con correo, la clienta queda en tu lista de clientas.</span></label>
            <label className={labelCls}>Teléfono (opcional)<input name="phone" inputMode="tel" maxLength={20} placeholder="+1 305 555 0100" className={inputCls} /></label>
            <label className={labelCls}>Instagram (opcional)<input name="instagram" maxLength={60} placeholder="@usuaria" className={inputCls} /></label>
          </div>
          <label className={`${labelCls} mt-4`}>Nota (opcional)<textarea name="note" rows={2} maxLength={500} className="w-full rounded-[4px] border border-line bg-ivory p-3 text-[15px]" /></label>
        </Card>

        <Card title="Entrega" step={3}>
          <fieldset className="grid gap-2 sm:grid-cols-3">
            <legend className="sr-only">Cómo recibe la clienta</legend>
            {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
              <label key={m} className={`press flex min-h-11 cursor-pointer flex-col gap-0.5 rounded-[8px] border p-3 text-[14px] ${mode === m ? "border-gold-deep bg-gold/10" : "border-line"}`}>
                <span className="flex items-center gap-2 font-medium"><input type="radio" name="_mode" checked={mode === m} onChange={() => setMode(m)} className="size-5 accent-[var(--ink)]" />{MODE_LABEL[m].title}</span>
                <span className={helpCls}>{MODE_LABEL[m].help}</span>
              </label>
            ))}
          </fieldset>
          {mode !== "pickup" && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className={`${labelCls} sm:col-span-2`}>Dirección (opcional)<input name="line1" maxLength={120} autoComplete="off" className={inputCls} /></label>
              <label className={labelCls}>Ciudad<input name="city" maxLength={60} className={inputCls} /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className={labelCls}>Estado<input name="state" maxLength={2} placeholder={mode === "local" ? "NJ" : "FL"} defaultValue={mode === "local" ? "NJ" : ""} className={`${inputCls} uppercase`} required={mode === "ship"} /></label>
                <label className={labelCls}>Código postal<input name="postal_code" inputMode="numeric" maxLength={5} className={`${inputCls} tabular`} required={mode === "ship"} /></label>
              </div>
              <label className={labelCls}>Envío cobrado (US$)<input name="shipping" inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /></label>
            </div>
          )}
        </Card>
      </div>

      <div className="lg:sticky lg:top-20">
        <Card title="Cobro" step={4}>
          <div className="grid gap-4">
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-[13px] font-medium text-ink-2">Descuento</legend>
              <div className="flex gap-2 text-[13px]">
                <button type="button" onClick={() => setUseCode(false)} aria-pressed={!useCode} className={`press h-10 rounded-full border px-3 ${!useCode ? "border-gold-deep bg-gold/10 font-medium" : "border-line"}`}>Monto fijo ($)</button>
                <button type="button" onClick={() => setUseCode(true)} aria-pressed={useCode} className={`press h-10 rounded-full border px-3 ${useCode ? "border-gold-deep bg-gold/10 font-medium" : "border-line"}`}>Código de la tienda</button>
              </div>
              {useCode
                ? <input key="code" name="discount_code" maxLength={40} placeholder="BIENVENIDA10" aria-label="Código de descuento" className={`${inputCls} uppercase`} />
                : <span className="relative block"><span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-2">$</span><input key="amt" name="discount" inputMode="decimal" placeholder="0.00" aria-label="Descuento en dólares" className={`${inputCls} tabular pl-7`} /></span>}
              <span className={helpCls}>{useCode ? "Se valida igual que en la página: vigencia, límites y piezas." : "Solo descuentos que tú autorizas."}</span>
            </fieldset>

            <fieldset className="grid gap-2 text-[14px]">
              <legend className="mb-1 text-[13px] font-medium text-ink-2">¿Ya pagó?</legend>
              <label className="flex min-h-11 items-center gap-3"><input type="radio" name="paid" value="yes" checked={paid} onChange={() => setPaid(true)} className="size-5 accent-[var(--ink)]" /> Sí, confirmo que recibí el pago</label>
              <label className="flex min-h-11 items-center gap-3"><input type="radio" name="paid" value="no" checked={!paid} onChange={() => setPaid(false)} className="size-5 accent-[var(--ink)]" /> No, la aparto y cobro después</label>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <label className={labelCls}>Método de pago
                <select name="method_label" defaultValue="Efectivo" className={inputCls}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
              </label>
              {paid && <label className={labelCls}>Comisión (US$)<input name="fee" inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} /></label>}
            </div>

            {q?.tax.taxable && (
              <fieldset className="grid gap-2 rounded-[8px] border border-line p-3 text-[14px]">
                <legend className="px-1 text-[13px] font-medium text-ink-2">Impuesto de {q.tax.state} ({(q.tax.rate * 100).toFixed(3)} %)</legend>
                {collectible ? (
                  <>
                    <label className="flex min-h-11 items-center gap-3"><input type="radio" name="tax_payer" value="customer" defaultChecked className="size-5 accent-[var(--ink)]" /> Lo paga la clienta (se suma al total)</label>
                    <label className="flex min-h-11 items-center gap-3"><input type="radio" name="tax_payer" value="maxlo" className="size-5 accent-[var(--ink)]" /> Lo asume MAXLO</label>
                    <p className={helpCls}>Si MAXLO lo asume, se declara igual y sale de tu ganancia. La ley de NJ no permite anunciar que la tienda paga el impuesto.</p>
                  </>
                ) : (
                  <p className="flex gap-2 text-ink-2"><Info aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
                    <span>El cobro a clientas empieza el {q.tax.collect_from ? dateEs(q.tax.collect_from) : "día de tu registro"}. Antes, MAXLO asume el impuesto ({formatUSD(q.tax_absorbed_cents)}) y queda anotado para declararlo: la venta no es exenta.</span></p>
                )}
              </fieldset>
            )}

            <dl className="grid gap-1 border-t border-line pt-3 text-[14px]" aria-live="polite">
              <div className="flex justify-between"><dt className="text-ink-2">Piezas</dt><dd className="tabular">{formatUSD(q?.subtotal_cents ?? 0)}</dd></div>
              {!!q?.discount_cents && <div className="flex justify-between"><dt className="text-ink-2">Descuento{q.discount ? ` · ${q.discount.code}` : ""}</dt><dd className="tabular">−{formatUSD(q.discount_cents)}</dd></div>}
              {!!q?.shipping_cents && <div className="flex justify-between"><dt className="text-ink-2">Envío</dt><dd className="tabular">{formatUSD(q.shipping_cents)}</dd></div>}
              {!!q?.tax_cents && <div className="flex justify-between"><dt className="text-ink-2">Impuesto</dt><dd className="tabular">{formatUSD(q.tax_cents)}</dd></div>}
              {!!q?.tax_absorbed_cents && <div className="flex justify-between text-[13px]"><dt className="text-ink-2">Impuesto que asume MAXLO</dt><dd className="tabular text-ink-2">{formatUSD(q.tax_absorbed_cents)}</dd></div>}
              <div className="flex items-center justify-between text-[20px] font-semibold"><dt>Total a cobrar</dt>
                <dd className="tabular flex items-center gap-2">{quoting && <Loader2 aria-label="Calculando" size={16} className="animate-spin motion-reduce:animate-none" />}{formatUSD(q?.total_cents ?? 0)}</dd></div>
            </dl>
            {quote && !quote.ok && <p role="alert" className="text-[14px] text-danger">{quote.message}</p>}

            {paid && (
              <label className="flex min-h-11 items-center gap-3 text-[14px]"><input type="checkbox" name="issue_certificate" value="yes" defaultChecked className="size-5 accent-[var(--ink)]" /> Emitir tarjeta de autenticidad y garantía</label>
            )}
            {state && !state.ok && <p role="alert" className="text-[14px] text-danger">{state.message}</p>}
            <button type="submit" disabled={pending || lines.length === 0 || (quote !== null && !quote.ok)} className={`${btnPrimary} w-full`}>
              {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <Save aria-hidden="true" size={16} />}
              {paid ? "Registrar venta pagada" : "Apartar piezas"}
            </button>
            <p className={helpCls}>Al registrar se descuentan las unidades del inventario una sola vez y la venta entra sola en Finanzas y Contabilidad.</p>
          </div>
        </Card>
      </div>
    </form>
  );
}
