"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Monitor, Smartphone } from "lucide-react";
import { ActionForm } from "@/components/admin/forms";
import { Card, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { supabaseBrowser } from "@/server/supabase/browser";
import { prepareSingleImage } from "./prepare-image";
import { deleteBanner, saveBanner, saveBannerImage } from "@/app/admin/(panel)/configuracion/portada/actions";

export type BannerData = {
  id: string; title: Record<string, string>; subtitle: Record<string, string>; cta_label: Record<string, string>; href: string;
  image_desktop: string | null; image_mobile: string | null; text_tone: "dark" | "light"; sort_order: number; is_active: boolean;
  starts_at: string | null; ends_at: string | null;
  show_text: boolean; text_position: "left" | "center" | "right"; text_position_mobile: "top" | "bottom";
};

const IMG_ERR: Record<string, string> = {
  IMAGE_TYPE: "Usa una foto JPG, PNG, WebP o HEIC.", IMAGE_SIZE: "La foto pesa demasiado (máx. 20 MB).", IMAGE_TOO_SMALL: "La foto es muy pequeña: usa una de al menos 800 px.",
};

function PhotoSlot({ id, which, path, base, title, hint, Icon, ratio }: {
  id: string; which: "desktop" | "mobile"; path: string | null; base: string; title: string; hint: string; Icon: typeof Monitor; ratio: string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const blob = await prepareSingleImage(file, which === "desktop" ? 2000 : 1200);
      const p = `banners/${id}/${which}-${crypto.randomUUID()}.webp`;
      const { error } = await supabaseBrowser().storage.from("category-media").upload(p, blob, { contentType: "image/webp", cacheControl: "31536000" });
      if (error) throw new Error("UPLOAD");
      const r = await saveBannerImage(id, which, p);
      setMsg(r ? { ok: r.ok, text: r.message } : null);
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: IMG_ERR[(e as Error).message] ?? "No se pudo subir la foto. Revisa tu conexión e inténtalo de nuevo." });
    } finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  }
  return (
    <div className="grid content-start gap-2">
      <p className="flex items-center gap-2 text-[14px] font-semibold"><Icon aria-hidden="true" size={16} />{title}</p>
      <div className={`relative overflow-hidden rounded-[10px] border border-line bg-pink-soft ${ratio}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- vista previa de la foto subida */}
        {path ? <img src={base + path} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <span className="absolute inset-0 grid place-items-center text-[13px] text-ink-2">Sin foto</span>}
      </div>
      <span className={helpCls}>{hint}</span>
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="press inline-flex h-11 w-fit items-center gap-2 rounded-full border border-ink px-4 text-[14px] font-semibold disabled:opacity-60">
        {busy ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <ImagePlus aria-hidden="true" size={16} />}{busy ? "Subiendo…" : path ? "Cambiar foto" : "Subir foto"}
      </button>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}

/** Editor de un banner de portada: fotos (computadora y celular), textos en español e inglés, enlace y visibilidad. */
export function BannerEditor({ banner: b, links, storageBase }: { banner: BannerData; links: { href: string; label: string }[]; storageBase: string }) {
  const [confirm, setConfirm] = useState(false);
  const day = (v: string | null) => (v ? v.slice(0, 10) : "");
  const known = links.some((l) => l.href === b.href);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <Card title="Fotos" step={1}>
        <div className="grid gap-6 sm:grid-cols-[1.6fr_1fr]">
          <PhotoSlot id={b.id} which="desktop" path={b.image_desktop} base={storageBase} title="Computadora" hint="Panorámica, ideal 2400 × 900 px (proporción 8:3). Deja espacio tranquilo donde irá el texto." Icon={Monitor} ratio="aspect-[8/3]" />
          <PhotoSlot id={b.id} which="mobile" path={b.image_mobile} base={storageBase} title="Celular" hint="Vertical, ideal 1080 × 1350 px (4:5). Deja aire arriba o abajo para el texto." Icon={Smartphone} ratio="aspect-[4/5]" />
        </div>
        <p className="mt-4 text-[13px] text-ink-2">Usa solo fotos propias o autorizadas por D&apos;Lujo. Si falta una de las dos, se usa la otra.</p>
      </Card>
      <Card title="Textos y enlace" step={2}>
        <ActionForm action={saveBanner} submitLabel="Guardar banner">
          <input type="hidden" name="id" value={b.id} />
          <label className="flex min-h-11 items-center gap-2 text-[15px] font-semibold"><input type="checkbox" name="is_active" defaultChecked={b.is_active} className="size-5 accent-ink" />Mostrar en la portada</label>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-[14px] font-semibold">Tipo de banner</legend>
            <label className="flex min-h-11 items-start gap-3 rounded-[10px] border border-line p-3 text-[14px]"><input type="radio" name="show_text" value="on" defaultChecked={b.show_text} className="mt-0.5 size-5 accent-ink" />
              <span><b className="block">Con texto y botón sobre la imagen</b><span className="text-ink-2">La tienda escribe el título, el texto y el botón encima de tu foto.</span></span></label>
            <label className="flex min-h-11 items-start gap-3 rounded-[10px] border border-line p-3 text-[14px]"><input type="radio" name="show_text" value="off" defaultChecked={!b.show_text} className="mt-0.5 size-5 accent-ink" />
              <span><b className="block">Solo la imagen (banner ya diseñado por ti)</b><span className="text-ink-2">No se agrega nada encima. Toda la imagen lleva al enlace. El título se usa solo como descripción para lectores de pantalla.</span></span></label>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelCls}>Título<input name="title_es" maxLength={70} defaultValue={b.title.es ?? ""} placeholder="Ej.: Nueva colección" className={inputCls} /></label>
            <label className={labelCls}>Título en inglés<input name="title_en" maxLength={70} defaultValue={b.title.en ?? ""} placeholder="Ej.: New collection" className={inputCls} /></label>
            <label className={labelCls}>Texto corto<input name="subtitle_es" maxLength={140} defaultValue={b.subtitle.es ?? ""} className={inputCls} /></label>
            <label className={labelCls}>Texto corto en inglés<input name="subtitle_en" maxLength={140} defaultValue={b.subtitle.en ?? ""} className={inputCls} /></label>
            <label className={labelCls}>Botón<input name="cta_es" maxLength={30} defaultValue={b.cta_label.es ?? ""} placeholder="Ej.: Ver colección" className={inputCls} /></label>
            <label className={labelCls}>Botón en inglés<input name="cta_en" maxLength={30} defaultValue={b.cta_label.en ?? ""} placeholder="Ej.: Shop now" className={inputCls} /></label>
          </div>
          <span className={helpCls}>Todo es opcional: si la foto ya lleva el mensaje, deja los textos vacíos.</span>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelCls}>Al tocar, lleva a
              <select name="href" defaultValue={b.href} className={inputCls}>
                {!known && <option value={b.href}>{b.href}</option>}
                {links.map((l) => <option key={l.href} value={l.href}>{l.label}</option>)}
              </select>
            </label>
            <label className={labelCls}>Color del texto
              <select name="text_tone" defaultValue={b.text_tone} className={inputCls}><option value="dark">Negro (fotos claras)</option><option value="light">Blanco (fotos oscuras)</option></select>
            </label>
            <label className={labelCls}>Posición del texto en computadora
              <select name="text_position" defaultValue={b.text_position} className={inputCls}><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select>
            </label>
            <label className={labelCls}>Posición del texto en celular
              <select name="text_position_mobile" defaultValue={b.text_position_mobile} className={inputCls}><option value="bottom">Abajo</option><option value="top">Arriba</option></select>
            </label>
            <label className={labelCls}>Desde (opcional)<input type="date" name="starts_at" defaultValue={day(b.starts_at)} className={inputCls} /></label>
            <label className={labelCls}>Hasta (opcional)<input type="date" name="ends_at" defaultValue={day(b.ends_at)} className={inputCls} /></label>
            <label className={labelCls}>Orden<input type="number" name="sort_order" min={0} max={10000} defaultValue={b.sort_order} className={inputCls} /><span className={helpCls}>Menor número = aparece primero.</span></label>
          </div>
        </ActionForm>
        <div className="mt-6 border-t border-line pt-4">
          {confirm ? (
            <ActionForm action={deleteBanner} submitLabel="Sí, eliminar banner" danger>
              <input type="hidden" name="id" value={b.id} />
              <p className="text-[14px]">Se borran también sus fotos. No se puede deshacer.</p>
            </ActionForm>
          ) : <button type="button" onClick={() => setConfirm(true)} className="press min-h-11 text-[14px] font-semibold text-danger underline underline-offset-4">Eliminar banner</button>}
        </div>
      </Card>
    </div>
  );
}
