"use client";

import { useEffect, useRef } from "react";
import { useCart, type CartLine } from "@/components/tienda/CartProvider";

/** Pone las piezas guardadas en el carrito una sola vez y lo abre. */
export function CartRestore({ lines, labels }: { lines: CartLine[]; labels: { title: string; body: string; view: string } }) {
  const { restore, setOpen } = useCart();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    restore(lines);
  }, [lines, restore]);

  return (
    <>
      <h1 className="rise rise-1 mt-6 font-display text-h2">{labels.title}</h1>
      <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">{labels.body}</p>
      <button type="button" onClick={() => setOpen(true)} className="press mt-8 h-11 w-full rounded-[8px] btn-buy text-[14px] font-semibold">{labels.view}</button>
    </>
  );
}
