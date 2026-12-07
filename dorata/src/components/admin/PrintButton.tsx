"use client";

import { Printer } from "lucide-react";

/** Abre el diálogo de impresión del navegador (también sirve para guardar como PDF). */
export function PrintButton({ label = "Imprimir o guardar PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="press btn-primary inline-flex h-11 items-center gap-2 rounded-[8px] px-5 text-[14px] font-semibold print:hidden">
      <Printer aria-hidden="true" size={16} /> {label}
    </button>
  );
}
