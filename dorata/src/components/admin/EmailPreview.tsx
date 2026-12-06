"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/** Marco del correo: crece hasta la altura real del contenido (sin cortes ni franjas vacías). */
export function EmailFrame({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(640);
  const fit = () => {
    const doc = ref.current?.contentDocument;
    if (doc?.readyState === "complete" && doc.body) setH(Math.max(320, doc.documentElement.scrollHeight));
  };
  // el srcDoc puede terminar de cargar antes de que React conecte onLoad: medir también al montar
  useEffect(() => {
    const ts = [0, 300, 1000].map((ms) => setTimeout(fit, ms));
    // al cambiar el ancho (girar el celular, redimensionar) el texto se reacomoda: medir de nuevo
    const ro = new ResizeObserver(() => fit());
    if (ref.current) ro.observe(ref.current);
    return () => { ts.forEach(clearTimeout); ro.disconnect(); };
  }, [html]);
  return (
    <iframe ref={ref} key={html} title={title} srcDoc={html} sandbox="allow-same-origin" onLoad={() => { fit(); setTimeout(fit, 400); }}
      style={{ height: h }} className="rise w-full rounded-[16px] border border-line bg-white" />
  );
}

/** En el celular, la lista de correos se elige desde un desplegable agrupado. */
export function EmailPicker({ groups, current, lang }: { groups: { group: string; items: { key: string; label: string }[] }[]; current: string; lang: "es" | "en" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const moved = useRef(false);
  // al terminar de cargar el correo elegido, llevar la vista a la vista previa (sin animar si se pide menos movimiento)
  useEffect(() => {
    if (pending || !moved.current) return;
    moved.current = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("vista-correo")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [pending, current]);
  return (
    <label className="grid gap-2 text-[14px] font-semibold lg:hidden">Correo
      <select value={current} aria-busy={pending} disabled={pending} onChange={(e) => { const v = e.target.value; moved.current = true; start(() => router.push(`/admin/configuracion/correos?t=${v}${lang === "en" ? "&lang=en" : ""}`)); }}
        className="h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-[16px] font-normal disabled:opacity-60">
        {groups.map((g) => (
          <optgroup key={g.group} label={g.group}>
            {g.items.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
