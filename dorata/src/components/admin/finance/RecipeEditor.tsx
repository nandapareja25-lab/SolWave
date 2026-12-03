"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, Plus, X } from "lucide-react";
import { saveRecipe } from "@/app/admin/(panel)/finanzas/actions";
import { StatusText, btnPrimary, btnQuiet, helpCls, inputCls, labelCls } from "../ui";

export type MaterialOption = { id: string; name: string; unit: string; unitCostUsd: number | null };
export type RecipeState = { items: { material_id: string; quantity: string }[]; labor_minutes: string; labor_rate: string; waste_pct: string; adjustment: string; adjustment_note: string };

const UNIT: Record<string, string> = { unidad: "unid.", par: "pares", cm: "cm", m: "m", g: "g" };
const n = (s: string) => { const v = Number(s.replace(",", ".")); return Number.isFinite(v) ? v : 0; };
const money = (v: number) => `$${v.toFixed(2)}`;

/** Receta de una pulsera: qué materiales lleva, cuánto tiempo, desperdicio y ajustes. Muestra el costo mientras escribes. */
export function RecipeEditor({ variantId, materials, initial, defaultRateCents }: {
  variantId: string; materials: MaterialOption[]; initial: RecipeState; defaultRateCents: number | null;
}) {
  const router = useRouter();
  const [r, setR] = useState<RecipeState>(initial.items.length ? initial : { ...initial, items: [{ material_id: "", quantity: "" }] });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const byId = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const set = (patch: Partial<RecipeState>) => { setR((x) => ({ ...x, ...patch })); setMsg(null); };
  const setItem = (i: number, patch: Partial<RecipeState["items"][number]>) => set({ items: r.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });

  const rate = r.labor_rate.trim() ? n(r.labor_rate) : (defaultRateCents ?? 0) / 100;
  const mat = r.items.reduce((s, it) => s + n(it.quantity) * (byId.get(it.material_id)?.unitCostUsd ?? 0), 0);
  const waste = mat * n(r.waste_pct) / 100;
  const labor = n(r.labor_minutes) / 60 * rate;
  const adj = n(r.adjustment);
  const total = Math.max(mat + waste + labor + adj, 0);
  const noCost = r.items.filter((it) => it.material_id && byId.get(it.material_id)?.unitCostUsd == null).map((it) => byId.get(it.material_id)?.name ?? "");

  if (!materials.length) return (
    <p className="text-[14px] text-ink-2">Primero crea los materiales que usas (balines, neopreno, herrajes) en <Link href="/admin/finanzas/materiales" className="font-semibold text-ink underline underline-offset-4">Materiales</Link>; su costo llega al confirmar la compra donde los pagaste.</p>
  );

  return (
    <div className="grid gap-4">
      <ul className="grid gap-2">
        {r.items.map((it, i) => {
          const m = byId.get(it.material_id);
          return (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_88px_44px] items-end gap-2">
              <label className={labelCls}>{i === 0 ? "Material" : <span className="sr-only">Material</span>}
                <select value={it.material_id} onChange={(e) => setItem(i, { material_id: e.target.value })} className={inputCls}>
                  <option value="">Elegir…</option>
                  {materials.map((o) => <option key={o.id} value={o.id}>{o.name}{o.unitCostUsd == null ? " (sin costo)" : ""}</option>)}
                </select>
              </label>
              <label className={labelCls}>{i === 0 ? "Cantidad" : <span className="sr-only">Cantidad</span>}
                <input inputMode="decimal" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} placeholder={m ? UNIT[m.unit] : "0"} className={`${inputCls} tabular`} />
              </label>
              <button type="button" aria-label="Quitar material" onClick={() => set({ items: r.items.length > 1 ? r.items.filter((_, j) => j !== i) : [{ material_id: "", quantity: "" }] })}
                className="press grid size-11 place-items-center rounded-full border border-line text-ink-2"><X aria-hidden="true" size={16} /></button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={() => set({ items: [...r.items, { material_id: "", quantity: "" }] })} className={btnQuiet}><Plus aria-hidden="true" size={15} />Agregar material</button>
      {noCost.length > 0 && <p className="text-[13px] text-gold-deep">Sin costo todavía: {noCost.join(", ")}. Confirma la compra donde los pagaste o corrígelos en Materiales.</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className={labelCls}>Tu tiempo (minutos)<input inputMode="decimal" value={r.labor_minutes} onChange={(e) => set({ labor_minutes: e.target.value })} placeholder="Ej: 20" className={`${inputCls} tabular`} /></label>
        <label className={labelCls}>Valor hora (USD)<input inputMode="decimal" value={r.labor_rate} onChange={(e) => set({ labor_rate: e.target.value })} placeholder={defaultRateCents != null ? (defaultRateCents / 100).toFixed(2) : "Ej: 15"} className={`${inputCls} tabular`} />
          <span className={helpCls}>{defaultRateCents != null ? "Vacío: tu valor de Ajustes" : "Define tu valor en Ajustes"}</span></label>
        <label className={labelCls}>Desperdicio (%)<input inputMode="decimal" value={r.waste_pct} onChange={(e) => set({ waste_pct: e.target.value })} placeholder="Ej: 5" className={`${inputCls} tabular`} /></label>
        <label className={labelCls}>Ajuste (USD, ±)<input inputMode="decimal" value={r.adjustment} onChange={(e) => set({ adjustment: e.target.value })} placeholder="0.00" className={`${inputCls} tabular`} /></label>
        <label className={`${labelCls} col-span-2`}>Motivo del ajuste<input value={r.adjustment_note} maxLength={200} onChange={(e) => set({ adjustment_note: e.target.value })} placeholder="Ej: cierre especial" className={inputCls} /></label>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[4px] bg-ivory p-3 text-[14px]">
        <dt className="text-ink-2">Materiales</dt><dd className="text-right tabular">{money(mat)}</dd>
        <dt className="text-ink-2">Desperdicio</dt><dd className="text-right tabular">{money(waste)}</dd>
        <dt className="text-ink-2">Tu trabajo</dt><dd className="text-right tabular">{money(labor)}</dd>
        {adj !== 0 && <><dt className="text-ink-2">Ajuste</dt><dd className="text-right tabular">{money(adj)}</dd></>}
        <dt className="border-t border-line pt-1 font-semibold">Costo de fabricación</dt><dd className="border-t border-line pt-1 text-right text-[17px] font-semibold tabular">{money(total)}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending || !r.items.some((it) => it.material_id && n(it.quantity) > 0)} className={btnPrimary}
          onClick={() => start(async () => {
            const res = await saveRecipe(variantId, { ...r, items: r.items.filter((it) => it.material_id) });
            setMsg(res ? { ok: res.ok, text: res.message } : null);
            if (res?.ok) router.refresh();
          })}>
          {pending && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Guardar receta y usar este costo
        </button>
        {msg && <StatusText ok={msg.ok}>{msg.text}</StatusText>}
      </div>
    </div>
  );
}
