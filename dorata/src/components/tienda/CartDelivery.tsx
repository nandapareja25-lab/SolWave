"use client";

import { isContiguousZip } from "@/lib/zip-region";
import { useEffect, useRef, useState } from "react";
import { Home, Loader2, MapPin, Truck, Check } from "lucide-react";
import { formatUSD } from "@/lib/money";
import { qualifiesFreeShipping } from "@/lib/free-shipping";

export type DeliveryConfig = {
  ship: boolean; freeOverCents: number | null; etaMin: number | null; etaMax: number | null; flatCents: number | null;
  pickup: { area: string | null; note: string | null } | null;
  local: { area: string | null; radius: number | null; zips: string[]; etaMin: number | null; etaMax: number | null; minCents?: number | null } | null;
  days?: number[];
};
export type DeliveryLabels = {
  deliveryTitle: string; shipOption: string; pickupOption: string; zipLabel: string; zipHelp: string; calculating: string;
  shippingLine: string; shippingEta: string; free: string; freeHint: string; freeUnlocked: string; zipInvalid: string; shipUnavailable: string;
  zipNeeded: string; shipNotContiguous: string; shipZipHelp: string; pickupLine: string; pickupDefault: string;
  localOption: string; localArea: string; deliverChoice: string; pickupChoice: string; localZipLabel: string;
  localInside: string; localOutside: string; localBlocked: string;
  localMin: string; localMinShort: string; localInsideShort: string; pickupFree: string; localShortNote: string; nearDays: string; dayNames: string;
};
export type DeliveryState = { mode: "ship" | "pickup" | "local"; zip: string; shippingCents: number | null; ready: boolean; outside?: boolean; short?: boolean };

type Quote = { status: "idle" | "loading" | "ok" | "invalid_zip" | "unavailable" | "inactive"; rateCents?: number };
const ZIP_KEY = "maxlo_zip";

/**
 * Entrega en el carrito: código postal → tarifa USPS al instante (calculada en el servidor), o recogida local gratis.
 * El precio que vale es el que vuelve a calcular el servidor al pagar; aquí solo se muestra.
 */
