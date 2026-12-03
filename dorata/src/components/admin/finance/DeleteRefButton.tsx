"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { deleteMarketRef } from "@/app/admin/(panel)/finanzas/actions";

/** Quitar una referencia del mercado (queda en la auditoría). */
export function DeleteRefButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" aria-label={`Eliminar referencia de ${name}`} disabled={pending}
      onClick={() => { if (window.confirm(`¿Eliminar la referencia de ${name}?`)) start(async () => { const r = await deleteMarketRef(id); if (r?.ok) router.refresh(); else if (r) window.alert(r.message); }); }}
      className="press grid size-11 shrink-0 place-items-center rounded-full border border-line text-ink-2 disabled:opacity-50">
      {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <X aria-hidden="true" size={16} />}
    </button>
  );
}
