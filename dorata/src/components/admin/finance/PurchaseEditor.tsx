"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PencilLine, Plus, X } from "lucide-react";
import { confirmPurchase, deletePurchase, savePurchase, type PurchaseInput } from "@/app/admin/(panel)/finanzas/actions";
import { StatusText, btnPrimary, btnQuiet, btnSecondary, helpCls, inputCls, labelCls } from "../ui";
import { useUnsavedGuard } from "../useUnsavedGuard";

export type Option = { id: string; label: string };
type Line = PurchaseInput["lines"][number];
type Charge = PurchaseInput["charges"][number];

const CHARGE: Record<Charge["kind"], string> = { shipping: "Envío", transfer_fee: "Comisión de giro", customs: "Aduana / impuestos", packaging: "Empaque", other: "Otro" };

/** "40.000" (pesos) o "12.50" (dólares) → número; null si está vacío o mal escrito. */
function parse(s: string, cop: boolean): number | null {
  let t = s.trim().replace(/[$\s]/g, "");
  if (!t) return null;
  t = cop ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
const usd = (v: number) => `$${v.toFixed(2)}`;
const cop = (v: number) => `$${Math.round(v).toLocaleString("es-CO")}`;

/**
 * Borrador de una compra: piezas y materiales con su precio en la moneda de la factura, los gastos de traerla
 * y la tasa REAL que pagaste. Muestra en vivo cuánto termina costando cada unidad en dólares.
 * Al confirmar, los costos quedan congelados en el historial.
 */
export function PurchaseEditor({ initial, suppliers, variants, materials }: {
  initial: PurchaseInput; suppliers: Option[]; variants: Option[]; materials: Option[];
}) {
  const router = useRouter();
  const [d, setD] = useState<PurchaseInput>(initial);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  /** Línea abierta para editar; las demás se muestran en una fila corta (una factura puede tener 40+ líneas). */
  const [editing, setEditing] = useState<number | null>(initial.lines.length ? null : 0);
  const [pending, start] = useTransition();
  useUnsavedGuard(dirty);
  const set = (patch: Partial<PurchaseInput>) => { setD((x) => ({ ...x, ...patch })); setDirty(true); setMsg(null); };
  const setLine = (i: number, patch: Partial<Line>) => set({ lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const setCharge = (i: number, patch: Partial<Charge>) => set({ charges: d.charges.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const label = useMemo(() => new Map([...variants, ...materials].map((o) => [o.id, o.label])), [variants, materials]);

  const isCop = d.currency === "COP";
  const fx = parse(d.fx, false);
  const needsFx = isCop || d.charges.some((c) => c.currency === "COP");
  const toUsd = (amount: number, currency: string) => (currency === "COP" ? (fx ? amount / fx : null) : amount);
  const lineTotals = d.lines.map((l) => { const q = parse(l.quantity, false) ?? 0, a = parse(l.unit_amount, isCop) ?? 0; return { q, a, total: q * a }; });
  const subtotal = lineTotals.reduce((s, l) => s + l.total, 0);
  const units = lineTotals.reduce((s, l) => s + l.q, 0);
  const chargesUsd = d.charges.reduce<number | null>((s, c) => { const a = parse(c.amount, c.currency === "COP"); const u = a == null ? 0 : toUsd(a, c.currency); return s == null || u == null ? null : s + u; }, 0);
  const subtotalUsd = toUsd(subtotal, d.currency);
  const unitUsd = (i: number) => {
    const l = lineTotals[i];
    if (!l || !l.q || subtotalUsd == null || chargesUsd == null) return null;
    const lineUsd = toUsd(l.total, d.currency)!;
    const alloc = chargesUsd === 0 ? 0 : d.allocation_method === "units" ? (units ? chargesUsd * l.q / units : 0) : (subtotalUsd ? chargesUsd * lineUsd / subtotalUsd : 0);
    return (lineUsd + alloc) / l.q;
  };

  const save = (then?: (id: string) => Promise<void>) => start(async () => {
    const res = await savePurchase(d);
    if (!res?.ok) { setMsg(res ? { ok: false, text: res.message } : null); return; }
    setDirty(false);
    if (then && res.id) return then(res.id);
    setMsg({ ok: true, text: res.message });
    if (!d.id && res.id) router.replace(`/admin/finanzas/compras/${res.id}`); else router.refresh();
  });
  const confirm = () => {
    if (!window.confirm("Al confirmar, los costos de esta compra quedan congelados y la compra ya no se puede editar. Si después ves un error, lo corriges con una corrección (queda en el historial). ¿Confirmar?")) return;
    save(async (id) => {
      const res = await confirmPurchase(id);
      setMsg(res ? { ok: res.ok, text: res.message } : null);
      if (res?.ok) { if (!d.id) router.replace(`/admin/finanzas/compras/${id}`); else router.refresh(); }
    });
  };
  const remove = () => {
    if (!d.id || !window.confirm("¿Eliminar este borrador? No afecta ningún costo.")) return;
    start(async () => {
      const res = await deletePurchase(d.id);
      if (res?.ok) { setDirty(false); router.replace("/admin/finanzas/compras"); } else setMsg(res ? { ok: false, text: res.message } : null);
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="grid grid-cols-1 gap-6">
        <section className="rise rounded-[4px] border border-line bg-surface p-4 md:p-6">
          <h2 className="mb-4 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Factura</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>Número de factura<input value={d.reference} maxLength={60} onChange={(e) => set({ reference: e.target.value })} placeholder="Ej: DLJ-1202" className={inputCls} /></label>
            <label className={labelCls}>Fecha de la compra<input type="date" value={d.purchased_at} onChange={(e) => set({ purchased_at: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Proveedor
              <select value={d.supplier_id} onChange={(e) => set({ supplier_id: e.target.value })} className={inputCls}>
                <option value="">Sin proveedor</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            <label className={labelCls}>Moneda de la factura
              <select value={d.currency} onChange={(e) => set({ currency: e.target.value as "COP" | "USD" })} className={inputCls}>
                <option value="COP">Pesos colombianos (COP)</option><option value="USD">Dólares (USD)</option>
              </select>
            </label>
          </div>
        </section>

        <section className="rise rounded-[4px] border border-line bg-surface p-4 md:p-6" style={{ animationDelay: "60ms" }}>
          <h2 className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Tasa de cambio real</h2>
          <p className={`mb-3 mt-1 ${helpCls}`}>Cuántos pesos te costó cada dólar en ESTA compra (la del giro o la tarjeta, no la del periódico).</p>
          <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
            <label className={labelCls}>Pesos por 1 dólar<input inputMode="decimal" value={d.fx} onChange={(e) => set({ fx: e.target.value })} placeholder={needsFx ? "Ej: 3950" : "No hace falta"} className={`${inputCls} tabular ${needsFx && !d.fx.trim() ? "border-gold-deep" : ""}`} /></label>
            <label className={labelCls}>¿De dónde sale la tasa?<input value={d.fx_note} maxLength={200} onChange={(e) => set({ fx_note: e.target.value })} placeholder="Ej: giro Western Union del 12-nov" className={inputCls} /></label>
          </div>
          {needsFx && !d.fx.trim() && <p className="mt-2 text-[13px] text-gold-deep">Sin la tasa puedes guardar el borrador, pero no confirmarlo.</p>}
          {d.fx.trim() && fx == null && <p className="mt-2 text-[13px] text-danger" role="alert">Escribe solo el número, por ejemplo 3950.</p>}
        </section>

        <section className="rise rounded-[4px] border border-line bg-surface p-4 md:p-6" style={{ animationDelay: "120ms" }}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Lo que compraste ({d.lines.length})</h2>
            <span className="text-[13px] text-ink-2 tabular">{isCop ? cop(subtotal) : usd(subtotal)}</span>
          </div>
          {d.lines.length === 0 && <p className="mb-3 text-[14px] text-ink-2">Agrega cada pieza o material de la factura con su cantidad y precio por unidad.</p>}
          <ul className="grid grid-cols-1 gap-2">
            {d.lines.map((l, i) => {
              const u = unitUsd(i);
              const opts = l.kind === "product" ? variants : materials;
              if (editing !== i) return (
                <li key={i} className="flex items-center gap-3 rounded-[4px] border border-line px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[14px] font-semibold ${l.ref_id ? "" : "text-gold-deep"}`}>{l.description || label.get(l.ref_id) || "Sin elegir"}{!l.ref_id && l.description ? " · sin pieza" : ""}</p>
                    <p className="text-[13px] text-ink-2 tabular">{l.quantity || "0"} × {l.unit_amount ? `$${l.unit_amount}` : "—"}{l.kind === "material" ? " · material" : ""}</p>
                  </div>
                  <span className="shrink-0 text-right text-[14px] font-semibold tabular">{u != null ? usd(u) : <span className="text-[12px] font-normal text-ink-3">{needsFx && !fx ? "falta tasa" : "—"}</span>}</span>
                  <button type="button" aria-label={`Editar línea ${i + 1}`} onClick={() => setEditing(i)} className="press grid size-11 shrink-0 place-items-center rounded-full border border-line text-ink-2"><PencilLine aria-hidden="true" size={16} /></button>
                </li>
              );
              return (
                <li key={i} className="fade-in grid gap-3 rounded-[4px] border border-ink/30 bg-ivory p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_44px] items-end gap-2">
                    <label className={labelCls}>Tipo
                      <select value={l.kind} onChange={(e) => setLine(i, { kind: e.target.value as Line["kind"], ref_id: "" })} className={inputCls}>
                        <option value="product">Pieza</option><option value="material">Material</option>
                      </select>
                    </label>
                    <button type="button" aria-label={`Quitar línea ${i + 1}`} onClick={() => { set({ lines: d.lines.filter((_, j) => j !== i) }); setEditing(null); }} className="press grid size-11 place-items-center rounded-full border border-line text-ink-2"><X aria-hidden="true" size={16} /></button>
                  </div>
                  <label className={labelCls}>{l.kind === "product" ? "Pieza" : "Material"}
                    <select value={l.ref_id} onChange={(e) => setLine(i, { ref_id: e.target.value, description: l.description || label.get(e.target.value) || "" })} className={inputCls}>
                      <option value="">Elegir…</option>
                      {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </select>
                  </label>
                  <label className={labelCls}>Cómo aparece en la factura<input value={l.description} maxLength={200} onChange={(e) => setLine(i, { description: e.target.value })} className={inputCls} /></label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={labelCls}>Cantidad<input inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} className={`${inputCls} tabular`} /></label>
                    <label className={labelCls}>Precio c/u ({d.currency})<input inputMode="decimal" value={l.unit_amount} onChange={(e) => setLine(i, { unit_amount: e.target.value })} placeholder={isCop ? "40.000" : "12.50"} className={`${inputCls} tabular`} /></label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] text-ink-2">Costo final por unidad: <strong className="tabular text-ink">{u != null ? usd(u) : "—"}</strong>{u == null && needsFx && !fx ? " (falta la tasa)" : ""}</p>
                    <button type="button" onClick={() => setEditing(null)} className={btnQuiet}>Listo</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => { set({ lines: [...d.lines, { kind: "product", ref_id: "", description: "", quantity: "1", unit_amount: "" }] }); setEditing(d.lines.length); }} className={btnQuiet}><Plus aria-hidden="true" size={15} />Agregar pieza</button>
            <button type="button" onClick={() => { set({ lines: [...d.lines, { kind: "material", ref_id: "", description: "", quantity: "", unit_amount: "" }] }); setEditing(d.lines.length); }} className={btnQuiet}><Plus aria-hidden="true" size={15} />Agregar material</button>
          </div>
        </section>

        <section className="rise rounded-[4px] border border-line bg-surface p-4 md:p-6" style={{ animationDelay: "180ms" }}>
          <h2 className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Gastos para traerla</h2>
          <p className={`mb-3 mt-1 ${helpCls}`}>Envío, comisión del giro, aduana… Se reparten entre las piezas para que su costo sea el real.</p>
          <ul className="grid gap-3">
            {d.charges.map((c, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_88px_120px_44px] items-end gap-2 max-sm:grid-cols-[minmax(0,1fr)_88px_44px]">
                <label className={labelCls}>Tipo
                  <select value={c.kind} onChange={(e) => setCharge(i, { kind: e.target.value as Charge["kind"] })} className={inputCls}>
                    {Object.entries(CHARGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <label className={labelCls}>Moneda
                  <select value={c.currency} onChange={(e) => setCharge(i, { currency: e.target.value as "COP" | "USD" })} className={inputCls}><option>COP</option><option>USD</option></select>
                </label>
                <label className={`${labelCls} max-sm:col-span-2 max-sm:row-start-2`}>Monto<input inputMode="decimal" value={c.amount} onChange={(e) => setCharge(i, { amount: e.target.value })} className={`${inputCls} tabular`} /></label>
                <button type="button" aria-label={`Quitar gasto ${i + 1}`} onClick={() => set({ charges: d.charges.filter((_, j) => j !== i) })} className="press grid size-11 place-items-center rounded-full border border-line text-ink-2 max-sm:col-start-3 max-sm:row-start-1"><X aria-hidden="true" size={16} /></button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => set({ charges: [...d.charges, { kind: "shipping", description: "", currency: "USD", amount: "" }] })} className={`${btnQuiet} mt-3`}><Plus aria-hidden="true" size={15} />Agregar gasto</button>
          <fieldset className="mt-4 grid gap-2">
            <legend className="mb-1 text-[13px] font-medium text-ink-2">Cómo repartir los gastos</legend>
            {(["value", "units"] as const).map((m) => (
              <label key={m} className="flex min-h-11 items-start gap-3 text-[14px]">
                <input type="radio" name="alloc" checked={d.allocation_method === m} onChange={() => set({ allocation_method: m })} className="mt-1 size-4 accent-[var(--color-ink)]" />
                <span>{m === "value" ? <><strong>Por valor</strong> — la pieza más cara carga más gasto (recomendado)</> : <><strong>Por unidades</strong> — todas cargan lo mismo</>}</span>
              </label>
            ))}
          </fieldset>
        </section>

        <label className={labelCls}>Notas<textarea value={d.notes} maxLength={1000} rows={2} onChange={(e) => set({ notes: e.target.value })} className={`${inputCls} h-auto py-2`} /></label>
      </div>

      <aside className="rise grid gap-4 rounded-[4px] border border-line bg-surface p-4 md:p-6 lg:sticky lg:top-4" style={{ animationDelay: "120ms" }} aria-label="Totales">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[14px]">
          <dt className="text-ink-2">Mercancía</dt><dd className="text-right tabular">{isCop ? cop(subtotal) : usd(subtotal)}</dd>
          <dt className="text-ink-2">Gastos</dt><dd className="text-right tabular">{chargesUsd != null ? usd(chargesUsd) : "falta la tasa"}</dd>
          <dt className="border-t border-line pt-1 font-semibold">Total en dólares</dt>
          <dd className="border-t border-line pt-1 text-right text-[20px] font-semibold tabular">{subtotalUsd != null && chargesUsd != null ? usd(subtotalUsd + chargesUsd) : "—"}</dd>
          <dt className="text-ink-2">Unidades</dt><dd className="text-right tabular">{units.toLocaleString("es-CO")}</dd>
        </dl>
        <div className="grid gap-2">
          <button type="button" disabled={pending} onClick={confirm} className={btnPrimary}>{pending && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Confirmar compra</button>
          <button type="button" disabled={pending} onClick={() => save()} className={btnSecondary}>Guardar borrador</button>
          {d.id && <button type="button" disabled={pending} onClick={remove} className="press h-11 text-[14px] text-danger underline underline-offset-4">Eliminar borrador</button>}
        </div>
        {msg ? <StatusText ok={msg.ok}>{msg.text}</StatusText> : dirty && <span className="text-[13px] text-gold-deep">Cambios sin guardar</span>}
        <p className={helpCls}>Confirmar congela los costos: así tus ganancias pasadas nunca cambian solas.</p>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-surface px-4 pt-3 lg:hidden" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-ink-2">{dirty ? "Cambios sin guardar" : "Total en dólares"}</p>
          <p className="text-[17px] font-semibold leading-tight tabular">{subtotalUsd != null && chargesUsd != null ? usd(subtotalUsd + chargesUsd) : needsFx && !fx ? "falta la tasa" : "—"}</p>
        </div>
        {dirty && <button type="button" disabled={pending} onClick={() => save()} className={btnSecondary}>Guardar</button>}
        <button type="button" disabled={pending} onClick={confirm} className={btnPrimary}>{pending && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Confirmar</button>
      </div>
    </div>
  );
}
