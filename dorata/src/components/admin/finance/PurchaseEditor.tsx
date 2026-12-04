"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Lock, PencilLine, Plus, Search, X } from "lucide-react";
import { confirmPurchase, deletePurchase, savePurchase, type PurchaseInput } from "@/app/admin/(panel)/finanzas/actions";
import { StatusText, btnDanger, btnPrimary, btnQuiet, btnSecondary, helpCls, inputCls, labelCls } from "../ui";
import { useUnsavedGuard } from "../useUnsavedGuard";
import { FX_MAX, FX_MIN, parseFxRate } from "@/lib/cop";

export type Option = { id: string; label: string };
type Line = PurchaseInput["lines"][number];
type Charge = PurchaseInput["charges"][number];
type Filter = "all" | "product" | "material" | "unassigned";

const CHARGE: Record<Charge["kind"], string> = { shipping: "Envío", transfer_fee: "Comisión de giro", customs: "Aduana", tax: "Impuestos", discount: "Descuento (se resta)", packaging: "Empaque", other: "Otro" };

/** "40.000" (pesos) o "12.50" (dólares) → número; null si está vacío o mal escrito. */
function parse(s: string, cop: boolean): number | null {
  let t = s.trim().replace(/[$\s]/g, "");
  if (!t) return null;
  t = cop ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
/** Siempre con la moneda escrita: en esta pantalla conviven pesos y dólares. */
const usd = (v: number) => `US$${v.toFixed(2)}`;
const cop = (v: number) => `${Math.round(v).toLocaleString("es-CO")} COP`;
const money = (v: number, currency: string) => (currency === "COP" ? cop(v) : usd(v));
/** "2026-11-25" → "25 nov 2026" (el selector del navegador puede mostrar mes/día). */
const longDate = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" }).replace(".", "") : "");
const titleCls = "text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2";
const cardCls = "rise rounded-[4px] border border-line bg-surface p-4 md:p-6";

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
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(10);
  const [filter, setFilter] = useState<Filter>("all");
  const [removed, setRemoved] = useState<{ kind: "line"; item: Line; index: number } | { kind: "charge"; item: Charge; index: number } | null>(null);
  const fxInput = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState<"confirm" | "delete" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  useUnsavedGuard(dirty);
  useEffect(() => { if (!removed) return; const t = setTimeout(() => setRemoved(null), 6000); return () => clearTimeout(t); }, [removed]);
  useEffect(() => { if (asking) dialog.current?.showModal(); else dialog.current?.close(); }, [asking]);
  const goToFx = () => { document.getElementById("tasa")?.scrollIntoView({ behavior: "smooth", block: "start" }); fxInput.current?.focus({ preventScroll: true }); };
  // Viene de "Escribir la tasa" (ficha de precio): lleva al campo y lo deja listo para escribir.
  useEffect(() => { if (window.location.hash === "#tasa") fxInput.current?.focus(); }, []);

  const set = (patch: Partial<PurchaseInput>) => { setD((x) => ({ ...x, ...patch })); setDirty(true); setMsg(null); };
  const setLine = (i: number, patch: Partial<Line>) => set({ lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const setCharge = (i: number, patch: Partial<Charge>) => set({ charges: d.charges.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const removeLine = (i: number) => { setRemoved({ kind: "line", item: d.lines[i]!, index: i }); set({ lines: d.lines.filter((_, j) => j !== i) }); setEditing(null); };
  const removeCharge = (i: number) => { setRemoved({ kind: "charge", item: d.charges[i]!, index: i }); set({ charges: d.charges.filter((_, j) => j !== i) }); };
  const undoRemove = () => {
    if (!removed) return;
    if (removed.kind === "line") { const ls = [...d.lines]; ls.splice(removed.index, 0, removed.item); set({ lines: ls }); }
    else { const cs = [...d.charges]; cs.splice(removed.index, 0, removed.item); set({ charges: cs }); }
    setRemoved(null);
  };
  const addLine = (kind: Line["kind"]) => { set({ lines: [...d.lines, { kind, ref_id: "", description: "", quantity: kind === "product" ? "1" : "", unit_amount: "" }] }); setEditing(d.lines.length); setFilter("all"); setQ(""); setShown(d.lines.length + 1); };
  const label = useMemo(() => new Map([...variants, ...materials].map((o) => [o.id, o.label])), [variants, materials]);

  const isCop = d.currency === "COP";
  const fxRaw = parseFxRate(d.fx);
  const fxBad = fxRaw !== null && (Number.isNaN(fxRaw) || fxRaw < FX_MIN || fxRaw > FX_MAX);
  const fx = fxRaw === null || fxBad ? null : fxRaw;
  const needsFx = isCop || d.charges.some((c) => c.currency === "COP");
  const missingFx = needsFx && fx == null;
  const toUsd = (amount: number, currency: string) => (currency === "COP" ? (fx ? amount / fx : null) : amount);
  const lineTotals = d.lines.map((l) => { const n = parse(l.quantity, false) ?? 0, a = parse(l.unit_amount, isCop) ?? 0; return { q: n, a, total: n * a }; });
  const subtotal = lineTotals.reduce((s, l) => s + l.total, 0);
  const units = lineTotals.reduce((s, l) => s + l.q, 0);
  const chargesUsd = d.charges.reduce<number | null>((s, c) => { const a = parse(c.amount, c.currency === "COP"); const u = a == null ? 0 : toUsd(a, c.currency); return s == null || u == null ? null : s + (c.kind === "discount" ? -u : u); }, 0);
  const subtotalUsd = toUsd(subtotal, d.currency);
  const totalUsd = subtotalUsd != null && chargesUsd != null ? subtotalUsd + chargesUsd : null;
  const unitUsd = (i: number) => {
    const l = lineTotals[i];
    if (!l || !l.q || subtotalUsd == null || chargesUsd == null) return null;
    const lineUsd = toUsd(l.total, d.currency)!;
    const alloc = chargesUsd === 0 ? 0 : d.allocation_method === "units" ? (units ? chargesUsd * l.q / units : 0) : (subtotalUsd ? chargesUsd * lineUsd / subtotalUsd : 0);
    return (lineUsd + alloc) / l.q;
  };
  const counts = {
    all: d.lines.length, product: d.lines.filter((l) => l.kind === "product").length,
    material: d.lines.filter((l) => l.kind === "material").length, unassigned: d.lines.filter((l) => !l.ref_id).length,
  };
  const needle = q.trim().toLowerCase();
  const visible = d.lines.map((l, i) => ({ l, i })).filter(({ l, i }) =>
    i === editing || ((filter === "all" || (filter === "unassigned" ? !l.ref_id : l.kind === filter))
      && (!needle || `${l.description} ${label.get(l.ref_id) ?? ""}`.toLowerCase().includes(needle))));

  // Una factura larga se muestra de a 10 (la línea abierta siempre se ve); buscar o filtrar muestra todo lo que coincide.
  const paged = !needle && filter === "all";
  const listed = paged ? visible.filter((x, k) => k < shown || x.i === editing) : visible;
  const hiddenCount = visible.length - listed.length;

  const save = (then?: (id: string) => Promise<void>) => start(async () => {
    const res = await savePurchase(d);
    if (!res?.ok) { setMsg(res ? { ok: false, text: res.message } : null); return; }
    setDirty(false);
    if (then && res.id) return then(res.id);
    setMsg({ ok: true, text: res.message });
    if (!d.id && res.id) router.replace(`/admin/finanzas/compras/${res.id}`); else router.refresh();
  });
  const saveRef = useRef(save); saveRef.current = save;
  // Ctrl/Cmd+S guarda, igual que en los demás editores del panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveRef.current(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const doConfirm = () => {
    setAsking(null);
    save(async (id) => {
      const res = await confirmPurchase(id);
      setMsg(res ? { ok: res.ok, text: res.message } : null);
      if (res?.ok) { if (!d.id) router.replace(`/admin/finanzas/compras/${id}`); else router.refresh(); }
    });
  };
  const doDelete = () => {
    setAsking(null);
    start(async () => {
      const res = await deletePurchase(d.id);
      if (res?.ok) { setDirty(false); router.replace("/admin/finanzas/compras"); } else setMsg(res ? { ok: false, text: res.message } : null);
    });
  };
  const confirmBtn = (cls = "") => (
    <button type="button" disabled={pending || missingFx || !d.lines.length} onClick={() => setAsking("confirm")} className={`${btnPrimary} ${cls}`}>
      {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <Lock aria-hidden="true" size={15} />}Confirmar compra
    </button>
  );

  const fxCard = (
    <section id="tasa" className={`${cardCls} scroll-mt-4 ${missingFx ? "border-gold/50 bg-cream!" : ""}`} style={{ animationDelay: "60ms" }}>
      {missingFx
        ? <h2 className="flex items-center gap-2 text-[20px] font-semibold leading-tight"><AlertTriangle aria-hidden="true" size={20} className="shrink-0 text-gold-deep" />Falta la tasa de cambio</h2>
        : <h2 className={titleCls}>Tasa de cambio real</h2>}
      <p className="mb-3 mt-1 text-[14px] text-ink-2">Cuántos pesos te costó cada dólar en esta compra (la del giro o la tarjeta, no la del periódico).{missingFx ? " Sin ella puedes guardar el borrador, pero no confirmarlo." : ""}</p>
      <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <label className={labelCls}>Pesos por 1 dólar<input ref={fxInput} inputMode="decimal" value={d.fx} onChange={(e) => set({ fx: e.target.value })} placeholder={needsFx ? "Ej: 3.950" : "No hace falta"} className={`${inputCls} tabular ${missingFx ? "border-gold-deep bg-surface" : ""}`} /></label>
        <label className={labelCls}>¿De dónde sale la tasa?<input value={d.fx_note} maxLength={200} onChange={(e) => set({ fx_note: e.target.value })} placeholder="Ej: giro Western Union del 12-nov" className={`${inputCls} ${missingFx ? "bg-surface" : ""}`} /></label>
      </div>
      {fxBad && <p className="mt-2 text-[14px] text-danger" role="alert">{!Number.isNaN(fxRaw) && fxRaw! < FX_MIN ? `¿Quisiste decir ${Math.round(fxRaw! * 1000).toLocaleString("es-CO")}? ` : ""}Escribe cuántos pesos costó 1 dólar, por ejemplo 3.950.</p>}
    </section>
  );

  return (
    <div className="grid grid-cols-1 gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:pb-0">
      <div className="grid grid-cols-1 gap-6">
        {missingFx && fxCard}
        <section className={cardCls}>
          <h2 className={`mb-4 ${titleCls}`}>Factura</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>Número de factura<input value={d.reference} maxLength={60} onChange={(e) => set({ reference: e.target.value })} placeholder="Ej: DLJ-1202" className={inputCls} /></label>
            <label className={labelCls}>Fecha de la compra
              {/* El selector del navegador puede mostrar mes/día (formato de EE. UU.): encima se ve la fecha en español; al tocarlo se edita normal. */}
              <span className="relative block">
                <input type="date" lang="es" value={d.purchased_at} onChange={(e) => set({ purchased_at: e.target.value })} className={`peer ${inputCls} ${longDate(d.purchased_at) ? "text-transparent focus:text-ink" : ""}`} />
                {longDate(d.purchased_at) && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[15px] font-normal text-ink peer-focus:hidden">{longDate(d.purchased_at)}</span>}
              </span>
            </label>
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
            <label className={`${labelCls} sm:col-span-2`}><span>Notas <span className={helpCls}>(opcional)</span></span><textarea value={d.notes} maxLength={1000} rows={4} onChange={(e) => set({ notes: e.target.value })} className={`${inputCls} h-auto py-2`} /></label>
          </div>
        </section>
        {!missingFx && needsFx && fxCard}

        <section className={cardCls} style={{ animationDelay: "120ms" }}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className={titleCls}>Lo que compraste ({d.lines.length})</h2>
            <span className="text-[13px] text-ink-2 tabular">{money(subtotal, d.currency)}</span>
          </div>
          {d.lines.length === 0 && <p className="mb-3 text-[14px] text-ink-2">Agrega cada pieza o material de la factura con su cantidad y precio por unidad.</p>}
          {missingFx && d.lines.length > 0 && <p className="mb-3 text-[13px] text-ink-2">El costo final por unidad en dólares aparece cuando escribas la tasa.</p>}
          {d.lines.length > 8 && (
            <div className="mb-3 grid gap-2">
              <label className="relative block">
                <span className="sr-only">Buscar en la factura</span>
                <Search aria-hidden="true" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en la factura" className={`${inputCls} pl-9`} />
              </label>
              {(["product", "material", "unassigned"] as const).some((k) => counts[k] > 0 && counts[k] < counts.all) && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar líneas">
                {([["all", "Todas"], ["product", "Piezas"], ["material", "Materiales"], ["unassigned", "Sin elegir"]] as const).filter(([k]) => k === "all" || (counts[k] > 0 && counts[k] < counts.all)).map(([k, t]) => (
                  <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                    className={`press inline-flex h-10 items-center rounded-full border px-3 text-[13px] ${filter === k ? "border-ink bg-ink font-semibold text-on-dark" : "border-line bg-surface"}`}>
                    {t} <span className="ml-1 tabular opacity-70">{counts[k]}</span>
                  </button>
                ))}
              </div>
              )}
            </div>
          )}
          <ul className="grid grid-cols-1 divide-y divide-line border-y border-line">
            {listed.map(({ l, i }) => {
              const u = unitUsd(i);
              const amount = parse(l.unit_amount, isCop);
              const opts = l.kind === "product" ? variants : materials;
              if (editing !== i) return (
                <li key={i}>
                  <button type="button" onClick={() => setEditing(i)} aria-label={`Editar: ${l.description || label.get(l.ref_id) || "línea sin elegir"}`}
                    className="press flex min-h-14 w-full items-center gap-3 py-2 text-left hover:bg-ivory">
                    <span className="min-w-0 flex-1">
                      <span className={`line-clamp-2 text-[14px] font-semibold ${l.ref_id ? "" : "text-gold-deep"}`}>{l.description || label.get(l.ref_id) || "Sin elegir"}{!l.ref_id && l.description ? " · sin pieza" : ""}</span>
                      <span className="block text-[13px] text-ink-2 tabular">{l.quantity || "0"} × {amount != null ? money(amount, d.currency) : "—"}{l.kind === "material" ? " · material" : ""}</span>
                    </span>
                    {u != null && <span className="shrink-0 text-right text-[14px] font-semibold tabular">{usd(u)}</span>}
                    <PencilLine aria-hidden="true" size={15} className="shrink-0 text-ink-3" />
                  </button>
                </li>
              );
              return (
                <li key={i} className="fade-in my-2 grid gap-3 rounded-[4px] border border-ink/30 bg-ivory p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_44px] items-end gap-2">
                    <label className={labelCls}>Tipo
                      <select value={l.kind} onChange={(e) => setLine(i, { kind: e.target.value as Line["kind"], ref_id: "" })} className={inputCls}>
                        <option value="product">Pieza</option><option value="material">Material</option>
                      </select>
                    </label>
                    <button type="button" aria-label={`Quitar línea ${i + 1}`} onClick={() => removeLine(i)} className="press grid size-11 place-items-center rounded-full border border-line text-ink-2"><X aria-hidden="true" size={16} /></button>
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
                    <p className="text-[13px] text-ink-2">Costo final por unidad: <strong className="tabular text-ink">{u != null ? usd(u) : "—"}</strong>{u == null && missingFx ? " (falta la tasa)" : ""}</p>
                    <button type="button" onClick={() => setEditing(null)} className={btnQuiet}>Listo</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {hiddenCount > 0 && (
            <button type="button" onClick={() => setShown((n) => n + 20)} className={`${btnQuiet} mt-2 w-full`}>
              Ver más líneas ({hiddenCount} más)
            </button>
          )}
          {d.lines.length > 0 && visible.length === 0 && <p className="py-3 text-[14px] text-ink-2">Ninguna línea coincide. <button type="button" onClick={() => { setQ(""); setFilter("all"); }} className="font-semibold text-ink underline underline-offset-4">Ver todas</button></p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => addLine("product")} className={btnQuiet}><Plus aria-hidden="true" size={15} />Agregar pieza</button>
            <button type="button" onClick={() => addLine("material")} className={btnQuiet}><Plus aria-hidden="true" size={15} />Agregar material</button>
          </div>
        </section>

        <section className={cardCls} style={{ animationDelay: "180ms" }}>
          <h2 className={titleCls}>Gastos para traerla</h2>
          <p className={`mb-3 mt-1 ${helpCls}`}>Envío, comisión del giro, aduana… Se reparten entre las piezas para que su costo sea el real.</p>
          <ul className="grid grid-cols-1 gap-3">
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
                <button type="button" aria-label={`Quitar gasto ${i + 1}`} onClick={() => removeCharge(i)} className="press grid size-11 place-items-center rounded-full border border-line text-ink-2 max-sm:col-start-3 max-sm:row-start-1"><X aria-hidden="true" size={16} /></button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => set({ charges: [...d.charges, { kind: "shipping", description: "", currency: "USD", amount: "" }] })} className={`${btnQuiet} mt-3`}><Plus aria-hidden="true" size={15} />Agregar gasto</button>
          {d.charges.length > 0 && (
            <fieldset className="mt-4 grid gap-2">
              <legend className="mb-1 text-[13px] font-medium text-ink-2">Cómo repartir los gastos</legend>
              {(["value", "units"] as const).map((m) => (
                <label key={m} className="flex min-h-11 items-start gap-3 text-[14px]">
                  <input type="radio" name="alloc" checked={d.allocation_method === m} onChange={() => set({ allocation_method: m })} className="mt-1 size-4 accent-[var(--color-ink)]" />
                  <span>{m === "value" ? <><strong>Por valor</strong> — la pieza más cara carga más gasto (recomendado)</> : <><strong>Por unidades</strong> — todas cargan lo mismo</>}</span>
                </label>
              ))}
            </fieldset>
          )}
        </section>
      </div>

      <aside className="rise filete-doble grid gap-4 rounded-[4px] border border-line bg-surface p-6! lg:sticky lg:top-4" style={{ animationDelay: "120ms" }} aria-label="Totales">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[14px]">
          <dt className="text-ink-2">Mercancía</dt><dd className="text-right tabular">{money(subtotal, d.currency)}</dd>
          <dt className="text-ink-2">Gastos</dt><dd className="text-right tabular">{d.charges.length === 0 ? "Sin gastos" : chargesUsd != null ? usd(chargesUsd) : "falta la tasa"}</dd>
          <dt className="text-ink-2">Unidades</dt><dd className="text-right tabular">{units.toLocaleString("es-CO")}</dd>
          <div className="col-span-2 mt-1 grid grid-cols-subgrid items-baseline border-t border-line pt-2">
            <dt className="font-semibold">Total en dólares</dt>
            <dd className={`text-right font-semibold leading-none tabular ${totalUsd != null ? "text-[20px]" : "text-[14px] text-gold-deep"}`}>{totalUsd != null ? usd(totalUsd) : "falta la tasa"}</dd>
          </div>
        </dl>
        <div className="grid gap-2 max-lg:hidden">
          {missingFx ? (
            <>
              <button type="button" onClick={goToFx} className={btnPrimary}>Escribir la tasa</button>
              <p className="text-[13px] text-ink-2">Con la tasa podrás confirmar la compra.</p>
            </>
          ) : confirmBtn()}
          <button type="button" disabled={pending} onClick={() => save()} className={btnSecondary}>Guardar borrador</button>
        </div>
        {d.id && <button type="button" disabled={pending} onClick={() => setAsking("delete")} className="press h-11 w-fit text-[14px] text-danger underline underline-offset-4">Eliminar borrador</button>}
        {msg ? <StatusText ok={msg.ok}>{msg.text}</StatusText> : dirty && <span className="text-[13px] text-gold-deep max-lg:hidden">Cambios sin guardar</span>}
        <p className={helpCls}>Confirmar congela los costos: así tus ganancias pasadas nunca cambian solas.</p>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-surface px-4 pt-3 lg:hidden" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <div className="min-w-0 flex-1">
          {msg ? (
            <p role={msg.ok ? "status" : "alert"} className={`fade-in line-clamp-2 text-[12px] font-semibold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>
          ) : (
            <p className={`flex items-center gap-1.5 whitespace-nowrap text-[12px] ${dirty ? "text-gold-deep" : "text-ink-2"}`}>{dirty && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-gold-deep" />}{dirty ? "Sin guardar" : totalUsd != null ? "Total en dólares" : `Mercancía (${d.currency})`}</p>
          )}
          <p className="truncate text-[17px] font-semibold leading-tight tabular">{totalUsd != null ? usd(totalUsd) : money(subtotal, d.currency)}</p>
        </div>
        {dirty
          ? <button type="button" disabled={pending} onClick={() => save()} className={btnPrimary}>{pending && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Guardar</button>
          : missingFx
            ? <button type="button" onClick={goToFx} className={btnPrimary}>Escribir la tasa</button>
            : confirmBtn()}
      </div>

      {removed && (
        <div role="status" className="fade-in fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-[420px] items-center justify-between gap-3 rounded-[4px] bg-ink px-4 py-3 text-[14px] text-on-dark lg:bottom-6">
          <span className="min-w-0 truncate">{removed.kind === "line" ? "Línea quitada" : "Gasto quitado"}</span>
          <button type="button" onClick={undoRemove} className="press h-11 shrink-0 font-semibold underline underline-offset-4">Deshacer</button>
        </div>
      )}

      <dialog ref={dialog} onClose={() => setAsking(null)} aria-labelledby="pe-dlg-title"
        className="sheet fade-in m-auto w-[min(440px,calc(100%-32px))] rounded-[4px] border border-line bg-surface p-6 text-ink">
        {asking === "confirm" ? (
          <>
            <h2 id="pe-dlg-title" className="font-display text-[28px] leading-tight">¿Confirmar la compra {d.reference}?</h2>
            <p className="mt-2 text-[15px] text-ink-2">El costo de {d.lines.length} {d.lines.length === 1 ? "línea" : "líneas"} queda fijo{totalUsd != null ? <> (total <strong className="tabular text-ink">{usd(totalUsd)}</strong>)</> : null} y la compra ya no se podrá editar. Si luego ves un error, lo corriges con una corrección que queda en el historial.</p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setAsking(null)} className={btnSecondary}>Volver</button>
              <button type="button" onClick={doConfirm} className={btnPrimary}><Lock aria-hidden="true" size={15} />Sí, confirmar</button>
            </div>
          </>
        ) : asking === "delete" ? (
          <>
            <h2 id="pe-dlg-title" className="font-display text-[28px] leading-tight">¿Eliminar este borrador?</h2>
            <p className="mt-2 text-[15px] text-ink-2">Se borra la compra {d.reference} con {d.lines.length === 1 ? "su única línea" : `sus ${d.lines.length} líneas`}. No cambia ningún costo ya registrado.</p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setAsking(null)} className={btnSecondary}>Volver</button>
              <button type="button" onClick={doDelete} className={btnDanger}>Sí, eliminar</button>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
