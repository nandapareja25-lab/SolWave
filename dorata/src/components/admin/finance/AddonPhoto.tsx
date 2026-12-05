"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/server/supabase/browser";
import { prepareSingleImage } from "@/components/admin/prepare-image";
import { saveAddonPhoto } from "@/app/admin/(panel)/finanzas/addon-actions";

const IMG_ERR: Record<string, string> = {
  IMAGE_TYPE: "Usa una foto JPG, PNG, WebP o HEIC.", IMAGE_SIZE: "La foto pesa demasiado (máx. 20 MB).", IMAGE_TOO_SMALL: "La foto es muy pequeña: usa una de al menos 800 px.",
};

/** Foto del extra (la que ve la clienta en el carrito). Se optimiza en el navegador y se sube a WebP. */
export function AddonPhoto({ id, url, name }: { id: string; url: string | null; name: string }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const blob = await prepareSingleImage(file, 800);
      const path = `addons/${id}/${crypto.randomUUID()}.webp`;
      const { error } = await supabaseBrowser().storage.from("category-media").upload(path, blob, { contentType: "image/webp", cacheControl: "31536000" });
      if (error) throw new Error("UPLOAD");
      const r = await saveAddonPhoto(id, path);
      setMsg(r ? { ok: r.ok, text: r.message } : null);
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: IMG_ERR[(e as Error).message] ?? "No se pudo subir la foto. Revisa tu conexión e inténtalo de nuevo." });
    } finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  }
  return (
    <div className="flex items-center gap-4">
      {url
        ? <img src={url} alt={`Foto de ${name}`} width={88} height={88} className="size-[88px] shrink-0 rounded-[12px] border border-line bg-surface object-cover" />
        : <span className="grid size-[88px] shrink-0 place-items-center rounded-[12px] border border-dashed border-line text-[12px] text-ink-2">Sin foto</span>}
      <div className="grid min-w-0 gap-1">
        <button type="button" disabled={busy} onClick={() => ref.current?.click()}
          className="press inline-flex h-11 w-fit items-center gap-2 rounded-full border border-ink px-4 text-[14px] font-semibold disabled:opacity-60">
          {busy ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <ImagePlus aria-hidden="true" size={16} />}
          {busy ? "Subiendo…" : url ? "Cambiar foto" : "Subir foto"}
        </button>
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
        {msg ? <p role={msg.ok ? "status" : "alert"} className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>
          : <p className="text-[12px] text-ink-2">Cuadrada, fondo claro. Se ve en el carrito.</p>}
      </div>
    </div>
  );
}
