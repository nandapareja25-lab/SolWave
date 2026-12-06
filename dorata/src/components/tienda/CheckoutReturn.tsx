"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCart } from "./CartProvider";

/** El pago se confirmó: el carrito se vacía (una sola vez). */
export function ClearCartOnPaid() {
  const { clear } = useCart();
  useEffect(() => { clear(); }, [clear]);
  return null;
}

/** Stripe todavía no avisó: se vuelve a consultar cada 3 s durante 1 minuto; después lo dice y ofrece revisar de nuevo. */
export function PendingStatus({ auto, slow, retry, note }: { auto: string; slow: string; retry: string; note: string }) {
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    let n = 0;
    const id = setInterval(() => { n += 1; if (n > 20) { clearInterval(id); setLate(true); } else router.refresh(); }, 3000);
    return () => clearInterval(id);
  }, [router, round]);
  return (
    <div className="mt-6 flex flex-col items-center gap-3">
      {!late && <div className="h-1 w-40 overflow-hidden rounded-full bg-cream" aria-hidden="true"><div className="skeleton h-full w-full" /></div>}
      <p className="text-[13px] text-ink-2" role="status" aria-live="polite">{late ? slow : auto}</p>
      {late && (
        <button type="button" onClick={() => { router.refresh(); setRound((r) => r + 1); }}
          className="press inline-flex min-h-11 items-center px-4 text-[13px] font-semibold underline underline-offset-4">{retry}</button>
      )}
      {!late && <p className="text-[13px] text-ink-2">{note}</p>}
    </div>
  );
}

/** Copia un texto (p. ej. el número de pedido) con confirmación breve. */
export function CopyText({ text, label, done, failed }: { text: string; label: string; done: string; failed: string }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (s: "ok" | "fail") => { setState(s); clearTimeout(timer.current); timer.current = setTimeout(() => setState("idle"), 2400); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); show("ok"); } catch { show("fail"); }
  };
  return (
    <span className="relative inline-flex items-center">
      <button type="button" aria-label={label} title={label} onClick={copy}
        className="press relative grid size-8 place-items-center rounded-full text-ink-2 before:absolute before:-inset-1.5 hover:bg-pink-soft hover:text-ink">
        {state === "ok" ? <Check aria-hidden="true" size={15} /> : <Copy aria-hidden="true" size={15} />}
      </button>
      <span role="status" aria-live="polite" className={`absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-ink px-2 py-1 text-[12px] text-on-ink transition-opacity ${state === "idle" ? "pointer-events-none opacity-0" : "opacity-100"}`}>
        {state === "ok" ? done : state === "fail" ? failed : ""}
      </span>
    </span>
  );
}
