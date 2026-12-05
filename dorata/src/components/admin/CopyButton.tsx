"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copia un texto (código o mensaje para Instagram) con confirmación visible. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { setDone(false); }
    }} className="press inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px]">
      {done ? <Check aria-hidden="true" size={15} className="text-success" /> : <Copy aria-hidden="true" size={15} />}
      <span aria-live="polite">{done ? "Copiado" : label}</span>
    </button>
  );
}
