"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useVariant } from "./VariantContext";
import { Check, Gift, Minus, Plus, ShoppingBag } from "lucide-react";
import { formatUSD } from "@/lib/money";
import { MAX_QTY, useCart } from "@/components/tienda/CartProvider";
import type { ImageRef, StoreAddon } from "@/server/types";

type Labels = Record<"variant" | "soldOutShort" | "quantity" | "decrease" | "increase" | "addToCart" | "added" | "soldOut" | "lowStock" | "notForSale" | "giftAdd" | "giftLater" | "giftSoldOut", string>;

export function AddToCart({ product, labels, canSell, giftBag = null }: {
  product: { slug: string; categorySlug: string; name: string; image: ImageRef; hasWarranty: boolean };
  labels: Labels;
  /** Solo en "venta activa" con el pago verificado. En catálogo se ve la pieza, pero no se compra. */
  canSell: boolean;
  /** Bolsa de regalo ($2.99): se ofrece en cada ficha; en catálogo solo se informa. */
  giftBag?: StoreAddon | null;
}) {
  const { add, setOpen, giftBags, setGiftBags } = useCart();
  const [gift, setGift] = useState(false);
  const giftAvail = !!giftBag && giftBag.available > 0;
  const { variants, selected: v, select } = useVariant();
  const selected = v.id;
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const many = variants.length > 1;
  const isAvail = (x: { available: boolean }) => !canSell || x.available;
  // En celular, si el botón principal queda fuera de pantalla, aparece una barra fija con precio + «Agregar».
  const mainBtn = useRef<HTMLButtonElement>(null);
  const [showBar, setShowBar] = useState(false);
  useEffect(() => {
    const el = mainBtn.current;
    if (!el) return;
    // El botón cuenta como «visible» solo si queda por encima del aviso de cookies (--cookie-h).
    let frame = 0;
    const check = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const covered = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--cookie-h")) || 0;
      setShowBar(r.top > 0 && r.bottom > window.innerHeight - covered);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const mo = new MutationObserver(schedule);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => { window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); mo.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [canSell]);

  function onAdd() {
    if (!v.available) return;
    if (gift && giftAvail) setGiftBags(giftBags + qty);
    add({ variantId: v.id, productSlug: product.slug, categorySlug: product.categorySlug, name: product.name, variantTitle: many ? v.title : null, priceCents: v.priceCents, image: { ...product.image, tint: v.swatch ?? product.image.tint }, hasWarranty: product.hasWarranty }, qty);
    setAdded(true);
    setGift(false);
    setTimeout(() => { setAdded(false); setOpen(true); }, 500);
  }

  return (
    <div>
      {many && (
        <fieldset>
          <legend className="text-[11px] font-semibold uppercase tracking-[.14em] text-ink-3">{labels.variant}: <span className="normal-case tracking-normal text-ink">{v.title}</span></legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {variants.map((x) => (
              <label key={x.id} className={`press relative flex min-h-10 cursor-pointer items-center gap-2 rounded-[6px] border px-3 text-[13px] transition-colors duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold-deep ${x.id === selected ? "border-pink bg-pink-soft font-semibold text-ink" : "border-line bg-surface text-ink-2 hover:border-ink-3 hover:text-ink"} ${!isAvail(x) ? "cursor-not-allowed text-ink-3 opacity-70" : ""}`}>
                <input type="radio" name="variant" value={x.id} checked={x.id === selected} disabled={!isAvail(x)} onChange={() => { select(x.id); setQty(1); }} className="sr-only" />
                {x.swatch && <span aria-hidden="true" className="size-4 rounded-full ring-1 ring-line" style={{ backgroundColor: x.swatch }} />}
                {x.title}
                {!isAvail(x) && <span className="text-[12px] font-semibold uppercase tracking-[.08em] text-ink-3 no-underline [text-decoration:none]">· {labels.soldOutShort}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <p className="tabular mt-6 text-[24px] font-extrabold">
        {formatUSD(v.priceCents)}
        {v.compareAtCents && <s className="ml-2 text-[15px] font-normal text-ink-3">{formatUSD(v.compareAtCents)}</s>}
      </p>
      {canSell && v.available && v.lowStock && <p className="mt-1 text-[13px] font-semibold text-warning">{labels.lowStock}</p>}

      {giftBag && (
        <label className={`mt-4 flex items-start gap-3 rounded-[8px] border p-3 transition-colors duration-150 ${canSell && giftAvail ? "cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold-deep" : ""} ${gift ? "border-pink bg-pink-soft" : "border-line bg-surface"}`}>
          {canSell && giftAvail
            ? <input type="checkbox" checked={gift} onChange={(e) => setGift(e.target.checked)} className="mt-0.5 size-[18px] shrink-0 accent-[var(--pink)]" />
            : <Gift aria-hidden="true" size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-gold" />}
          <span className="min-w-0 text-[13px] leading-[1.45]">
            <span className="flex flex-wrap items-baseline justify-between gap-x-2 font-semibold text-ink">
              <span>{labels.giftAdd}</span><span className="tabular">+{formatUSD(giftBag.priceCents)}</span>
            </span>
            <span className="mt-0.5 block text-ink-2">{giftBag.description}</span>
            {!canSell && <span className="mt-1 block text-[12px] text-ink-3">{labels.giftLater}</span>}
            {canSell && !giftAvail && <span className="mt-1 block text-[12px] text-ink-3">{labels.giftSoldOut}</span>}
          </span>
        </label>
      )}

      {!canSell ? (
        <p className="mt-4 text-[14px] leading-[1.5] text-ink-2">{labels.notForSale}</p>
      ) : (
      <div className="mt-4 flex gap-2">
        <div className="flex items-center rounded-[8px] border border-line bg-surface" role="group" aria-label={labels.quantity}>
          <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1 || !v.available} aria-label={labels.decrease} className="press grid h-12 w-10 place-items-center text-ink-2 disabled:opacity-40"><Minus aria-hidden="true" size={16} /></button>
          <span className="tabular w-6 text-center text-[15px]" aria-live="polite">{qty}</span>
          <button type="button" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY || !v.available} aria-label={labels.increase} className="press grid h-12 w-10 place-items-center text-ink-2 disabled:opacity-40"><Plus aria-hidden="true" size={16} /></button>
        </div>
        <button ref={mainBtn} type="button" onClick={onAdd} disabled={!v.available}
          className={`press btn-buy flex h-12 flex-1 items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold tracking-[.01em] disabled:cursor-not-allowed ${added ? "shine" : ""}`}>
          {added ? <Check aria-hidden="true" size={18} /> : <ShoppingBag aria-hidden="true" size={18} strokeWidth={1.75} />}
          {!v.available ? labels.soldOut : added ? labels.added : labels.addToCart}
        </button>
      </div>
      )}
      {canSell && showBar && createPortal(
        <div className="slide-up fixed inset-x-0 z-40 flex items-center gap-3 border-t border-line bg-surface px-4 pt-2 shadow-[0_-8px_24px_-16px_rgba(17,17,17,.3)] md:hidden"
          style={{ bottom: "var(--cookie-h, 0px)", paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}>
          <p className="tabular min-w-0 text-[18px] font-extrabold">{formatUSD(v.priceCents)}</p>
          <button type="button" onClick={onAdd} disabled={!v.available}
            className="press btn-buy flex h-12 flex-1 items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold tracking-[.01em] disabled:cursor-not-allowed">
            {added ? <Check aria-hidden="true" size={18} /> : <ShoppingBag aria-hidden="true" size={18} strokeWidth={1.75} />}
            {!v.available ? labels.soldOut : added ? labels.added : labels.addToCart}
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
