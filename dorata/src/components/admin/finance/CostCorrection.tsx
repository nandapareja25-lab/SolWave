"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PencilLine } from "lucide-react";
import { adjustCost } from "@/app/admin/(panel)/finanzas/actions";
import { StatusText, btnPrimary, btnQuiet, helpCls, inputCls, labelCls } from "../ui";

/** Corregir un costo sin borrar el historial: se agrega un costo nuevo con su motivo. */
export function CostCorrection({ kind, id, label = "Corregir costo" }: { kind: "variant" | "material"; id: string; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!open) return (
    <div className="grid gap-2">
      <button type="button" onClick={() => { setOpen(true); setMsg(null); }} className={btnQuiet}><PencilLine aria-hidden="true" size={15} />{label}</button>
      {msg && <StatusText ok={msg.ok}>{msg.text}</StatusText>}
    </div>
  );
  return (
    <div role="group" aria-label={label} className="fade-in grid gap-3 rounded-[4px] border border-line bg-ivory p-3">
      <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
        <label className={labelCls}>Costo correcto (USD){kind === "material" ? " por unidad" : ""}
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Ej: 12.50" className={`${inputCls} tabular`} />
        </label>
        <label className={labelCls}>Motivo
          <input value={reason} maxLength={250} onChange={(e) => setReason(e.target.value)} placeholder="Ej: el proveedor cobró aparte el baño" className={inputCls} />
        </label>
      </div>
      <p className={helpCls}>El costo anterior no se borra: queda en el historial con este motivo.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending || !amount || reason.trim().length < 3} className={btnPrimary}
          onClick={() => start(async () => {
            const r = await adjustCost(kind, id, amount, reason);
            setMsg(r ? { ok: r.ok, text: r.message } : null);
            if (r?.ok) { setOpen(false); setAmount(""); setReason(""); router.refresh(); }
          })}>
          {pending && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}Guardar corrección
        </button>
        <button type="button" onClick={() => setOpen(false)} className={btnQuiet}>Cancelar</button>
      </div>
      {msg && !msg.ok && <StatusText ok={false}>{msg.text}</StatusText>}
    </div>
  );
}
