"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link2, Loader2 } from "lucide-react";
import { CopyButton } from "@/components/admin/CopyButton";

/** Enlace del anuncio (con utm_campaign) listo para copiar, o el botón para crearlo en campañas antiguas. */
export function CampaignLink({ id, link, create }: {
  id: string; link: string | null; create: (id: string) => Promise<{ ok: boolean; message: string } | null>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  if (!link) {
    return (
      <div className="mt-2">
        <button type="button" disabled={pending} onClick={() => start(async () => { const r = await create(id); if (r?.ok) router.refresh(); else setMsg(r?.message ?? "No se pudo crear el enlace."); })}
          className="press inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-line bg-surface px-4 text-[14px] font-semibold disabled:opacity-60">
          {pending ? <Loader2 aria-hidden="true" size={15} className="animate-spin motion-reduce:animate-none" /> : <Link2 aria-hidden="true" size={15} />}
          Crear enlace para el anuncio
        </button>
        {msg && <p role="alert" className="mt-1 text-[13px] text-danger">{msg}</p>}
      </div>
    );
  }
  return (
    <div className="mt-2 grid gap-2">
      <p className="break-all rounded-[8px] bg-ivory px-3 py-2 font-mono text-[12px] leading-[1.5] text-ink-2">{link}</p>
      <CopyButton text={link} label="Copiar enlace del anuncio" className="press inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border border-line bg-surface px-4 text-[14px] font-semibold sm:w-auto sm:justify-self-start" />
    </div>
  );
}
