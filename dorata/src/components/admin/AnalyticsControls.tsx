"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

type Opt = { key: string; label: string };
type Custom = { d1: string; d2: string } | null;
const href = (p: string, o: number, c: Custom = null) =>
  `/admin/analitica?p=${p}${p === "rango" && c ? `&d1=${c.d1}&d2=${c.d2}` : ""}${o ? `&o=${o}` : ""}`;

/** Ícono que se cambia por "cargando" mientras el enlace tocado está navegando. */
const PendingCtx = createContext<(v: boolean) => void>(() => {});

function Pending({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  const report = useContext(PendingCtx);
  useEffect(() => { report(pending); }, [pending, report]);
  return pending ? <Loader2 size={18} aria-label="Cargando" className="animate-spin motion-reduce:animate-none" /> : <>{children}</>;
}

/** Selector de período (Hoy, Ayer, 7 días, 30 días, Fechas) con fechas reales y ← →. */
export function PeriodNav({ options, active, offset, label, isCurrent, custom, today, children }: {
  options: Opt[]; active: string; offset: number; label: string; isCurrent: boolean; custom: Custom; today: string; children: React.ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(active === "rango");
  const [d1, setD1] = useState(custom?.d1 ?? today);
  const [d2, setD2] = useState(custom?.d2 ?? today);
  const router = useRouter();
  const [busy, start] = useTransition();
  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!d1 || !d2 || d2 < d1) return;
    start(() => router.push(href("rango", 0, { d1, d2 }), { scroll: false }));
  };
  const chip = (on: boolean) => `press inline-flex h-11 min-w-0 items-center justify-center rounded-full border px-1 text-[13px] sm:px-5 sm:text-[14px] ${on ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface text-ink"}`;
  return (
    <PendingCtx.Provider value={setPending}>
      <nav aria-label="Período" className="rise mb-4 grid gap-3">
        <div className="grid grid-cols-5 gap-1.5 sm:flex sm:gap-2">
          {options.map((k) => (
            <Link key={k.key} href={href(k.key, 0)} scroll={false} aria-current={k.key === active ? "page" : undefined} className={chip(k.key === active)}>
              <Pending><span className="truncate">{k.label}</span></Pending>
            </Link>
          ))}
          <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={chip(active === "rango")}>
            <span className="truncate">Fechas</span>
          </button>
        </div>
        {open && (
          <form onSubmit={apply} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-end gap-2 rounded-[8px] border border-line bg-surface p-3 sm:flex">
            <label className="grid gap-1 text-[13px] font-semibold text-ink-2">Desde
              <input type="date" required value={d1} max={today} onChange={(e) => setD1(e.target.value)} className="h-11 min-w-0 rounded-[8px] border border-line bg-surface px-2 text-[14px] text-ink" />
            </label>
            <label className="grid gap-1 text-[13px] font-semibold text-ink-2">Hasta
              <input type="date" required value={d2} min={d1} max={today} onChange={(e) => setD2(e.target.value)} className="h-11 min-w-0 rounded-[8px] border border-line bg-surface px-2 text-[14px] text-ink" />
            </label>
            <button type="submit" disabled={busy || !d1 || !d2 || d2 < d1} className="press col-span-2 inline-flex h-11 items-center justify-center gap-2 rounded-[8px] btn-primary px-5 text-[14px] font-semibold disabled:opacity-60">
              {busy && <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}Ver estas fechas
            </button>
          </form>
        )}
        <div className="flex items-center justify-between gap-2 rounded-[4px] border border-line bg-surface p-1">
          <Link href={href(active, offset + 1, custom)} scroll={false} aria-label="Período anterior" className="press grid size-11 place-items-center rounded-full text-ink hover:bg-ivory">
            <Pending><ChevronLeft size={20} aria-hidden="true" /></Pending>
          </Link>
          <div className="min-w-0 text-center">
            <p className="truncate text-[14px] font-semibold tabular" aria-live="polite">{label}</p>
            {offset > 0 && (
              <Link href={href(active, 0, custom)} scroll={false} className="inline-flex min-h-11 items-center px-2 text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
                <Pending>{active === "rango" ? "Volver a las fechas elegidas" : "Volver al período actual"}</Pending>
              </Link>
            )}
          </div>
          {isCurrent || offset === 0
            ? <span aria-hidden="true" className="grid size-11 place-items-center text-ink-3/25"><ChevronRight size={20} /></span>
            : <Link href={href(active, offset - 1, custom)} scroll={false} aria-label="Período siguiente" className="press grid size-11 place-items-center rounded-full text-ink hover:bg-ivory">
                <Pending><ChevronRight size={20} aria-hidden="true" /></Pending>
              </Link>}
        </div>
      </nav>
      <div key={label} aria-busy={pending} className={`fade-in transition-opacity duration-200 ${pending ? "opacity-60" : ""}`}>{children}</div>
    </PendingCtx.Provider>
  );
}

/** Vuelve a pedir los números cada 60 s mientras la pestaña está visible (para "ahora mismo"). */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

/** Reintento suave cuando los números no cargaron. */
export function RetryButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => router.refresh())}
      className="press mt-4 inline-flex h-11 items-center gap-2 rounded-[8px] btn-secondary px-5 text-[14px] font-semibold disabled:opacity-60">
      {pending && <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
      {pending ? "Intentando…" : "Volver a intentar"}
    </button>
  );
}

/**
 * "No contar este dispositivo": guarda una marca en este navegador (maxlo_no_stats) para que las visitas del equipo
 * no entren en ninguna estadística (ni el conteo anónimo ni las visitas con permiso). Hay que activarlo en cada
 * celular o computadora del equipo, y en cada navegador (Safari, Chrome, Instagram…).
 */
export function ExcludeDevice() {
  const [state, setState] = useState<boolean | null>(null);
  useEffect(() => { void import("@/components/tienda/analytics").then((m) => setState(m.statsExcluded())); }, []);
  const toggle = async () => {
    const m = await import("@/components/tienda/analytics");
    m.setStatsExcluded(!m.statsExcluded());
    if (m.statsExcluded()) m.forgetAnalytics();
    setState(m.statsExcluded());
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
      <button type="button" role="switch" aria-checked={state === true} disabled={state === null} onClick={toggle}
        className="press inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-line bg-surface px-3 font-semibold text-ink disabled:opacity-60">
        <span aria-hidden="true" className={`relative h-5 w-9 rounded-full transition-colors ${state ? "bg-ink" : "bg-ink-3/40"}`}>
          <span className={`absolute top-0.5 size-4 rounded-full bg-surface transition-[left] ${state ? "left-[18px]" : "left-0.5"}`} />
        </span>
        No contar este dispositivo
      </button>
      <span>{state ? "Este navegador no suma en las estadísticas." : "Actívalo en cada celular y navegador que uses para revisar la tienda."}</span>
    </div>
  );
}
