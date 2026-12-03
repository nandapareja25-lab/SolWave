"use client";

import { useEffect, useRef, useState } from "react";

/** Número que cuenta desde 0 al valor (400 ms). Respeta "reducir movimiento" (muestra el valor al instante). */
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const int = new Intl.NumberFormat("en-US");

/** `usd`: el valor llega en centavos y se muestra en dólares con centavos (igual que formatUSD). */
export function CountUp({ value, suffix = "", format = "plain" }: { value: number; suffix?: string; format?: "plain" | "int" | "usd" | "usd-tag" }) {
  const [shown, setShown] = useState(0); // cuenta desde 0 al montar (sin mostrar antes el valor final y saltar a 0)
  const first = useRef(true);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(value); return; }
    const from = first.current ? 0 : shown;
    first.current = false;
    const t0 = performance.now(); let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 400);
      setShown(Math.round(from + (value - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo reacciona a cambios del valor final
  }, [value]);
  return <>{format === "usd-tag" ? usd.format(shown / 100).replace("$", "US$") : format === "usd" ? usd.format(shown / 100) : format === "int" ? int.format(shown) : shown}{suffix}</>;
}
