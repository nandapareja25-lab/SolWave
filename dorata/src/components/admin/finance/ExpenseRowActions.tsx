"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Loader2, RotateCcw } from "lucide-react";
import { restoreExpense, voidExpense } from "@/app/admin/(panel)/finanzas/expenses-actions";
import { btnDanger, inputCls } from "@/components/admin/ui";

/**
 * Anular un gasto pide confirmar y escribir el motivo (queda en el historial). Un gasto anulado
 * se puede restaurar con "Deshacer". Nada se borra.
 */
export function ExpenseRowActions({ id, voided, label }: { id: string; voided: boolean; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; message: string }>) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? null : r.message);
    if (r.ok) { setAsking(false); setReason(""); router.refresh(); }
  });

  if (voided) {
    return (
      <button type="button" disabled={pending} onClick={() => run(() => restoreExpense(id))}
        className="press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold disabled:opacity-50">
        {pending ? <Loader2 aria-hidden="true" size={14} className="animate-spin motion-reduce:animate-none" /> : <RotateCcw aria-hidden="true" size={14} />} Deshacer
      </button>
    );
  }
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} aria-label={`Anular ${label}`} title="Anular"
        className="press grid size-11 shrink-0 place-items-center rounded-full border border-line text-ink-2"><Ban aria-hidden="true" size={16} /></button>
    );
  }
  return (
    <div className="fade-in grid w-full basis-full gap-2 rounded-[4px] bg-cream p-3">
      <label className="grid gap-1 text-[13px] font-medium text-ink-2">¿Por qué anulas “{label}”?
        <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Ej: estaba repetido" className={inputCls} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || reason.trim().length < 3} onClick={() => run(() => voidExpense(id, reason))} className={btnDanger}>
          {pending && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />} Anular gasto
        </button>
        <button type="button" onClick={() => { setAsking(false); setMsg(null); }} className="press h-11 rounded-full px-4 text-[14px] font-semibold">Cancelar</button>
      </div>
      <p className="text-[12px] text-ink-2">Deja de sumar en tus cuentas pero queda en el historial. Puedes deshacerlo.</p>
      {msg && <p role="alert" className="text-[13px] text-danger">{msg}</p>}
    </div>
  );
}
