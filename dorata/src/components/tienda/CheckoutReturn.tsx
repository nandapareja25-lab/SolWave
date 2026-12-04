"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "./CartProvider";

/** El pago se confirmó: el carrito se vacía (una sola vez). */
export function ClearCartOnPaid() {
  const { clear } = useCart();
  useEffect(() => { clear(); }, [clear]);
  return null;
}

/** Stripe todavía no avisó: se vuelve a consultar cada 3 s, hasta 1 minuto. */
export function RefreshWhilePending() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => { n += 1; if (n > 20) clearInterval(id); else router.refresh(); }, 3000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
