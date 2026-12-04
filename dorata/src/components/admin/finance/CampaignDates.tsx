"use client";

import { useState } from "react";
import { helpCls, inputCls, labelCls } from "@/components/admin/ui";

/** Fechas de una campaña: el calendario de "Termina" no deja elegir un día anterior a "Empieza" (el servidor también lo valida). */
export function CampaignDates({ today }: { today: string }) {
  const [start, setStart] = useState(today);
  const [hasEnd, setHasEnd] = useState(false);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
      <label className={labelCls}>Empieza<input name="starts_on" type="date" required value={start} onChange={(e) => setStart(e.target.value)} className={`${inputCls} min-w-0`} />
        {/^\d{4}-\d{2}-\d{2}$/.test(start) && <span className="text-[14px] font-normal text-ink">{new Date(`${start}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>}</label>
      {hasEnd ? (
        <label className={labelCls}><span>Termina <button type="button" onClick={() => setHasEnd(false)} className={`${helpCls} underline underline-offset-4`}>quitar</button></span><input name="ends_on" type="date" required autoFocus min={start || undefined} defaultValue={start} className={`${inputCls} min-w-0`} /></label>
      ) : (
        <div className={labelCls}><span>Termina</span><span className="flex h-11 items-center text-[14px] font-normal text-ink-2">Sin fecha de fin</span><button type="button" onClick={() => setHasEnd(true)} className="press inline-flex h-10 items-center self-start rounded-full border border-ink/30 px-3 text-[13px] font-semibold">+ Fecha de fin</button></div>
      )}
    </div>
  );
}
