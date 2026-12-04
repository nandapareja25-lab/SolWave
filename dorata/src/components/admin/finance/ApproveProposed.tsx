"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { recordPrice } from "@/app/admin/(panel)/finanzas/actions";
import { StatusText, btnPrimary } from "../ui";

/** Aprobar el precio propuesto: queda como precio de la pieza (sigue en borrador; aprobar no la publica). */
export function ApproveProposed({ variantId, label }: { variantId: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="mt-4 grid gap-2">
      <button type="button" disabled={pending} className={`${btnPrimary} w-full sm:w-auto`}
        onClick={() => { setMsg(null); start(async () => { const r = await recordPrice(variantId, "proposed"); setMsg(r ? { ok: r.ok, text: r.message } : null); if (r?.ok) router.refresh(); }); }}>
        {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <Check aria-hidden="true" size={16} />}
        Aprobar {label}
      </button>
      {msg && <StatusText ok={msg.ok}>{msg.text}</StatusText>}
    </div>
  );
}
