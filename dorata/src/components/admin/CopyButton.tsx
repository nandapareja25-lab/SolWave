"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copia un texto (código o mensaje para Instagram) con confirmación visible. */
export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState<"" | "ok" | "fail">("");
  return (
    <button type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone("ok"); } catch { setDone("fail"); } setTimeout(() => setDone(""), 2500);
    }} className={className ?? "press inline-flex h-11 items-center gap-1.5 rounded-[8px] border border-line bg-surface px-4 text-[14px]"}>
      {done === "ok" ? <Check aria-hidden="true" size={15} className="text-success" /> : <Copy aria-hidden="true" size={15} />}
      <span aria-live="polite">{done === "ok" ? "Copiado" : done === "fail" ? "No se pudo: mantén presionado el texto" : label}</span>
    </button>
  );
}
