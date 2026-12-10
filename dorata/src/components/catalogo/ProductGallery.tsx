"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useVariant } from "./VariantContext";
import type { ImageRef } from "@/server/types";

type Labels = { photos: string; prev: string; next: string; zoom: string; close: string; photoN: string; zoomHint: string };

const photoN = (tpl: string, n: number, total: number) => tpl.replace("{n}", String(n)).replace("{total}", String(total));
const behavior = (): ScrollBehavior =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/**
 * Galería de la ficha: foto grande (completa, sin recortar: object-contain), miniaturas debajo,
 * flechas, deslizar con el dedo (scroll-snap nativo), indicador "2 / 5" y vista ampliada con zoom.
 */
export function ProductGallery({ images: all, labels }: { images: ImageRef[]; labels: Labels }) {
  const { selected } = useVariant();
  // Fotos de la variante elegida (p. ej. la talla) + las generales; si la variante no tiene fotos propias, se ven todas.
  const images = useMemo(() => {
    const own = all.filter((i) => !i.variantId || i.variantId === selected.id);
    return own.length ? own : all;
  }, [all, selected.id]);
  const rail = useRef<HTMLUListElement>(null);
  const thumbs = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState(false);
  const total = images.length;
  const many = total > 1;
  const altFor = (img: ImageRef) => (selected.title && total ? `${img.alt} · ${selected.title}` : img.alt);

  const goTo = useCallback((i: number) => {
    const el = rail.current;
    if (!el) return;
    const n = (i + total) % total;
    el.scrollTo({ left: n * el.clientWidth, behavior: behavior() });
    setCurrent(n);
  }, [total]);

  const onScroll = () => {
    const el = rail.current;
    if (el && el.clientWidth) setCurrent(Math.min(total - 1, Math.round(el.scrollLeft / el.clientWidth)));
  };

  // Al cambiar de variante se vuelve a la primera foto.
  useEffect(() => {
    setCurrent(0);
    if (rail.current) rail.current.scrollLeft = 0;
  }, [selected.id]);

  // La miniatura activa siempre queda a la vista.
  useEffect(() => {
    const t = thumbs.current?.children[current] as HTMLElement | undefined;
    t?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: behavior() });
  }, [current]);

  const onKey = (e: KeyboardEvent) => {
    if (!many) return;
    if (e.key === "ArrowRight") { e.preventDefault(); goTo(current + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(current - 1); }
  };

  const arrow = "press absolute top-1/2 z-[2] grid size-11 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface/90 text-ink shadow-sm backdrop-blur-[2px] hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  return (
    <div role="region" aria-roledescription="carrusel" aria-label={labels.photos} onKeyDown={onKey}>
      <div className="relative bg-surface md:overflow-hidden md:rounded-[16px] md:border md:border-line">
        <ul ref={rail} onScroll={onScroll} className="rail !gap-0 !px-0" aria-live="polite">
          {images.map((img, i) => (
            <li key={`${selected.id}-${i}`} className="w-full" aria-roledescription="foto" aria-label={photoN(labels.photoN, i + 1, total)} aria-hidden={i !== current}>
              <button type="button" onClick={() => { setCurrent(i); setOpen(true); }} disabled={!img.url}
                className="relative block aspect-[4/3] w-full cursor-zoom-in md:aspect-square bg-surface disabled:cursor-default" aria-label={`${labels.zoom}: ${altFor(img)}`} tabIndex={i === current ? 0 : -1}>
                {img.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- variantes ya optimizadas al subir
                  <img src={img.url} alt={altFor(img)} className="absolute inset-0 h-full w-full object-contain" draggable={false}
                    loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} decoding="async" />
                ) : (
                  <span aria-hidden="true" className="absolute inset-0 grid place-items-center bg-pink-soft font-display text-[15px] text-ink-3">MAXLO</span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {many && (
          <>
            <button type="button" onClick={() => goTo(current - 1)} aria-label={labels.prev} className={`${arrow} left-3`}><ChevronLeft aria-hidden="true" className="size-5" /></button>
            <button type="button" onClick={() => goTo(current + 1)} aria-label={labels.next} className={`${arrow} right-3`}><ChevronRight aria-hidden="true" className="size-5" /></button>
            <p className="tabular pointer-events-none absolute bottom-3 right-3 z-[2] rounded-full bg-ink/80 px-3 py-1 text-[12px] font-semibold text-on-ink" aria-hidden="true">
              {current + 1} / {total}
            </p>
          </>
        )}
        {images[current]?.url && (
          <button type="button" onClick={() => setOpen(true)} aria-label={labels.zoom}
            className={`press absolute bottom-3 z-[2] grid size-11 place-items-center rounded-full border border-line bg-surface/90 text-ink ${many ? "left-3" : "right-3"}`}>
            <Expand aria-hidden="true" className="size-[18px]" />
          </button>
        )}
      </div>

      {many && (
        <ul ref={thumbs} className="rail mt-3 !gap-2 max-md:!hidden md:!px-0" aria-label={labels.photos}>
          {images.map((img, i) => (
            <li key={`t-${selected.id}-${i}`}>
              <button type="button" onClick={() => goTo(i)} aria-label={photoN(labels.photoN, i + 1, total)} aria-current={i === current}
                className={`press relative block size-16 overflow-hidden rounded-[8px] border bg-surface transition-[border-color,opacity] duration-200 md:size-[72px] ${i === current ? "border-2 border-ink opacity-100" : "border-line opacity-70 hover:opacity-100"}`}>
                {img.url && (
                  // eslint-disable-next-line @next/next/no-img-element -- miniatura ya optimizada
                  <img src={img.thumb ?? img.url} alt="" className="absolute inset-0 h-full w-full object-contain" loading="lazy" decoding="async" draggable={false} />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && <Lightbox images={images} start={current} labels={labels} altFor={altFor} onClose={(i) => { setOpen(false); goTo(i); }} />}
    </div>
  );
}

function Lightbox({ images, start, labels, altFor, onClose }: {
  images: ImageRef[]; start: number; labels: Labels; altFor: (i: ImageRef) => string; onClose: (index: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(start);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const total = images.length;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    d.showModal();
    const el = rail.current;
    if (el) el.scrollLeft = start * el.clientWidth;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [start]);

  const goTo = (i: number) => {
    const el = rail.current;
    if (!el) return;
    const n = (i + total) % total;
    setZoom(null);
    el.scrollTo({ left: n * el.clientWidth, behavior: behavior() });
    setCurrent(n);
  };
  const onScroll = () => {
    const el = rail.current;
    if (el && el.clientWidth) { const n = Math.min(total - 1, Math.round(el.scrollLeft / el.clientWidth)); if (n !== current) { setCurrent(n); setZoom(null); } }
  };
  const origin = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };
  const onKey = (e: KeyboardEvent) => {
    if (total < 2) return;
    if (e.key === "ArrowRight") { e.preventDefault(); goTo(current + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(current - 1); }
  };
  const btn = "press grid size-11 place-items-center rounded-full border border-line bg-surface text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  return (
    <dialog ref={dialog} onClose={() => onClose(current)} onKeyDown={onKey} aria-label={labels.photos}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-surface p-0 text-ink backdrop:bg-ink/60">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="tabular text-[14px] font-semibold" aria-live="polite">{photoN(labels.photoN, current + 1, total)}</p>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={labels.close} className={btn} autoFocus>
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <div className="relative min-h-0 flex-1">
          <ul ref={rail} onScroll={onScroll} className={`rail h-full !gap-0 !px-0 ${zoom ? "!overflow-hidden" : ""}`}>
            {images.map((img, i) => (
              <li key={i} className="relative h-full w-full overflow-hidden" aria-hidden={i !== current}>
                {img.url && (
                  // eslint-disable-next-line @next/next/no-img-element -- foto grande ya optimizada (1600 px)
                  <img src={img.url} alt={altFor(img)} draggable={false} decoding="async" loading={Math.abs(i - start) <= 1 ? "eager" : "lazy"}
                    onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY }; }}
                    onPointerUp={(e) => {
                      const d = down.current; down.current = null;
                      // Solo un toque (no un deslizamiento) acerca o aleja.
                      if (i === current && d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) setZoom(zoom ? null : origin(e));
                    }}
                    onPointerMove={(e) => { if (zoom && e.pointerType === "mouse") setZoom(origin(e)); }}
                    className={`absolute inset-0 h-full w-full select-none object-contain transition-transform duration-300 [transition-timing-function:cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none ${zoom && i === current ? "cursor-zoom-out" : "cursor-zoom-in"}`}
                    style={zoom && i === current ? { transform: "scale(2.2)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined} />
                )}
              </li>
            ))}
          </ul>
          {total > 1 && (
            <>
              <button type="button" onClick={() => goTo(current - 1)} aria-label={labels.prev} className={`${btn} absolute left-3 top-1/2 -translate-y-1/2`}><ChevronLeft aria-hidden="true" className="size-5" /></button>
              <button type="button" onClick={() => goTo(current + 1)} aria-label={labels.next} className={`${btn} absolute right-3 top-1/2 -translate-y-1/2`}><ChevronRight aria-hidden="true" className="size-5" /></button>
            </>
          )}
        </div>
        <p className="px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-2 text-center text-[13px] text-ink-2">{labels.zoomHint}</p>
      </div>
    </dialog>
  );
}
