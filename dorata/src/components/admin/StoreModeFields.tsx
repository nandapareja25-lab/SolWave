"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Clock, Lock, X } from "lucide-react";
import { DateTimeField } from "./DateTimeField";
import { helpCls, inputCls, labelCls } from "./ui";

export type ReadinessCheck = { key: string; label: string; ok: boolean };

const MODES = [
  { value: "coming_soon", label: "Muy pronto (retirado)", help: "Retirado por decisión de la dueña: ya no se puede volver a elegir." },
  { value: "catalog", label: "Catálogo", help: "Se ven todas las piezas y precios, pero todavía no se puede comprar." },
  { value: "live", label: "Venta activa", help: "La tienda completa queda abierta y se puede comprar." },
  { value: "maintenance", label: "Mantenimiento", help: "Toda la tienda muestra un aviso de “volvemos en un momento”. Úsalo si necesitas cerrar temporalmente." },
] as const;

/** Dónde se resuelve cada requisito (los que aún no existen lo dicen claramente). */
const FIX: Record<string, { href?: string; note?: string }> = {
  payments: { note: "Pagos con tarjeta (Stripe): se conecta en la fase de pago." },
  email: { note: "Se conecta en la fase de pago (correos)." },
  products: { href: "/admin/productos" },
  pricing: { href: "/admin/productos" },
  shipping: { href: "/admin/configuracion/envios" },
  tax: { note: "Se define en la fase de pago." },
  legal: { href: "/admin/configuracion/legal" },
  business: { href: "#contacto" },
};

/** Modo de la tienda: la apertura es siempre manual y la venta activa exige los requisitos indispensables. */
export function StoreModeFields({ mode, liveAt, maintenance, timezone, readiness }: {
  mode: string; liveAt: string; maintenance: string; timezone: string;
  readiness: { ready: boolean; checks: ReadinessCheck[] } | null;
}) {
  const [m, setM] = useState(mode);
  const ready = readiness?.ready === true;
  const pending = readiness?.checks.filter((c) => !c.ok).length ?? 0;
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="sr-only">Estado</legend>
        {MODES.filter((x) => x.value !== "coming_soon" || mode === "coming_soon").map((x) => {
          const locked = x.value === "live" && !ready && mode !== "live";
          return (
            <label key={x.value} className={`flex gap-3 rounded-[4px] border border-line p-3 transition-colors has-[:checked]:border-ink has-[:checked]:bg-ivory ${locked ? "cursor-not-allowed opacity-80" : "cursor-pointer"}`}>
              <input type="radio" name="store_mode" value={x.value} checked={m === x.value} disabled={locked} onChange={() => setM(x.value)} className="mt-1 accent-[var(--ink)]" />
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-[15px] font-semibold">
                  {x.label}
                  {locked && <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 text-[12px] font-medium text-ink-2"><Lock size={12} aria-hidden="true" />Faltan {pending} {pending === 1 ? "requisito" : "requisitos"}</span>}
                </span>
                <span className="block text-[13px] text-ink-2">{x.help}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      {readiness && (() => {
        const later = readiness.checks.filter((c) => FIX[c.key]?.note);
        const now = readiness.checks.filter((c) => !FIX[c.key]?.note);
        const done = readiness.checks.filter((c) => c.ok).length;
        const row = (c: ReadinessCheck, future: boolean) => (
          <li key={c.key} className="flex items-start gap-2 text-[14px]">
            <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-success/15 text-success" : future ? "bg-line text-ink-2" : "bg-danger/10 text-danger"}`} aria-hidden="true">
              {c.ok ? <Check size={12} strokeWidth={2.5} /> : future ? <Clock size={12} strokeWidth={2.5} /> : <X size={12} strokeWidth={2.5} />}
            </span>
            <span className="min-w-0">
              <span className="sr-only">{c.ok ? "Listo: " : "Pendiente: "}</span>{c.label}
              {!c.ok && FIX[c.key]?.href && <> · <Link href={FIX[c.key]!.href!} className="inline-flex min-h-6 items-center font-semibold underline underline-offset-2">Resolver</Link></>}
              {!c.ok && FIX[c.key]?.note && <span className="block text-[13px] text-ink-2">{FIX[c.key]!.note}</span>}
            </span>
          </li>
        );
        return (
          <div className="rounded-[4px] border border-line bg-ivory p-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[14px] font-semibold">Requisitos para abrir la venta</p>
              <p className="shrink-0 text-[13px] text-ink-2 tabular"><strong className="text-ink">{done}</strong> de {readiness.checks.length} listos</p>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-line" aria-hidden="true"><div className="grow-x h-1.5 rounded-full bg-gold-deep" style={{ width: `${(done / readiness.checks.length) * 100}%` }} /></div>
            <p className="mt-2 text-[13px] text-ink-2">La tienda nunca se abre sola. “Venta activa” se habilita cuando todo esté listo, y lo volvemos a verificar al guardar.</p>
            <p className="mt-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Puedes resolverlo ya</p>
            <ul className="mt-2 grid gap-2">{now.map((c) => row(c, false))}</ul>
            <p className="mt-4 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Llega en la fase de pago</p>
            <ul className="mt-2 grid gap-2">{later.map((c) => row(c, true))}</ul>
          </div>
        );
      })()}

      {m === "catalog" && (
        <div className="fade-in grid gap-1">
          <DateTimeField label="Fecha anunciada del lanzamiento (opcional)" name="live_at" defaultValue={liveAt} timezone={timezone}
            emptyText="Vacío: no se muestra ninguna fecha. La tienda no se abre sola en ningún caso." />
        </div>
      )}
      {m === "maintenance" && (
        <label className={`fade-in ${labelCls}`}>
          Mensaje para tus clientas (opcional)
          <input name="maintenance_message" maxLength={240} defaultValue={maintenance} className={inputCls} placeholder="Ej: Volvemos en unas horas con novedades." />
          <span className={helpCls}>Vacío: se muestra “Volvemos en un momento”.</span>
        </label>
      )}
      {m !== "maintenance" && <input type="hidden" name="maintenance_message" value={maintenance} />}
      <p className="text-[13px] text-ink-2">
        En Mantenimiento, tú puedes ver la tienda completa con tu enlace privado.
      </p>
    </>
  );
}
