"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { migrateLegacyStorage } from "@/lib/legacy-storage";
import type { ImageRef } from "@/server/types";
import { adsEvent, cents, syncCart, track, trackAnonStep } from "./analytics";

/**
 * Carrito local (localStorage "maxlo_cart", declarado en la política de cookies como esencial).
 * Solo guarda qué piezas y cuántas; el precio que vale es SIEMPRE el que recalcula el servidor al pagar (fase 4).
 */
export type CartLine = {
  variantId: string;
  productSlug: string;
  categorySlug: string;
  name: string;
  variantTitle: string | null;
  priceCents: number;
  image: ImageRef;
  /** La pieza tiene garantía definida (para no prometer garantía en el carrito si no la tiene). */
  hasWarranty: boolean;
  qty: number;
  /** Idioma en que están guardados el nombre y la variante (al cambiar de idioma se traducen). */
  lang?: "es" | "en";
};

/** Código de descuento validado en el carrito con el mismo cálculo del pago. El cobro final lo recalcula el servidor. */
export type Coupon = { code: string; amountCents: number; freeShipping: boolean };
export type CouponError = { code: string; reason: string; message: string | null };

type Preview = {
  lines: { variant_id: string; name: string | null; variant_title: string | null; unit_price_cents: number | null; available: boolean }[];
  discount: { code: string; amount_cents: number; free_shipping: boolean } | null;
  discount_error: string | null; discount_message: string | null;
};

async function fetchPreview(locale: "es" | "en", lines: CartLine[], code?: string, email?: string): Promise<Preview | { tooMany: string | null } | null> {
  try {
    const res = await fetch("/api/cart/preview", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale, items: lines.map((l) => ({ variantId: l.variantId, quantity: l.qty })), code, email }) });
    if (res.status === 429) return { tooMany: ((await res.json().catch(() => ({}))) as { discount_message?: string | null }).discount_message ?? null };
    return res.ok ? ((await res.json()) as Preview) : null;
  } catch { return null; }
}

type Ctx = {
  lines: CartLine[];
  count: number;
  subtotalCents: number;
  open: boolean;
  setOpen: (v: boolean) => void;
  add: (line: Omit<CartLine, "qty">, qty?: number) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  lastAddedAt: number;
  lastRemoved: { line: CartLine; index: number } | null;
  undoRemove: () => void;
  clearRemoved: () => void;
  /** Vacía el carrito (pago confirmado). */
  clear: () => void;
  /** Recupera un carrito guardado (enlace del recordatorio): suma sus piezas a las que ya hay, sin contar como "agregar". */
  restore: (lines: CartLine[]) => void;
  /** Bolsas de regalo elegidas (nunca más que joyas; empieza en 0, jamás preseleccionada). */
  giftBags: number;
  setGiftBags: (n: number) => void;
  coupon: Coupon | null;
  couponError: CouponError | null;
  couponBusy: boolean;
  /** Valida y aplica un código (con el correo si el código lo pide). */
  applyCoupon: (code: string, email?: string) => Promise<void>;
  removeCoupon: () => void;
};

const CartContext = createContext<Ctx | null>(null);
const KEY = "maxlo_cart";
const BAGS_KEY = "maxlo_gift_bags";
const COUPON_KEY = "maxlo_coupon";
export const MAX_QTY = 10;

