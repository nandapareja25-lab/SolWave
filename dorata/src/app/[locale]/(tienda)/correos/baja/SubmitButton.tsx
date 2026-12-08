"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

/** Confirmar la baja: se bloquea mientras se envía (sin doble toque) y muestra que está trabajando. */
export function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending}
      className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] btn-buy text-[14px] font-semibold">
      {pending && <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}{label}
    </button>
  );
}
