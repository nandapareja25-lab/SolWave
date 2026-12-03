"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { recordPrice } from "@/app/admin/(panel)/finanzas/actions";
import type { TierKey } from "@/lib/pricing";
import { StatusText, btnPrimary, btnQuiet, btnSecondary, inputCls } from "../ui";

type Tier = { key: TierKey; label: string; price: string; profit: string; margin: number; position: string | null; current: boolean };

/** Elegir un precio: nunca cambia sola; la dueña toca "Usar" y queda registrado con el cálculo. */
export function PriceTierActions({ variantId, tiers, minimumCents }: { variantId: string; tiers: Tier[]; minimumCents: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [custom, setCustom] = useState("");
  const customCents = Math.round(Number(custom.replace(",", ".")) * 100);

  const run = (choice: TierKey | "custom" | "save") => {
    setBusy(choice); setMsg(null);
    start(async () => {
      const r = await recordPrice(variantId, choice, custom);
      setMsg(r ? { ok: r.ok, text: r.message } : null);
      setBusy(null);
      if (r?.ok) { router.refresh(); if (choice === "custom") setCustom(""); }
    });
  };

  return (
    <div className="grid gap-4">
      <ul className="grid gap-2 sm:grid-cols-2">
        {tiers.map((t) => {
          const hero = t.key === "recommended";
          return (
            <li key={t.key} className={`rounded-[4px] border p-3 ${hero ? "border-gold-deep bg-ivory" : "border-line bg-surface"}`}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">{t.label}</p>
                {t.position && <span className={`text-[12px] ${t.position === "dentro del mercado" ? "text-success" : "text-ink-2"}`}>{t.position}</span>}
              </div>
              <p className={`mt-1 font-display leading-none tabular ${hero ? "text-[32px]" : "text-[28px]"}`}>{t.price}</p>
              <p className="mt-1 text-[13px] text-ink-2">Te quedan <strong className="tabular text-ink">{t.profit}</strong> · {t.margin}%</p>
              {t.current ? (
                <p className="mt-3 inline-flex h-11 items-center gap-1.5 text-[14px] font-semibold text-success"><Check aria-hidden="true" size={16} />Es tu precio actual</p>
              ) : t.key === "minimum" ? (
                <p className="mt-3 text-[13px] text-ink-2">Tu piso para negociar: no lo uses como precio normal.</p>
              ) : (
                <button type="button" onClick={() => run(t.key)} disabled={pending}
                  className={`${hero ? btnPrimary : btnSecondary} mt-3 w-full`}>
                  {busy === t.key && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Usar {t.price}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="grid gap-2 rounded-[4px] border border-line p-3">
        <label htmlFor="custom-price" className="text-[13px] font-medium text-ink-2">Otro precio (USD)</label>
        <div className="flex gap-2">
          <input id="custom-price" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Ej: 34.99" className={`${inputCls} tabular`} />
          <button type="button" onClick={() => run("custom")} disabled={pending || !custom.trim()} className={`${btnSecondary} shrink-0`}>
            {busy === "custom" && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Usar
          </button>
        </div>
        {custom && customCents > 0 && customCents < minimumCents && <p role="alert" className="text-[13px] text-danger">Está por debajo de tu precio mínimo: perderías margen.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => run("save")} disabled={pending} className={btnQuiet}>
          {busy === "save" && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Guardar cálculo sin cambiar el precio
        </button>
        {msg && <StatusText ok={msg.ok}>{msg.text}</StatusText>}
      </div>
    </div>
  );
}
