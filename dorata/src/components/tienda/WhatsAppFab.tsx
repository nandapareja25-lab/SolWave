"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { whatsappLink } from "@/lib/whatsapp";

/** Lo que el botón nunca debe tapar: texto, enlaces, botones y campos (sobre una foto sí puede quedar). */
const CONTENT = "a,button,input,select,textarea,label,h1,h2,h3,h4,h5,p,li,dt,dd,td,th,figcaption,[role=button]";

/**
 * Botón flotante de WhatsApp. Se aparta (se desvanece) cuando queda encima de texto o de un botón,
 * y vuelve a aparecer cuando debajo solo hay fondo. También se oculta sobre el pie de página,
 * en la página de gracias (tiene su propio WhatsApp) y mientras un formulario marca body[data-fab-hide].
 * Solo aparece cuando la dueña configuró su número.
 */
export function WhatsAppFab({ e164, message, label }: { e164: string | null; message: string; label: string }) {
  const href = whatsappLink(e164, message);
  const ref = useRef<HTMLAnchorElement>(null);
  const [covering, setCovering] = useState(false);
  const onThanks = usePathname()?.includes("/pedido/gracias") ?? false;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      // Puntos del borde y el centro del botón (con 6 px de margen) para detectar qué hay debajo.
      const pad = 6;
      const xs = [r.left - pad, r.left + r.width / 2, r.right + pad];
      const ys = [r.top - pad, r.top + r.height / 2, r.bottom + pad];
      let hit = false;
      for (const x of xs) for (const y of ys) {
        if (hit) break;
        const under = document.elementsFromPoint(x, y).find((n) => n !== el && !el.contains(n));
        if (under && (under.closest(CONTENT) || under.closest("footer"))) hit = true;
      }
      setCovering(hit);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // El contenido cambia sin scroll (carruseles, imágenes que cargan): se revisa también cada segundo.
    const timer = window.setInterval(schedule, 1000);
    return () => { window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); window.clearInterval(timer); if (frame) cancelAnimationFrame(frame); };
  }, [href, onThanks]);

  if (!href || onThanks) return null;
  return (
    <a ref={ref} href={href} target="_blank" rel="noopener noreferrer" aria-label={label}
      className={`wa-fab press fixed bottom-[max(16px,env(safe-area-inset-bottom))] right-4 z-40 grid size-12 place-items-center rounded-full border-[1.5px] border-pink bg-surface text-ink shadow-[0_8px_24px_-10px_rgba(17,17,17,.35)] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${covering ? "pointer-events-none translate-x-3 opacity-0 focus-visible:pointer-events-auto focus-visible:translate-x-0 focus-visible:opacity-100" : ""}`}>
      <MessageCircle aria-hidden="true" size={22} strokeWidth={1.5} />
    </a>
  );
}
