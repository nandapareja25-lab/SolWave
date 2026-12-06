"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin, Truck } from "lucide-react";
import { formatUSD } from "@/lib/money";

export type DeliveryConfig = {
  ship: boolean; freeOverCents: number | null; etaMin: number | null; etaMax: number | null; flatCents: number | null;
  pickup: { area: string | null; note: string | null } | null;
};
export type DeliveryLabels = {
  deliveryTitle: string; shipOption: string; pickupOption: string; zipLabel: string; zipHelp: string; calculating: string;
  shippingLine: string; shippingEta: string; free: string; freeHint: string; zipInvalid: string; shipUnavailable: string;
  zipNeeded: string; pickupLine: string; pickupDefault: string;
};
export type DeliveryState = { mode: "ship" | "pickup"; zip: string; shippingCents: number | null; ready: boolean };

type Quote = { status: "idle" | "loading" | "ok" | "invalid_zip" | "unavailable" | "inactive"; rateCents?: number };
const ZIP_KEY = "maxlo_zip";

/**
 * Entrega en el carrito: código postal → tarifa USPS al instante (calculada en el servidor), o recogida local gratis.
 * El precio que vale es el que vuelve a calcular el servidor al pagar; aquí solo se muestra.
 */
export function CartDelivery({ config, labels, items, jewelryCents, onChange }: {
  config: DeliveryConfig; labels: DeliveryLabels; items: { variantId: string; quantity: number }[];
  jewelryCents: number; onChange: (s: DeliveryState) => void;
}) {
  const [mode, setMode] = useState<"ship" | "pickup">(config.ship ? "ship" : "pickup");
  const [zip, setZip] = useState("");
  const [quote, setQuote] = useState<Quote>({ status: "idle" });
  const seq = useRef(0);
  const sig = items.map((i) => `${i.variantId}:${i.quantity}`).join(",");

  useEffect(() => { try { const z = window.localStorage.getItem(ZIP_KEY); if (z && /^\d{5}$/.test(z)) setZip(z); } catch { /* sin almacenamiento */ } }, []);

  // Cotiza cuando hay 5 dígitos (y vuelve a cotizar si cambian las piezas, porque cambia el peso).
  useEffect(() => {
    if (mode !== "ship" || !config.ship || config.flatCents != null) return;
    if (!/^\d{5}$/.test(zip)) { setQuote({ status: "idle" }); return; }
    const id = ++seq.current;
    setQuote({ status: "loading" });
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/shipping/quote", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ zip, items: sig.split(",").map((x) => { const [variantId, q] = x.split(":"); return { variantId, quantity: Number(q) }; }), locale: document.documentElement.lang === "en" ? "en" : "es" }) });
        const data = (await res.json().catch(() => ({}))) as { ship?: Quote & { rateCents?: number } };
        if (id !== seq.current) return;
        setQuote(res.ok && data.ship ? { status: data.ship.status, rateCents: data.ship.rateCents } : { status: "unavailable" });
        try { window.localStorage.setItem(ZIP_KEY, zip); } catch { /* sin almacenamiento */ }
      } catch { if (id === seq.current) setQuote({ status: "unavailable" }); }
    }, 350);
    return () => clearTimeout(t);
  }, [zip, sig, mode, config.ship, config.flatCents]);

  const free = config.freeOverCents != null && jewelryCents >= config.freeOverCents;
  const flat = config.flatCents;
  const shippingCents = mode === "pickup" ? 0 : flat != null ? (free ? 0 : flat) : quote.status === "ok" && quote.rateCents != null ? (free ? 0 : quote.rateCents) : null;
  const ready = mode === "pickup" || flat != null || (quote.status === "ok" && /^\d{5}$/.test(zip));
  useEffect(() => { onChange({ mode, zip, shippingCents, ready }); }, [mode, zip, shippingCents, ready, onChange]);

  const eta = config.etaMin != null && config.etaMax != null ? labels.shippingEta.replace("{min}", String(config.etaMin)).replace("{max}", String(config.etaMax)) : null;
  const option = (value: "ship" | "pickup", text: string, Icon: typeof Truck) => (
    <label className={`press flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-[8px] border px-3 py-2 text-[14px] font-medium ${mode === value ? "border-ink bg-ivory" : "border-line bg-surface text-ink-2"}`}>
      <input type="radio" name="delivery" value={value} checked={mode === value} onChange={() => setMode(value)} className="sr-only" />
      <Icon aria-hidden="true" size={16} strokeWidth={1.75} className="shrink-0" />{text}
    </label>
  );

  return (
    <fieldset className="mb-3 grid gap-2">
      <legend className="mb-1 text-[13px] font-semibold">{labels.deliveryTitle}</legend>
      {config.ship && config.pickup && <div className="flex gap-2">{option("ship", labels.shipOption, Truck)}{option("pickup", labels.pickupOption, MapPin)}</div>}
      {mode === "ship" && config.ship && flat != null ? (
        <>
          <p className="flex items-baseline justify-between gap-2 text-[13px]">
            <span>{labels.shippingLine}{eta && <span className="block text-ink-2">{eta}</span>}</span>
            <span className="tabular shrink-0 font-semibold">{shippingCents === 0 ? labels.free : formatUSD(shippingCents ?? flat)}</span>
          </p>
          {config.freeOverCents != null && !free && <FreeHint text={labels.freeHint} amount={config.freeOverCents} jewelry={jewelryCents} />}
        </>
      ) : mode === "ship" && config.ship ? (
        <>
          <label className="grid gap-1 text-[13px] font-medium">{labels.zipLabel}
            <input value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" autoComplete="postal-code"
              maxLength={5} pattern="\d{5}" placeholder="Ej. 33101" aria-describedby="zip-help"
              aria-invalid={quote.status === "invalid_zip" || undefined}
              className="tabular h-11 rounded-[8px] border border-line bg-ivory px-3 text-[15px] tracking-wider placeholder:tracking-normal placeholder:text-ink-3" />
          </label>
          <div id="zip-help" aria-live="polite" className="text-[13px]">
            {quote.status === "loading" && <span className="flex items-center gap-2 text-ink-2"><Loader2 aria-hidden="true" size={14} className="animate-spin motion-reduce:animate-none" />{labels.calculating}</span>}
            {quote.status === "ok" && shippingCents != null && (
              <span className="flex items-baseline justify-between gap-2">
                <span>{labels.shippingLine}{eta && <span className="block text-ink-2">{eta}</span>}</span>
                <span className="tabular shrink-0 font-semibold">{shippingCents === 0 ? labels.free : formatUSD(shippingCents)}</span>
              </span>
            )}
            {quote.status === "invalid_zip" && <span role="alert" className="text-danger">{labels.zipInvalid}</span>}
            {(quote.status === "unavailable" || quote.status === "inactive") && <span role="alert" className="text-danger">{labels.shipUnavailable}</span>}
            {quote.status === "idle" && <span className="text-ink-2">{labels.zipHelp}</span>}
          </div>
          {config.freeOverCents != null && !free && <FreeHint text={labels.freeHint} amount={config.freeOverCents} jewelry={jewelryCents} />}
        </>
      ) : config.pickup && (
        <p className="text-[13px] text-ink-2">
          <span className="block font-medium text-ink">{config.pickup.area ? labels.pickupLine.replace("{area}", config.pickup.area) : labels.pickupOption}</span>
          {config.pickup.note || labels.pickupDefault}
        </p>
      )}
    </fieldset>
  );
}

/** Cuánto falta para el envío gratis, con una barra fina que se llena. */
function FreeHint({ text, amount, jewelry }: { text: string; amount: number; jewelry: number }) {
  const pct = Math.min(100, Math.round((jewelry / amount) * 100));
  return (
    <div className="grid gap-1">
      <p className="text-[12px] text-ink-2">{text.replace("{left}", formatUSD(Math.max(0, amount - jewelry))).replace("{amount}", formatUSD(amount))}</p>
      <div className="h-1 overflow-hidden rounded-full bg-cream" aria-hidden="true">
        <div className="h-full rounded-full bg-pink transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
