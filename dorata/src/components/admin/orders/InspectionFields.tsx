"use client";

import { useState } from "react";
import { helpCls, inputCls, labelCls } from "@/components/admin/ui";

/** Campos de la inspección: la nota para la clienta se pide (y es obligatoria) solo si la pieza no cumple. */
export function InspectionFields({ maxloPays }: { maxloPays: boolean }) {
  const [result, setResult] = useState("");
  const radio = "flex min-h-11 items-center gap-3 text-[14px]";
  return (
    <>
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-[15px] font-semibold">Resultado de la inspección</legend>
        <label className={radio}><input type="radio" name="result" value="accepted" required checked={result === "accepted"} onChange={() => setResult("accepted")} className="size-5 accent-[var(--ink)]" /> Llegó sin uso, completa y en buen estado</label>
        <label className={radio}><input type="radio" name="result" value="rejected" checked={result === "rejected"} onChange={() => setResult("rejected")} className="size-5 accent-[var(--ink)]" /> No cumple las condiciones</label>
      </fieldset>
      {result === "rejected" && (
        <label className={labelCls}>Qué encontraste (la clienta lo recibe en el correo)
          <input name="notes" maxLength={1000} required minLength={5} aria-describedby="insp-notes-help" className={inputCls} />
          <span id="insp-notes-help" className="text-[13px] font-normal text-ink-3">Mínimo 5 letras. Ejemplo: «Tiene señales de uso».</span>
        </label>
      )}
      {maxloPays && (
        <label className={labelCls}>Costo del envío de vuelta que pagaste (opcional, US$)
          <input name="return_shipping" inputMode="decimal" placeholder="0.00" className={`${inputCls} tabular`} />
        </label>
      )}
      <p className={helpCls}>Al guardar, la clienta recibe el resultado por correo. No se puede deshacer.</p>
    </>
  );
}
