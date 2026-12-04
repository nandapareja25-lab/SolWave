"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";

/** Borrar algo con confirmación (la acción del servidor deja rastro en la auditoría). */
export function ConfirmDelete({ action, id, label, question }: {
  action: (id: string) => Promise<{ ok: boolean; message: string } | null>; id: string; label: string; question: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" aria-label={label} title={label} disabled={pending}
      onClick={() => { if (window.confirm(question)) start(async () => { const r = await action(id); if (r?.ok) router.refresh(); else if (r) window.alert(r.message); }); }}
      className="press grid size-11 shrink-0 place-items-center rounded-full border border-line text-ink-2 disabled:opacity-50">
      {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <Trash2 aria-hidden="true" size={16} />}
    </button>
  );
}