function read(): CartLine[] {
  migrateLegacyStorage();
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as CartLine[]).filter((l) => typeof l?.variantId === "string" && Number.isInteger(l.qty) && l.qty > 0) : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const [lastAddedAt, setLastAddedAt] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [lastRemoved, setLastRemoved] = useState<{ line: CartLine; index: number } | null>(null);
  const [giftBagsRaw, setGiftBagsRaw] = useState(0);
  const locale: "es" | "en" = useLocale() === "en" ? "en" : "es";
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState<CouponError | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const couponInput = useRef<{ code: string; email?: string } | null>(null);

  useEffect(() => {
    setLines(read());
    try { const b = Number(window.localStorage.getItem(BAGS_KEY)); if (Number.isInteger(b) && b > 0) setGiftBagsRaw(b); } catch { /* sin almacenamiento */ }
    // El código sobrevive al cambio de idioma y a recargar la página (solo durante esta visita).
    try {
      const raw = window.sessionStorage.getItem(COUPON_KEY);
      const c = raw ? (JSON.parse(raw) as { code?: unknown; email?: unknown }) : null;
      if (c && typeof c.code === "string" && c.code) couponInput.current = { code: c.code, email: typeof c.email === "string" ? c.email : undefined };
    } catch { /* sin almacenamiento */ }
    setHydrated(true);
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setLines(read()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try { window.localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* almacenamiento lleno o bloqueado: el carrito sigue en memoria */ }
    // Carrito en Supabase (esencial): piezas y cantidades; los precios los pone la base.
    syncCart(lines.map((l) => ({ variantId: l.variantId, quantity: l.qty })));
  }, [lines, hydrated]);

  const add = useCallback((line: Omit<CartLine, "qty">, qty = 1) => {
    setLines((prev) => {
      const found = prev.find((l) => l.variantId === line.variantId);
      if (found) return prev.map((l) => (l.variantId === line.variantId ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l));
      return [...prev, { ...line, lang: line.lang ?? locale, qty: Math.min(MAX_QTY, qty) }];
    });
    setLastAddedAt(Date.now());
    track([{ type: "add_to_cart", path: location.pathname, variantId: line.variantId, quantity: qty }]);
    trackAnonStep("reach_cart");
    adsEvent("add_to_cart", { currency: "USD", value: cents(line.priceCents * qty),
      items: [{ item_id: line.variantId, item_name: line.name, item_variant: line.variantTitle ?? undefined, price: cents(line.priceCents), quantity: qty }] });
  }, [locale]);
  const setQty = useCallback((variantId: string, qty: number) => {
    setLines((prev) => prev.map((l) => (l.variantId === variantId ? { ...l, qty: Math.max(1, Math.min(MAX_QTY, qty)) } : l)));
  }, []);
  const remove = useCallback((variantId: string) => {
    setLines((prev) => {
      const index = prev.findIndex((l) => l.variantId === variantId);
      if (index >= 0) {
        setLastRemoved({ line: prev[index]!, index });
        track([{ type: "remove_from_cart", path: location.pathname, variantId, quantity: prev[index]!.qty }]);
      }
      return prev.filter((l) => l.variantId !== variantId);
    });
  }, []);
  const clearRemoved = useCallback(() => setLastRemoved(null), []);
  const forgetCoupon = () => { couponInput.current = null; try { window.sessionStorage.removeItem(COUPON_KEY); } catch { /* sin almacenamiento */ } };
  const clear = useCallback(() => { setLines([]); setLastRemoved(null); setGiftBagsRaw(0); setCoupon(null); setCouponError(null); forgetCoupon(); }, []);
  const restore = useCallback((incoming: CartLine[]) => {
    const merge = (prev: CartLine[]) => {
      const byId = new Map(prev.map((l) => [l.variantId, l]));
      for (const l of incoming) byId.set(l.variantId, { ...l, qty: Math.max(1, Math.min(MAX_QTY, l.qty)) });
      return [...byId.values()];
    };
    // Se escribe también en el almacenamiento: la carga inicial del carrito lee de ahí (puede correr después).
    try { window.localStorage.setItem(KEY, JSON.stringify(merge(read()))); } catch { /* sin almacenamiento: queda en memoria */ }
    setLines((prev) => merge(prev));
    setOpen(true);
  }, []);

  // Una sola consulta trae los nombres en el idioma actual y, si hay código, el descuento con los precios de la base.
  const sig = lines.map((l) => `${l.variantId}:${l.qty}`).join(",");
  const needsLang = lines.some((l) => l.lang !== locale);
  const runPreview = useCallback(async (input: { code: string; email?: string } | null, current: CartLine[]) => {
    const r = await fetchPreview(locale, current, input?.code, input?.email);
    if (!r) return; // sin conexión: el carrito sigue como estaba
    if ("tooMany" in r) { if (input) setCouponError({ code: input.code, reason: "TOO_MANY", message: r.tooMany }); return; }
    const byId = new Map(r.lines.map((x) => [x.variant_id, x]));
    setLines((prev) => {
      let changed = false;
      const next = prev.map((l) => {
        const x = byId.get(l.variantId);
        if (!x || !x.available) return l;
        const upd: CartLine = { ...l, lang: locale, name: x.name ?? l.name, variantTitle: l.variantTitle != null ? (x.variant_title ?? l.variantTitle) : null, priceCents: x.unit_price_cents ?? l.priceCents };
        if (upd.name !== l.name || upd.variantTitle !== l.variantTitle || upd.priceCents !== l.priceCents || upd.lang !== l.lang) changed = true;
        return upd;
      });
      return changed ? next : prev;
    });
    if (!input) return;
    if (r.discount) {
      setCoupon({ code: r.discount.code, amountCents: r.discount.amount_cents, freeShipping: r.discount.free_shipping });
      setCouponError(null);
    } else {
      setCoupon(null);
      setCouponError({ code: input.code, reason: r.discount_error ?? "DISCOUNT_INVALID", message: r.discount_message });
    }
  }, [locale]);

  // Al cambiar de idioma, al cargar o al cambiar piezas/cantidades: se traduce y se recalcula el código (con pausa breve).
  const linesRef = useRef(lines);
  linesRef.current = lines;
  useEffect(() => {
    if (!hydrated || linesRef.current.length === 0) { if (hydrated && linesRef.current.length === 0) setCoupon(null); return; }
    if (!needsLang && !couponInput.current) return;
    const t = setTimeout(() => { void runPreview(couponInput.current, linesRef.current); }, 400);
    return () => clearTimeout(t);
  }, [hydrated, sig, needsLang, runPreview]);

  const applyCoupon = useCallback(async (code: string, email?: string) => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    couponInput.current = { code: c, email: email?.trim() || undefined };
    try { window.sessionStorage.setItem(COUPON_KEY, JSON.stringify(couponInput.current)); } catch { /* sin almacenamiento */ }
    setCouponBusy(true);
    try { await runPreview(couponInput.current, linesRef.current); } finally { setCouponBusy(false); }
  }, [runPreview]);
  const removeCoupon = useCallback(() => { setCoupon(null); setCouponError(null); forgetCoupon(); }, []);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const giftBags = Math.min(giftBagsRaw, count);
  const setGiftBags = useCallback((n: number) => setGiftBagsRaw(Math.max(0, Math.floor(n))), []);
  useEffect(() => {
    if (!hydrated) return;
    try { window.localStorage.setItem(BAGS_KEY, String(giftBags)); } catch { /* sin almacenamiento */ }
  }, [giftBags, hydrated]);
  const undoRemove = useCallback(() => {
    setLastRemoved((r) => {
      if (r) setLines((prev) => (prev.some((l) => l.variantId === r.line.variantId) ? prev : [...prev.slice(0, r.index), r.line, ...prev.slice(r.index)]));
      return null;
    });
  }, []);

  const value = useMemo<Ctx>(() => ({
    lines, open, setOpen, add, setQty, remove, lastAddedAt, lastRemoved, undoRemove, clearRemoved, clear, restore, giftBags, setGiftBags, count,
    subtotalCents: lines.reduce((n, l) => n + l.qty * l.priceCents, 0),
    coupon, couponError, couponBusy, applyCoupon, removeCoupon,
  }), [lines, open, add, setQty, remove, lastAddedAt, lastRemoved, undoRemove, clearRemoved, clear, restore, giftBags, setGiftBags, count, coupon, couponError, couponBusy, applyCoupon, removeCoupon]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): Ctx {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart fuera de CartProvider");
  return ctx;
}
