"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BadgeCheck, Check, Gift, Loader2, Minus, Plus, ShieldCheck, Tag, Trash2, Lock, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Sheet } from "@/components/ui/Sheet";
import { formatUSD } from "@/lib/money";
import { MAX_QTY, useCart } from "./CartProvider";
import { ProductImage } from "./ProductImage";
import type { StoreAddon, StoreOffer } from "@/server/types";
import { adsEvent, cartIdForCheckout, cents, track, trackAnonStep } from "./analytics";
import { InAppBrowserHint, type InAppLabels } from "./InAppBrowserHint";
import { CartDelivery, type DeliveryConfig, type DeliveryLabels, type DeliveryState } from "./CartDelivery";

export type CartLabels = {
  title: string; close: string; emptyTitle: string; emptyBody: string; emptyCta: string; subtotal: string;
  shippingNote: string; checkout: string; checkoutSoon: string; remove: string; policies: string;
  decrease: string; increase: string; quantity: string;
  removed: string; undo: string; trustCert: string; trustWarranty: string;
  discountLabel: string; couponApply: string; couponApplying: string; couponApplied: string; couponRemove: string; couponLine: string; couponFreeShip: string; couponEmailHint: string; emailLabel: string; emailHelp: string; opening: string; error: string; secureNote: string; previewNote: string;
  giftTitle: string; giftBoxIncluded: string; giftEach: string; giftSoldOut: string; giftLine: string; jewelrySubtotal: string;
  delivery: DeliveryLabels; taxNote: string; estimatedTotal: string;
  inApp: InAppLabels;
  offerEmail: string; offerEmailLabel: string; offerFirst: string; offerAny: string; offerBody: string; offerMin: string; offerUse: string; offerLeft: string;
  recovery: { label: string; help: string; email: string; saved: string; error: string; invalid: string };
};

