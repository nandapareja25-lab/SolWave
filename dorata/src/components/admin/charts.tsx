"use client";

import { useState } from "react";

const clampIndex = (i: number, n: number) => Math.max(0, Math.min(n - 1, i));

/**
 * Gráficos del panel, sin librerías: una serie por gráfico, un solo eje.
 * Tocar o pasar el cursor sobre una barra la selecciona y muestra su valor arriba (funciona igual en celular).
 * Con 7 barras o menos, cada una lleva su valor encima.
 */
export type Point = { label: string; short: string; value: number; display: string; compact: string };

export function BarSeries({ points, empty, ariaLabel, todayIndex }: { points: Point[]; empty: string; ariaLabel: string; todayIndex?: number }) {
  const lastWithData = points.map((p) => p.value > 0).lastIndexOf(true);
  const [sel, setSel] = useState(lastWithData >= 0 ? lastWithData : points.length - 1);
  const [touched, setTouched] = useState(false);
  const pick = (i: number) => { setSel(clampIndex(i, points.length)); setTouched(true); };
  const max = Math.max(0, ...points.map((p) => p.value));
  if (max === 0) return <p className="rounded-[4px] bg-ivory p-4 text-center text-[13px] text-ink-2">{empty}</p>;
  const step = points.length > 14 ? Math.ceil(points.length / 6) : points.length > 7 ? 2 : 1;
  const labels = points.length <= 7;
  const cur = points[sel] ?? points[points.length - 1]!;
  return (
    <figure aria-label={ariaLabel} onKeyDown={(e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const next = clampIndex(sel + (e.key === "ArrowRight" ? 1 : -1), points.length);
        pick(next);
        (e.currentTarget.querySelectorAll("button")[next] as HTMLButtonElement | undefined)?.focus();
      }
    }}>
      <p className="mb-3 text-[13px] text-ink-2" aria-live="polite">{cur.label} · <strong className="font-semibold text-ink tabular">{cur.display}</strong></p>
      <div className={`flex h-28 items-end gap-0.5 border-b border-line lg:h-48 ${labels ? "pt-4" : ""}`}>
        {points.map((p, i) => (
          <button key={i} type="button" aria-label={`${p.label}: ${p.display}`} aria-pressed={i === sel}
            onClick={() => pick(i)} onMouseEnter={() => pick(i)} onFocus={() => setSel(i)}
            className="press group relative flex h-full min-w-0 flex-1 items-end outline-none">
            <span className={`grow-y relative block w-full rounded-t-[4px] transition-colors ${i === sel ? "bg-gold-deep" : "bg-ink-3/45 group-hover:bg-ink-3/70"} group-focus-visible:ring-2 group-focus-visible:ring-ink`}
              style={{ height: p.value > 0 ? `${Math.max(3, (p.value / max) * 100)}%` : "2px", ["--i" as string]: i }}>
              {labels && <span className="absolute inset-x-0 -top-4 text-center text-[12px] leading-none text-ink-2 tabular">{p.compact}</span>}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 text-[12px] text-ink-3" aria-hidden="true">
        {points.map((p, i) => <span key={i} className={`min-w-0 flex-1 truncate text-center tabular ${i === sel ? "font-semibold text-ink" : ""}`}>{i === todayIndex ? "hoy" : i % step === 0 || i === sel ? p.short : ""}</span>)}
      </div>
      {!touched && <p className="mt-2 text-[12px] text-ink-2">Toca una barra para ver ese día.</p>}
    </figure>
  );
}

/** Lista con barras horizontales (fuentes, dispositivos, países, productos). `unit`: [singular, plural]. */
export function BarList({ rows, empty, unit }: { rows: { name: string; value: number; hint?: string }[]; empty: string; unit?: [string, string] }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (rows.length === 0 || max === 0) return <p className="rounded-[4px] bg-ivory p-4 text-center text-[13px] text-ink-2">{empty}</p>;
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <ol className="grid gap-3">
      {rows.map((r, i) => (
        <li key={r.name} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className="min-w-0"><span className="block truncate">{r.name}</span>{r.hint && <span className="block text-[13px] text-ink-2">{r.hint}</span>}</span>
            <span className="shrink-0 tabular text-ink-2"><strong className="font-semibold text-ink">{r.value.toLocaleString("es-US")}</strong>{unit ? ` ${r.value === 1 ? unit[0] : unit[1]}` : ""}{rows.length > 1 ? ` · ${Math.round((r.value / total) * 100)}%` : ""}</span>
          </div>
          <div className="h-2 rounded-[2px] bg-cream" aria-hidden="true">
            <div className={`grow-x h-2 rounded-[2px] bg-ink-3/45`} style={{ width: `${Math.max(2, (r.value / total) * 100)}%`, ["--i" as string]: i }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
