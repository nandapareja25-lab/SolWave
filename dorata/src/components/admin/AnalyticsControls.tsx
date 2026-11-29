"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

type Opt = { key: string; label: string };
const href = (p: string, o: number) => `/admin/analitica?p=${p}${o ? `&o=${o}` : ""}`;

/** Ícono que se cambia por "cargando" mientras el enlace tocado está navegando. */
const PendingCtx = createContext<(v: boolean) => void>(() => {});

function Pending({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  const report = useContext(PendingCtx);
  useEffect(() => { report(pending); }, [pending, report]);
  return pending ? <Loader2 size={18} aria-label="Cargando" className="animate-spin motion-reduce:animate-none" /> : <>{children}</>;
}

/** Selector de período con fechas reales y ← →. El botón tocado muestra que está cargando. */
export function PeriodNav({ options, active, offset, label, isCurrent, children }: {
  options: Opt[]; active: string; offset: number; label: string; isCurrent: boolean; children: React.ReactNode;
}) {
  const [pending, setPending] = useState(false);
  return (
    <PendingCtx.Provider value={setPending}>
      <nav aria-label="Período" className="rise mb-4 grid gap-3">
        <div className="grid grid-cols-4 gap-2 sm:flex">
          {options.map((k) => (
            <Link key={k.key} href={href(k.key, 0)} scroll={false} aria-current={k.key === active ? "page" : undefined}
              className={`press inline-flex h-11 items-center justify-center rounded-full border px-2 text-[14px] sm:px-5 ${k.key === active ? "border-ink bg-ink font-semibold text-on-dark" : "border-line bg-surface text-ink"}`}>
              <Pending>{k.label}</Pending>
            </Link>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 rounded-[4px] border border-line bg-surface p-1">
          <Link href={href(active, offset + 1)} scroll={false} aria-label="Período anterior" className="press grid size-11 place-items-center rounded-full text-ink hover:bg-ivory">
            <Pending><ChevronLeft size={20} aria-hidden="true" /></Pending>
          </Link>
          <div className="min-w-0 text-center">
            <p className="truncate text-[14px] font-semibold tabular" aria-live="polite">{label}</p>
            {!isCurrent && (
              <Link href={href(active, 0)} scroll={false} className="inline-flex min-h-11 items-center px-2 text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
                <Pending>Volver a hoy</Pending>
              </Link>
            )}
          </div>
          {isCurrent
            ? <span aria-hidden="true" className="grid size-11 place-items-center text-ink-3/25"><ChevronRight size={20} /></span>
            : <Link href={href(active, offset - 1)} scroll={false} aria-label="Período siguiente" className="press grid size-11 place-items-center rounded-full text-ink hover:bg-ivory">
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
      className="press mt-4 inline-flex h-11 items-center gap-2 rounded-full border border-ink px-5 text-[14px] font-semibold disabled:opacity-60">
      {pending && <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
      {pending ? "Intentando…" : "Volver a intentar"}
    </button>
  );
}