export function CartDrawer({ labels, checkoutEnabled, preview = false, certificatesReady, packagingNote, giftBag, delivery, offer = null, recovery = false }: { labels: CartLabels; checkoutEnabled: boolean; preview?: boolean; certificatesReady: boolean; packagingNote: string | null; giftBag: StoreAddon | null; delivery: DeliveryConfig | null; offer?: StoreOffer | null; recovery?: boolean }) {
  const { lines, open, setOpen, setQty, remove, subtotalCents, lastRemoved, undoRemove, clearRemoved, giftBags, setGiftBags, count, coupon, couponError, couponBusy, applyCoupon, removeCoupon } = useCart();
  const discountCents = coupon ? Math.min(coupon.amountCents, subtotalCents) : 0;
  const bagMax = giftBag ? Math.min(count * giftBag.maxPerItem, giftBag.available) : 0;
  const bags = giftBag ? Math.min(giftBags, bagMax) : 0;
  const bagsCents = giftBag ? bags * giftBag.priceCents : 0;
  const close = () => setOpen(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  useEffect(() => { if (coupon) setCode(coupon.code); else if (couponError) setCode(couponError.code); }, [coupon, couponError]);
  const [email, setEmail] = useState("");
  const [askEmail, setAskEmail] = useState(false);
  const couponBox = useRef<HTMLDetailsElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  /** Oferta de bienvenida: si pide correo y aún no lo hay, se abre el campo en vez de mostrar un error. */
  function applyOffer(c: string, needsEmail: boolean) {
    setCode(c);
    if (needsEmail && !/^\S+@\S+\.\S+$/.test(email.trim())) {
      setAskEmail(true);
      if (couponBox.current) couponBox.current.open = true;
      setTimeout(() => emailInput.current?.focus(), 50);
      return;
    }
    void applyCoupon(c, email);
  }
  const [ship, setShip] = useState<DeliveryState | null>(null);
  const onDelivery = useCallback((s: DeliveryState) => setShip(s), []);
  // Casilla del código postal pegada al botón de pagar: es lo único que falta para poder pagar.
  const [zipIn, setZipIn] = useState<string | null>(null);
  useEffect(() => { if (zipIn !== null && ship?.zip === zipIn) setZipIn(null); }, [ship?.zip, zipIn]);
  const deliveryOn = !!delivery && checkoutEnabled;
  const canPay = checkoutEnabled && (!deliveryOn || !!ship?.ready);

  // Volvió atrás desde la página de pago (?carrito=1): se reabre el carrito, intacto.
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get("carrito") === "1") {
      setOpen(true);
      u.searchParams.delete("carrito");
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
  }, [setOpen]);
  useEffect(() => { setError(null); }, [lines]);

  async function pay() {
    if (busy || !canPay) return; // sin doble cobro por doble toque
    setBusy(true); setError(null);
    trackAnonStep("reach_checkout"); // tocó "Pagar" (una vez por pestaña en el conteo anónimo)
    track([{ type: "checkout_started", path: location.pathname }]);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: lines.map((l) => ({ variantId: l.variantId, quantity: l.qty })),
          discountCode: coupon?.code ?? (code.trim() || undefined), email: email.trim() || undefined, cartId: cartIdForCheckout() ?? undefined,
          addons: giftBag && bags > 0 ? [{ code: giftBag.code, quantity: bags }] : undefined,
          delivery: deliveryOn && ship ? { mode: ship.mode, zip: ship.mode !== "pickup" && /^\d{5}$/.test(ship.zip) ? ship.zip : undefined } : undefined,
          locale: document.documentElement.lang === "en" ? "en" : "es" }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (res.ok && data.url) { // se queda "abriendo" hasta salir
        const go = () => window.location.assign(data.url!);
        const value = cents(subtotalCents + bagsCents - discountCents);
        if (!adsEvent("begin_checkout", { currency: "USD", value, items: lines.map((l) => ({ item_id: l.variantId, item_name: l.name, price: cents(l.priceCents), quantity: l.qty })) }, go)) go();
        return;
      }
      setError(data.message ?? labels.error);
    } catch {
      setError(labels.error);
    }
    setBusy(false);
  }
  // "Deshacer" visible 5 s tras quitar una pieza
  useEffect(() => {
    if (!lastRemoved) return;
    const id = setTimeout(clearRemoved, 5000);
    return () => clearTimeout(id);
  }, [lastRemoved, clearRemoved]);

  const undoToast = lastRemoved && (
    <div role="status" className="rise mx-4 mb-3 flex items-center justify-between gap-3 rounded-[16px] bg-ink px-4 py-2 text-[14px] text-on-ink">
      <span className="line-clamp-2">{labels.removed.replace("{name}", lastRemoved.line.name)}</span>
      <button type="button" onClick={undoRemove} className="press min-h-11 shrink-0 font-semibold text-on-ink underline decoration-pink decoration-2 underline-offset-4">{labels.undo}</button>
    </div>
  );

  // Parte desplazable: detalle, entrega, cupón y correo. Fija abajo solo queda el total y el botón de pago,
  // así los productos nunca quedan tapados.
  const details = lines.length > 0 && (
    <div className="grid gap-1 border-t border-line px-4 pb-6 pt-4">
      {bags > 0 && (
        <div className="mb-1 grid gap-1 text-[14px] text-ink-2">
          <div className="flex justify-between"><span>{labels.jewelrySubtotal}</span><span className="tabular">{formatUSD(subtotalCents)}</span></div>
          <div className="flex justify-between"><span>{labels.giftLine.replace("{n}", String(bags))}</span><span className="tabular">{formatUSD(bagsCents)}</span></div>
        </div>
      )}
      {deliveryOn && delivery && (
        <CartDelivery config={delivery} labels={labels.delivery} jewelryCents={subtotalCents} discountCents={discountCents} couponFreeShip={!!coupon?.freeShipping} onChange={onDelivery} zipIn={zipIn}
          items={lines.map((l) => ({ variantId: l.variantId, quantity: l.qty }))} />
      )}
      {coupon && discountCents > 0 && (
        <div className="mb-1 flex justify-between text-[14px] text-success">
          <span className="flex items-center gap-1.5"><Tag aria-hidden="true" size={14} />{labels.couponLine.replace("{code}", coupon.code)}</span>
          <span className="tabular">−{formatUSD(discountCents)}</span>
        </div>
      )}
      {checkoutEnabled && <InAppBrowserHint labels={labels.inApp} />}
      {checkoutEnabled && offer && !coupon && !askEmail && (() => {
        const off = offer.percentOff != null ? `${Number(offer.percentOff)}%` : offer.amountOffCents != null ? formatUSD(offer.amountOffCents) : labels.couponFreeShip;
        const left = offer.minSubtotalCents != null ? offer.minSubtotalCents - subtotalCents : 0;
        return (
          <div className="mt-3 rounded-[16px] border border-line bg-pink-soft/40 p-3">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-pink-soft text-ink"><Tag size={16} /></span>
              <p className="min-w-0 flex-1 text-[13px] leading-[1.45] text-ink-2">
                <span className="block text-[14px] font-semibold text-ink">{offer.firstOrderOnly ? labels.offerFirst : labels.offerAny}</span>
                {labels.offerBody.replace("{off}", off).replace("{code}", offer.code)}
                {left > 0 ? ` · ${labels.offerLeft.replace("{left}", formatUSD(left))}` : ""}
              </p>
            </div>
            {left <= 0 && (
              <button type="button" onClick={() => applyOffer(offer.code, offer.firstOrderOnly)} disabled={couponBusy} aria-busy={couponBusy}
                className="press mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border border-ink text-[14px] font-semibold disabled:opacity-50">
                {couponBusy ? <Loader2 aria-hidden="true" size={14} className="animate-spin motion-reduce:animate-none" /> : null}{labels.offerUse.replace("{code}", offer.code)}</button>
            )}
          </div>
        );
      })()}
      {checkoutEnabled && (
        <details ref={couponBox} className="mt-2 text-[14px]" open={!!coupon || !!couponError || askEmail || undefined}>
          <summary className="min-h-11 cursor-pointer content-center font-medium text-ink-2 underline underline-offset-4">{coupon ? labels.couponApplied.replace("{code}", coupon.code) : labels.discountLabel}</summary>
          <div className="grid gap-3 pb-1 pt-2">
            {coupon ? (
              <div className="flex items-center justify-between gap-3 rounded-[16px] border border-line bg-ivory px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-[14px]"><Check aria-hidden="true" size={16} className="shrink-0 text-success" />
                  <span className="min-w-0 truncate"><span className="font-semibold tracking-wide">{coupon.code}</span> · <span className="tabular">−{formatUSD(coupon.amountCents)}</span>{coupon.freeShipping ? ` · ${labels.couponFreeShip}` : ""}</span></span>
                <button type="button" onClick={() => { removeCoupon(); setCode(""); }} className="press inline-flex min-h-11 shrink-0 items-center gap-1 text-[13px] text-ink-2 underline underline-offset-4">
                  <X aria-hidden="true" size={14} />{labels.couponRemove}</button>
              </div>
            ) : (
              <div className="grid gap-1">
                <label htmlFor="cart-coupon" className="sr-only">{labels.discountLabel}</label>
                <div className="flex gap-2">
                  <input id="cart-coupon" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={40} autoCapitalize="characters" autoComplete="off"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyCoupon(code, email); } }}
                    aria-invalid={!!couponError || undefined} aria-describedby={couponError ? "cart-coupon-error" : undefined}
                    className="h-11 min-w-0 flex-1 rounded-[16px] border border-line bg-ivory px-3 text-[15px] uppercase tracking-wide" />
                  <button type="button" onClick={() => void applyCoupon(code, email)} disabled={!code.trim() || couponBusy} aria-busy={couponBusy}
                    className="press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-ink px-4 text-[14px] font-semibold disabled:opacity-50">
                    {couponBusy ? <><Loader2 aria-hidden="true" size={14} className="animate-spin motion-reduce:animate-none" />{labels.couponApplying}</> : labels.couponApply}
                  </button>
                </div>
                {couponError?.message && <p id="cart-coupon-error" role="alert" className="text-[13px] text-danger">{couponError.message}</p>}
              </div>
            )}
            <label className="grid gap-1 text-[13px] font-medium">{askEmail ? labels.offerEmailLabel : labels.emailLabel}
              <input ref={emailInput} value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" maxLength={254}
                className="h-11 rounded-[16px] border border-line bg-ivory px-3 text-[15px]" />
              <span className="font-normal text-ink-3">{couponError?.reason === "DISCOUNT_NEEDS_EMAIL" || askEmail ? labels.offerEmail : labels.emailHelp}</span>
            </label>
          </div>
        </details>
      )}
      {checkoutEnabled && recovery && <RecoveryOptIn labels={labels.recovery} email={email} setEmail={setEmail} />}
      <p className="mt-4 text-center text-[12px] leading-[1.5] text-ink-3">{labels.policies}</p>
    </div>
  );

  const askZip = deliveryOn && ship?.mode === "ship" && !ship.ready && !ship.outside;
  const footer = lines.length > 0 && (
    <div className="border-t border-line bg-surface px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_16px_-12px_rgb(89_74_54/.25)]">
      {deliveryOn && ship?.mode === "ship" && ship.shippingCents != null && (
        <div className="mb-1 flex justify-between text-[14px] text-ink-2">
          <span>{labels.delivery.shippingLine}</span>
          <span className="tabular">{ship.shippingCents === 0 ? labels.delivery.free : formatUSD(ship.shippingCents)}</span>
        </div>
      )}
      <div className="flex items-baseline justify-between">
        <span className="text-[15px]">{deliveryOn && ship?.shippingCents != null ? labels.estimatedTotal : labels.subtotal}</span>
        <span className="tabular text-[20px] font-semibold">{formatUSD(subtotalCents - discountCents + bagsCents + (deliveryOn && ship?.shippingCents != null ? ship.shippingCents : 0))}</span>
      </div>
      {askZip ? (
        <label className="mt-2 grid gap-1 text-[13px] font-semibold text-ink">{labels.delivery.zipNeeded}
          <input value={zipIn ?? ship?.zip ?? ""} onChange={(e) => setZipIn(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" autoComplete="postal-code"
            maxLength={5} pattern="\d{5}" placeholder={labels.delivery.zipLabel}
            className="tabular h-11 rounded-[8px] border-[1.5px] border-ink bg-ivory px-3 text-[15px] font-normal tracking-wider placeholder:tracking-normal placeholder:text-ink-3" />
        </label>
      ) : (
      <p className="mt-1 text-[13px] text-ink-2">{deliveryOn ? (ship?.ready ? labels.taxNote : ship?.outside ? labels.delivery.localBlocked : ship?.short ? labels.delivery.localShortNote : ship?.mode !== "pickup" ? labels.delivery.zipNeeded : labels.taxNote) : labels.shippingNote}</p>
      )}
      {error && <p role="alert" className="mt-3 rounded-[16px] bg-danger/10 px-3 py-2 text-[14px] text-danger">{error}</p>}
      <button type="button" onClick={pay} disabled={!canPay || busy} aria-busy={busy} aria-describedby={checkoutEnabled ? undefined : "checkout-soon"}
        className="press mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-[8px] btn-buy text-[14px] font-semibold disabled:cursor-not-allowed">
        {busy ? <><Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> {labels.opening}</>
              : <><Lock aria-hidden="true" size={16} /> {labels.checkout}</>}
      </button>
      {checkoutEnabled && <p className="mt-2 text-balance text-center text-[12px] text-ink-2">{labels.secureNote}</p>}
      {preview && <p className="mt-2 rounded-[16px] bg-pink-soft px-3 py-2 text-center text-[12px] font-semibold text-ink">{labels.previewNote}</p>}
      {!checkoutEnabled && <p id="checkout-soon" className="mt-2 text-center text-[13px] text-ink-2">{labels.checkoutSoon}</p>}
    </div>
  );

  return (
    <Sheet open={open} onClose={close} side="right" title={labels.title} closeLabel={labels.close} footer={footer || undefined}>
      {undoToast && <div className="pt-3">{undoToast}</div>}
      {lines.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-8 py-12 text-center">
          <div className="grid size-28 place-items-center rounded-full bg-surface">
            <ProductImage image={{ url: null, illustration: "hoops", alt: "" }} className="size-20 rounded-full" />
          </div>
          <p className="mt-6 font-display text-[20px]">{labels.emptyTitle}</p>
          <p className="mt-2 text-[15px] text-ink-2">{labels.emptyBody}</p>
          <Link href="/tienda" onClick={close} className="press mt-6 flex h-11 items-center rounded-[8px] btn-primary px-6 text-[14px] font-semibold">{labels.emptyCta}</Link>
        </div>
      ) : (
        <ul className="divide-y divide-line px-4">
          {lines.map((l) => (
            <li key={l.variantId} className="flex gap-3 py-4">
              <Link href={`/${l.categorySlug}/${l.productSlug}`} onClick={close} className="shrink-0">
                <ProductImage image={l.image} className="size-20 rounded-[16px]" />
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{l.name}</p>
                {l.variantTitle && <p className="text-[13px] text-ink-2">{l.variantTitle}</p>}
                <p className="tabular mt-1 text-[15px] font-semibold">{formatUSD(l.priceCents)}</p>
                <div className="mt-2 flex items-center justify-between">
                  <div className="flex items-center rounded-[6px] border border-line bg-surface" role="group" aria-label={labels.quantity}>
                    <button type="button" onClick={() => setQty(l.variantId, l.qty - 1)} disabled={l.qty <= 1} aria-label={labels.decrease} className="press grid size-11 place-items-center disabled:opacity-40"><Minus aria-hidden="true" size={16} /></button>
                    <span className="tabular w-6 text-center text-[15px]" aria-live="polite">{l.qty}</span>
                    <button type="button" onClick={() => setQty(l.variantId, l.qty + 1)} disabled={l.qty >= MAX_QTY} aria-label={labels.increase} className="press grid size-11 place-items-center disabled:opacity-40"><Plus aria-hidden="true" size={16} /></button>
                  </div>
                  <button type="button" onClick={() => remove(l.variantId)} aria-label={labels.remove.replace("{name}", l.name)} className="press grid size-11 place-items-center text-ink-2 hover:text-danger"><Trash2 aria-hidden="true" size={18} strokeWidth={1.5} /></button>
                </div>
              </div>
            </li>
          ))}
          {giftBag && (
            <li className="py-3">
              {/* Bolsa de regalo compacta: una fila (foto, nombre y precio, cantidad); el detalle se lee en una línea. */}
              <section aria-labelledby="gift-title" className="rounded-[12px] border border-pink bg-pink-soft/60 p-2.5">
                <div className="flex items-center gap-3">
                  {giftBag.imageUrl ? <img src={giftBag.imageUrl} alt="" width={48} height={48} loading="lazy" className="size-12 shrink-0 rounded-[8px] bg-surface object-cover" />
                    : <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-[8px] bg-surface text-gold-deep"><Gift size={22} /></span>}
                  <div className="min-w-0 flex-1">
                    <h3 id="gift-title" className="text-[14px] font-semibold leading-tight">{labels.giftTitle}</h3>
                    <p className="mt-0.5 text-[13px]"><span className="tabular font-semibold">{formatUSD(giftBag.priceCents)}</span> <span className="text-ink-2">{labels.giftEach}</span></p>
                  </div>
                  {bagMax > 0 ? (
                    <div className="flex shrink-0 items-center rounded-[6px] border border-line bg-surface" role="group" aria-label={`${giftBag.name}: ${labels.quantity}`}>
                      <button type="button" onClick={() => setGiftBags(bags - 1)} disabled={bags <= 0} aria-label={`${labels.decrease}: ${giftBag.name}`} className="press grid size-11 place-items-center disabled:opacity-40"><Minus aria-hidden="true" size={16} /></button>
                      <span className="tabular w-5 text-center text-[15px]" aria-live="polite">{bags}</span>
                      <button type="button" onClick={() => setGiftBags(bags + 1)} disabled={bags >= bagMax} aria-label={`${labels.increase}: ${giftBag.name}`} className="press grid size-11 place-items-center disabled:opacity-40"><Plus aria-hidden="true" size={16} /></button>
                    </div>
                  ) : <span className="shrink-0 text-[13px] text-ink-2">{labels.giftSoldOut}</span>}
                </div>
                <p className="mt-1.5 text-[12px] leading-[1.4] text-ink-2">{giftBag.description} {labels.giftBoxIncluded}</p>
              </section>
            </li>
          )}
          <li className="grid gap-2 py-4 text-[13px] leading-[1.45] text-ink-2">
            {certificatesReady && <span className="flex items-start gap-2"><BadgeCheck aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-gold" strokeWidth={1.5} />{labels.trustCert}</span>}
            {packagingNote && <span className="flex items-start gap-2"><Gift aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-gold" strokeWidth={1.5} />{packagingNote}</span>}
            {lines.every((l) => l.hasWarranty) && <span className="flex items-start gap-2"><ShieldCheck aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-gold" strokeWidth={1.5} />{labels.trustWarranty}</span>}
          </li>
        </ul>
      )}
      {details}
    </Sheet>
  );
}

/**
 * Aviso de carrito: casilla DESMARCADA por defecto, voluntaria. Solo aparece cuando la dueña activó los
 * recordatorios (y hay dirección comercial), para no prometer correos que no se envían.
 */
function RecoveryOptIn({ labels, email, setEmail }: { labels: CartLabels["recovery"]; email: string; setEmail: (v: string) => void }) {
  const [on, setOn] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const sent = useRef<string>(""); // último permiso guardado: "cartId|correo|true/false"
  const [touched, setTouched] = useState(false);
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  const save = useCallback(async (consent: boolean, addr: string, retry = true) => {
    const cartId = cartIdForCheckout();
    if (!cartId) { if (retry) setTimeout(() => void save(consent, addr, false), 1500); return; } // el carrito se registra tras ~1 s
    const key = `${cartId}|${addr}|${consent}`;
    if (sent.current === key) return;
    setState("saving");
    try {
      const res = await fetch("/api/cart/contact", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cartId, email: addr, consent, locale: document.documentElement.lang === "en" ? "en" : "es" }) });
      if (!res.ok) throw new Error();
      sent.current = key;
      setState(consent ? "saved" : "idle");
    } catch { setState("error"); }
  }, []);

  // Guarda al marcar con un correo válido (con una pequeña espera mientras escribe); al desmarcar, retira el permiso.
  useEffect(() => {
    const addr = email.trim().toLowerCase();
    if (on && valid) { const id = setTimeout(() => void save(true, addr), 800); return () => clearTimeout(id); }
  }, [on, valid, email, save]);
  // Al desmarcar se retira el permiso con el correo que se guardó (aunque después lo haya borrado o cambiado).
  useEffect(() => {
    if (on || !sent.current.endsWith("|true")) return;
    const saved = sent.current.split("|")[1];
    if (saved) void save(false, saved);
  }, [on, save]);

  return (
    <div className="mt-3 border-t border-line pt-3 text-[14px]">
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); if (!e.target.checked) setState("idle"); }}
          className="mt-0.5 size-5 shrink-0 accent-[var(--ink)]" aria-describedby="recovery-help" />
        <span className="leading-[1.45]">{labels.label}
          <span id="recovery-help" className="mt-1 block text-[12px] leading-[1.5] text-ink-2">{labels.help}</span></span>
      </label>
      {on && (
        <div className="mt-2 grid gap-1 pl-8">
          <label htmlFor="recovery-email" className="text-[13px] font-medium">{labels.email}</label>
          <input id="recovery-email" value={email} onChange={(e) => { setEmail(e.target.value); setState("idle"); }} onBlur={() => setTouched(true)} type="email" inputMode="email" autoComplete="email" maxLength={254}
            aria-invalid={state === "error" || (touched && !!email.trim() && !valid) || undefined} className="h-11 rounded-[16px] border border-line bg-surface px-3 text-[15px]" />
          <p aria-live="polite" className={`min-h-[18px] text-[12px] ${state === "error" || (touched && !valid) ? "text-danger" : "text-success"}`}>
            {state === "saving" ? <Loader2 aria-hidden="true" size={12} className="inline animate-spin motion-reduce:animate-none" /> : state === "saved" ? <><Check aria-hidden="true" size={12} className="inline" /> {labels.saved}</> : state === "error" ? labels.error : touched && !valid ? labels.invalid : null}
          </p>
        </div>
      )}
    </div>
  );
}
