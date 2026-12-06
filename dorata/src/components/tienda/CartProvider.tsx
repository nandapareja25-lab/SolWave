"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { migrateLegacyStorage } from "@/lib/legacy-storage";
import type { ImageRef } from "@/server/types";
import { syncCart, track } from "./analytics";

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
};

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
  /** Bolsas de regalo elegidas (nunca más que joyas; empieza en 0, jamás preseleccionada). */
  giftBags: number;
  setGiftBags: (n: number) => void;
};

const CartContext = createContext<Ctx | null>(null);
const KEY = "maxlo_cart";
const BAGS_KEY = "maxlo_gift_bags";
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

  useEffect(() => {
    setLines(read());
    try { const b = Number(window.localStorage.getItem(BAGS_KEY)); if (Number.isInteger(b) && b > 0) setGiftBagsRaw(b); } catch { /* sin almacenamiento */ }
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
      return [...prev, { ...line, qty: Math.min(MAX_QTY, qty) }];
    });
    setLastAddedAt(Date.now());
    track([{ type: "add_to_cart", path: location.pathname, variantId: line.variantId, quantity: qty }]);
  }, []);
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
  const clear = useCallback(() => { setLines([]); setLastRemoved(null); setGiftBagsRaw(0); }, []);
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
    lines, open, setOpen, add, setQty, remove, lastAddedAt, lastRemoved, undoRemove, clearRemoved, clear, giftBags, setGiftBags, count,
    subtotalCents: lines.reduce((n, l) => n + l.qty * l.priceCents, 0),
  }), [lines, open, add, setQty, remove, lastAddedAt, lastRemoved, undoRemove, clearRemoved, clear, giftBags, setGiftBags, count]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): Ctx {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart fuera de CartProvider");
  return ctx;
}
