"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { whatsappLink } from "@/lib/whatsapp";

/** Se oculta mientras hay un formulario abierto que marca body[data-fab-hide] (no tapa sus botones).
 * Solo aparece cuando la dueña configuró su número. Se oculta sobre el pie de página para no tapar enlaces. */
export function WhatsAppFab({ e164, message, label }: { e164: string | null; message: string; label: string }) {
  const href = whatsappLink(e164, message);
  const [hidden, setHidden] = useState(false);
  // La página de gracias tiene su propio WhatsApp en contexto: el botón flotante taparía el total.
  const onThanks = usePathname()?.includes("/pedido/gracias") ?? false;
  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer) return;
    const io = new IntersectionObserver(([e]) => setHidden(!!e?.isIntersecting), { rootMargin: "0px 0px -40px 0px" });
    io.observe(footer);
    return () => io.disconnect();
  }, []);
  if (!href || onThanks) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} aria-hidden={hidden || undefined} tabIndex={hidden ? -1 : undefined}
      className={`wa-fab press fixed bottom-[max(16px,env(safe-area-inset-bottom))] right-4 z-40 grid size-12 place-items-center rounded-full border-[1.5px] border-pink bg-surface text-ink shadow-[0_8px_24px_-10px_rgba(17,17,17,.35)] transition-[opacity,transform] duration-200 ${hidden ? "pointer-events-none translate-y-4 opacity-0" : ""}`}>
      <MessageCircle aria-hidden="true" size={22} strokeWidth={1.5} />
    </a>
  );
}
