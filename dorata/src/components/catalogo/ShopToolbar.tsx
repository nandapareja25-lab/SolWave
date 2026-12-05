"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Link } from "@/i18n/navigation";

export type ToolbarOption = { label: string; href: string; active: boolean };
export type ToolbarGroup = { label: string; options: ToolbarOption[] };
type Labels = { filter: string; sortBy: string; close: string; clear: string; showProducts: string; filters: string };

/** Opción compacta: esquinas apenas redondeadas, borde fino; la activa en rosado suave (nunca fondo negro). */
export const optCls = (active: boolean) =>
  `press inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-[6px] border px-3 text-[13px] transition-colors duration-150 ${active
    ? "border-pink bg-pink-soft font-semibold text-ink"
    : "border-line bg-surface text-ink-2 hover:border-ink-3 hover:text-ink"}`;

/** Menú desplegable "Ordenar por" (sin fondos negros; la opción elegida con check y rosado suave). */
function SortMenu({ sort, label, align = "right" }: { sort: ToolbarOption[]; label: string; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = sort.find((o) => o.active) ?? sort[0];
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent | TouchEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off); document.addEventListener("touchstart", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("touchstart", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative min-w-0">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="true" aria-expanded={open}
        className="press flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-[6px] border border-line bg-surface px-3 text-[13px] text-ink hover:border-ink-3 md:h-9 md:w-auto">
        <span className="min-w-0 truncate"><span className="text-ink-2">{label}:</span> <span className="font-semibold">{current?.label}</span></span>
        <ChevronDown aria-hidden="true" size={15} strokeWidth={1.75} className={`shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className={`absolute top-[calc(100%+4px)] z-30 w-max min-w-full max-w-[min(18rem,calc(100vw-2rem))] overflow-hidden rounded-[8px] border border-line bg-surface py-1 shadow-[0_8px_24px_-12px_rgba(17,17,17,.25)] ${align === "right" ? "right-0" : "left-0"}`}>
          {sort.map((o) => (
            <li key={o.label}>
              <Link href={o.href} scroll={false} onClick={() => setOpen(false)} aria-current={o.active ? "true" : undefined}
                className={`flex min-h-11 items-center justify-between gap-3 px-3 text-[14px] md:min-h-10 md:text-[13px] ${o.active ? "bg-pink-soft font-semibold text-ink" : "text-ink-2 hover:bg-pink-soft/60 hover:text-ink"}`}>
                {o.label}{o.active && <Check aria-hidden="true" size={15} strokeWidth={2} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Barra de la tienda. Computadora: filtros compactos en una fila + "Ordenar por" desplegable.
 * Celular: dos botones ("Filtrar" abre una hoja con los filtros, "Ordenar por" un menú) para ver los productos de inmediato.
 * Todo vive en la URL (se puede compartir y funciona con atrás/adelante).
 */
export function ShopToolbar({ groups, sort, activeCount, clearHref, labels }: {
  groups: ToolbarGroup[]; sort: ToolbarOption[]; activeCount: number; clearHref: string; labels: Labels;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <nav aria-label={labels.filters} className="px-4 pt-4 md:px-4">
      {/* Celular */}
      <div className="grid grid-cols-2 gap-2 md:hidden">
        {groups.length > 0 ? (
          <button type="button" onClick={() => dialog.current?.showModal()}
            className="press flex h-10 min-w-0 items-center justify-center gap-2 rounded-[6px] border border-line bg-surface px-3 text-[13px] font-semibold text-ink">
            <SlidersHorizontal aria-hidden="true" size={15} strokeWidth={1.75} />{labels.filter}
            {activeCount > 0 && <span className="tabular grid size-5 place-items-center rounded-full bg-pink text-[11px] font-bold">{activeCount}</span>}
          </button>
        ) : <span />}
        <SortMenu sort={sort} label={labels.sortBy} />
      </div>

      {/* Computadora */}
      <div className="hidden items-start justify-between gap-6 md:flex">
        <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2">
          {groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-[.14em] text-ink-3">{g.label}</span>
              {g.options.map((o) => (
                <Link key={o.label} href={o.href} scroll={false} aria-current={o.active ? "true" : undefined} className={optCls(o.active)}>{o.label}</Link>
              ))}
            </div>
          ))}
          {activeCount > 0 && <Link href={clearHref} scroll={false} className="text-[13px] text-ink-2 underline decoration-pink decoration-2 underline-offset-4 hover:text-ink">{labels.clear}</Link>}
        </div>
        <div className="shrink-0"><SortMenu sort={sort} label={labels.sortBy} /></div>
      </div>

      {/* Hoja de filtros (celular) */}
      <dialog ref={dialog} aria-label={labels.filter} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
        className="m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-[16px] bg-surface p-0 text-ink backdrop:bg-ink/40 md:hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-[15px] font-semibold">{labels.filter}</p>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={labels.close} className="press grid size-10 place-items-center rounded-[6px] text-ink-2">
            <X aria-hidden="true" size={18} strokeWidth={1.75} />
          </button>
        </div>
        <div className="grid gap-5 overflow-y-auto px-4 py-4">
          {groups.map((g) => (
            <fieldset key={g.label}>
              <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[.14em] text-ink-3">{g.label}</legend>
              <div className="flex flex-wrap gap-2">
                {g.options.map((o) => (
                  <Link key={o.label} href={o.href} scroll={false} aria-current={o.active ? "true" : undefined} className={`${optCls(o.active)} h-10`}>
                    {o.active && <Check aria-hidden="true" size={14} strokeWidth={2} className="mr-1.5" />}{o.label}
                  </Link>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="flex gap-2 border-t border-line px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          {activeCount > 0 && (
            <Link href={clearHref} scroll={false} onClick={() => dialog.current?.close()} className="press flex h-11 flex-1 items-center justify-center rounded-[6px] border border-line text-[14px] font-semibold text-ink">{labels.clear}</Link>
          )}
          <button type="button" onClick={() => dialog.current?.close()} className="press flex h-11 flex-[2] items-center justify-center rounded-[6px] bg-pink text-[14px] font-semibold text-ink">
            {labels.showProducts}
          </button>
        </div>
      </dialog>
    </nav>
  );
}
