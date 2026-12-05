"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useCart, type CartLine } from "./CartProvider";

export type QuickViewData = {
  name: string; href: string; price: string; compare: string | null; imageUrl: string | null; imageAlt: string;
  available: boolean; warranty: string | null; badges: string[];
  /** Solo cuando la venta está abierta y la pieza tiene una única opción. */
  line: Omit<CartLine, "qty"> | null;
};
export type QuickViewLabels = { open: string; close: string; details: string; add: string; added: string; available: string; soldOut: string; noPhoto: string; giftReady: string };

/** Vista rápida: foto grande, precio, disponibilidad y garantía sin salir del listado. Compra rápida solo con pagos habilitados. */
export function QuickView({ data, labels }: { data: QuickViewData; labels: QuickViewLabels }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { add } = useCart();
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    box.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); btn.current?.focus(); };
  }, [open]);

  return (
    <>
      <button ref={btn} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${labels.open}: ${data.name}`}
        className="press absolute bottom-2 right-2 z-[3] grid size-10 place-items-center rounded-full bg-surface/90 text-ink shadow-[0_2px_8px_rgba(17,17,17,.10)] backdrop-blur">
        <Eye aria-hidden="true" size={18} strokeWidth={1.75} />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/40 md:items-center md:p-6" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={data.name}
            className="slide-up relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[20px] bg-surface outline-none md:grid md:max-w-[860px] md:grid-cols-2 md:rounded-[20px]">
            <button type="button" onClick={() => setOpen(false)} aria-label={labels.close} className="press absolute right-2 top-2 z-[2] grid size-11 place-items-center rounded-full bg-surface/90 text-ink">
              <X aria-hidden="true" size={20} />
            </button>
            <div className="relative aspect-square bg-pink-soft md:aspect-auto md:min-h-[420px]">
              {data.imageUrl
                // eslint-disable-next-line @next/next/no-img-element -- variantes ya optimizadas al subir
                ? <img src={data.imageUrl} alt={data.imageAlt} className="absolute inset-0 h-full w-full object-cover" />
                : <span className="absolute inset-0 grid place-items-center text-[13px] font-semibold text-ink-2">{labels.noPhoto}</span>}
            </div>
            <div className="grid content-start gap-3 p-5 pb-[max(20px,env(safe-area-inset-bottom))] md:p-8">
              {data.badges.length > 0 && <p className="flex flex-wrap gap-1.5">{data.badges.map((b) => <span key={b} className="rounded-full bg-pink-soft px-2.5 py-1 text-[12px] font-semibold">{b}</span>)}</p>}
              <h2 className="font-display text-[22px] leading-[1.25]">{data.name}</h2>
              <p className="tabular text-[20px] font-extrabold">{data.price}{data.compare && <s className="ml-2 text-[15px] font-normal text-ink-3">{data.compare}</s>}</p>
              <p className={`flex items-center gap-1.5 text-[14px] font-semibold ${data.available ? "text-success" : "text-ink-2"}`}>
                <span aria-hidden="true" className={`size-2 rounded-full ${data.available ? "bg-success" : "bg-ink-3"}`} />{data.available ? labels.available : labels.soldOut}
              </p>
              {data.warranty && <p className="text-[14px] text-ink-2">{data.warranty}</p>}
              <p className="text-[14px] text-ink-2">{labels.giftReady}</p>
              <div className="mt-2 grid gap-2">
                {data.line && data.available && (
                  <button type="button" onClick={() => { add(data.line!); setDone(true); setTimeout(() => setDone(false), 1400); }}
                    className="press flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-bold text-on-ink">
                    {done && <Check aria-hidden="true" size={18} />}{done ? labels.added : labels.add}
                  </button>
                )}
                <Link href={data.href} onClick={() => setOpen(false)} className="press flex h-12 items-center justify-center rounded-full border-[1.5px] border-ink text-[15px] font-bold text-ink hover:bg-pink-soft">
                  {labels.details}
                </Link>
              </div>
            </div>
          </div>
        </div>, document.body)}
    </>
  );
}
