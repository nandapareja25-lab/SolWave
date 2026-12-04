"use client";

import { useState } from "react";
import { helpCls, inputCls, labelCls } from "@/components/admin/ui";

/** Fechas de una campaña: el calendario de "Termina" no deja elegir un día anterior a "Empieza" (el servidor también lo valida). */
export function CampaignDates({ today }: { today: string }) {
  const [start, setStart] = useState(today);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
      <label className={labelCls}>Empieza<input name="starts_on" type="date" required value={start} onChange={(e) => setStart(e.target.value)} className={`${inputCls} min-w-0`} /></label>
      <label className={labelCls}><span>Termina <span className={helpCls}>(opcional)</span></span><input name="ends_on" type="date" min={start || undefined} className={`${inputCls} min-w-0`} /></label>
    </div>
  );
}