export function CartDelivery({ config, labels, items, jewelryCents, discountCents = 0, couponFreeShip = false, onChange, zipIn }: {
  config: DeliveryConfig; labels: DeliveryLabels; items: { variantId: string; quantity: number }[];
  /** Subtotal de joyas antes del descuento (el mínimo de entrega local se mide así, igual que al pagar). */
  jewelryCents: number;
  /** Descuento validado del código: el envío gratis se mide DESPUÉS del descuento, igual que al pagar. */
  discountCents?: number; couponFreeShip?: boolean;
  onChange: (s: DeliveryState) => void;
  /** Código postal escrito en la casilla junto al botón de pagar (pie del carrito). */
  zipIn?: string | null;
}) {
  const nearOn = !!config.local || !!config.pickup;
  const [tab, setTab] = useState<"ship" | "near">(config.ship ? "ship" : "near");
  const [near, setNear] = useState<"local" | "pickup">(config.local ? "local" : "pickup");
  const mode: DeliveryState["mode"] = tab === "ship" ? "ship" : near;
  const [zip, setZip] = useState("");
  const [quote, setQuote] = useState<Quote>({ status: "idle" });
  const seq = useRef(0);
  const sig = items.map((i) => `${i.variantId}:${i.quantity}`).join(",");

  useEffect(() => { if (zipIn != null) setZip(zipIn); }, [zipIn]);
  useEffect(() => { try { const z = window.localStorage.getItem(ZIP_KEY); if (z && /^\d{5}$/.test(z)) setZip(z); } catch { /* sin almacenamiento */ } }, []);

  // Cotiza cuando hay 5 dígitos (y vuelve a cotizar si cambian las piezas, porque cambia el peso).
  useEffect(() => {
    if (mode !== "ship" || !config.ship || config.flatCents != null) return;
    if (!/^\d{5}$/.test(zip) || !isContiguousZip(zip)) { setQuote({ status: "idle" }); return; }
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

  const afterDiscount = Math.max(0, jewelryCents - discountCents);
  const free = qualifiesFreeShipping(jewelryCents, discountCents, config.freeOverCents, couponFreeShip);
  const flat = config.flatCents;
  const shippingCents = mode === "pickup" || mode === "local" ? 0 : flat != null ? (free ? 0 : flat) : quote.status === "ok" && quote.rateCents != null ? (free ? 0 : quote.rateCents) : null;
  const zipOk = /^\d{5}$/.test(zip);
  const inside = !!config.local && zipOk && config.local.zips.includes(zip);
  const minLocal = config.local?.minCents ?? null;
  const short = mode === "local" && minLocal != null && jewelryCents < minLocal;
  // USPS solo a los 48 estados continentales: el ZIP es obligatorio también con tarifa fija.
  const contiguous = zipOk && isContiguousZip(zip);
  const ready = mode === "pickup" ? true : mode === "local" ? inside && !short : contiguous && (flat != null || quote.status === "ok");
  useEffect(() => { if (mode === "ship" && contiguous && flat != null) { try { window.localStorage.setItem(ZIP_KEY, zip); } catch { /* sin almacenamiento */ } } }, [mode, zip, contiguous, flat]);
  useEffect(() => { if (mode === "local" && zipOk) { try { window.localStorage.setItem(ZIP_KEY, zip); } catch { /* sin almacenamiento */ } } }, [mode, zip, zipOk]);
  const outside = mode === "local" && zipOk && !inside;
  useEffect(() => { onChange({ mode, zip, shippingCents, ready, outside, short }); }, [mode, zip, shippingCents, ready, outside, short, onChange]);

  const eta = config.etaMin != null && config.etaMax != null ? labels.shippingEta.replace("{min}", String(config.etaMin)).replace("{max}", String(config.etaMax)) : null;
  const option = (value: "ship" | "near", text: string, Icon: typeof Truck) => (
    <label className={`press flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-[8px] border px-3 py-2 text-[14px] font-medium ${tab === value ? "border-ink bg-ivory" : "border-line bg-surface text-ink-2"}`}>
      <input type="radio" name="delivery" value={value} checked={tab === value} onChange={() => setTab(value)} className="sr-only" />
      <Icon aria-hidden="true" size={16} strokeWidth={1.75} className="shrink-0" />{text}
    </label>
  );
  const choice = (value: "local" | "pickup", text: string, Icon: typeof Truck) => (
    <label className={`press flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-medium ${near === value ? "border-ink bg-ink text-on-ink" : "border-line bg-surface text-ink-2"}`}>
      <input type="radio" name="near" value={value} checked={near === value} onChange={() => setNear(value)} className="sr-only" />
      <Icon aria-hidden="true" size={14} strokeWidth={1.75} className="shrink-0" />{text}
    </label>
  );
  const area = config.local?.area ?? config.pickup?.area ?? "";
  const names = labels.dayNames.split(",");
  const days = (config.days ?? []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => names[d]).filter(Boolean).join(", ");
  const localEta = config.local?.etaMin != null && config.local?.etaMax != null ? `${config.local.etaMin}–${config.local.etaMax}` : "1–3";

  const zipField = (
    <label className="grid gap-1 text-[13px] font-medium">{labels.zipLabel}
      <input value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" autoComplete="postal-code"
        maxLength={5} pattern="\d{5}" placeholder="Ej. 33101" aria-describedby="zip-help"
        aria-invalid={quote.status === "invalid_zip" || (zipOk && !contiguous) || undefined}
        className="tabular h-11 rounded-[8px] border border-line bg-ivory px-3 text-[15px] tracking-wider placeholder:tracking-normal placeholder:text-ink-3" />
    </label>
  );
  return (
    <fieldset className="mb-3 grid gap-2">
      <legend className="mb-1 text-[13px] font-semibold">{labels.deliveryTitle}</legend>
      {config.ship && nearOn && <div className="flex gap-2">{option("ship", labels.shipOption, Truck)}{option("near", config.local ? labels.localOption : labels.pickupOption, MapPin)}</div>}
      {tab === "near" && config.local ? (
        <div className="grid gap-2 rounded-[8px] bg-cream/60 p-3">
          <p className="text-[13px] font-medium">{labels.localArea.replace("{radius}", String(config.local.radius ?? 20)).replace("{area}", area)}</p>
          {config.pickup && <div className="flex gap-2">{choice("local", labels.deliverChoice, Home)}{choice("pickup", labels.pickupChoice, MapPin)}</div>}
          {near === "local" ? (
            <>
              {minLocal != null && (short
                ? <div className="grid gap-1"><FreeHint text={labels.localMinShort} amount={minLocal} jewelry={jewelryCents} />
                    {config.pickup && <button type="button" onClick={() => setNear("pickup")} className="min-h-11 justify-self-start text-[13px] font-semibold underline underline-offset-4">{labels.pickupFree}</button>}</div>
                : <p className="text-[12px] text-ink-2">{labels.localMin.replace("{amount}", formatUSD(minLocal))}</p>)}
              <label className="grid gap-1 text-[13px] font-medium">{labels.localZipLabel}
                <input value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" autoComplete="postal-code"
                  maxLength={5} pattern="\d{5}" placeholder="Ej. 07801" aria-describedby="local-help" aria-invalid={(zipOk && !inside) || undefined}
                  className="tabular h-11 rounded-[8px] border border-line bg-surface px-3 text-[15px] tracking-wider placeholder:tracking-normal placeholder:text-ink-3" />
              </label>
              <p id="local-help" aria-live="polite" className="text-[13px]">
                {!zipOk ? <span className="text-ink-2">{labels.zipHelp}</span>
                  : inside ? <span className="flex items-baseline justify-between gap-2">{short ? <span className="text-ink-2">{labels.localInsideShort}</span> : <><span className="text-success">{labels.localInside.replace("{days}", localEta)}</span><span className="tabular shrink-0 font-semibold">{labels.free}</span></>}</span>
                  : <span role="alert" className="text-danger">{labels.localOutside.replace("{radius}", String(config.local.radius ?? 20))}{" "}
                      {config.pickup && <button type="button" onClick={() => setNear("pickup")} className="min-h-11 font-semibold underline underline-offset-4">{labels.pickupChoice}</button>}
                      {config.pickup && config.ship && " · "}
                      {config.ship && <button type="button" onClick={() => setTab("ship")} className="min-h-11 font-semibold underline underline-offset-4">{labels.shipOption}</button>}
                    </span>}
              </p>
            </>
          ) : config.pickup && (
            <p className="text-[13px] text-ink-2">
              <span className="flex items-baseline justify-between gap-2 font-medium text-ink"><span>{labels.pickupLine.replace("{area}", area)}</span><span className="tabular shrink-0 font-semibold">{labels.free}</span></span>
              {config.pickup.note || labels.pickupDefault}
            </p>
          )}
          {days && <p className="border-t border-line pt-2 text-[12px] text-ink-2">{labels.nearDays.replace("{days}", days)}</p>}
        </div>
      ) : tab === "ship" && config.ship && flat != null ? (
        <>
          {zipField}
          {zipOk && !contiguous && <p role="alert" className="text-[13px] text-danger">{labels.shipNotContiguous}</p>}
          {!zipOk && <p id="zip-help" className="text-[13px] text-ink-2">{labels.shipZipHelp}</p>}
          <p className="flex items-baseline justify-between gap-2 text-[13px]">
            <span>{labels.shippingLine}{eta && <span className="block text-ink-2">{eta}</span>}</span>
            <span className="tabular shrink-0 font-semibold">{shippingCents === 0 ? labels.free : formatUSD(shippingCents ?? flat)}</span>
          </p>
          {config.freeOverCents != null && !free && <FreeHint text={labels.freeHint} amount={config.freeOverCents} jewelry={afterDiscount} />}
          {free && <p role="status" className="flex items-center gap-1.5 text-[13px] font-medium text-success"><Check aria-hidden="true" size={14} className="shrink-0" />{labels.freeUnlocked}</p>}
        </>
      ) : tab === "ship" && config.ship ? (
        <>
          {zipField}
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
            {quote.status === "idle" && (zipOk && !contiguous ? <span role="alert" className="text-danger">{labels.shipNotContiguous}</span> : <span className="text-ink-2">{labels.shipZipHelp}</span>)}
          </div>
          {config.freeOverCents != null && !free && <FreeHint text={labels.freeHint} amount={config.freeOverCents} jewelry={afterDiscount} />}
          {free && <p role="status" className="flex items-center gap-1.5 text-[13px] font-medium text-success"><Check aria-hidden="true" size={14} className="shrink-0" />{labels.freeUnlocked}</p>}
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
