"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const TABS = [
  { href: "/admin/configuracion", label: "Tienda" },
  { href: "/admin/configuracion/portada", label: "Portada (banners)" },
  { href: "/admin/configuracion/banner", label: "Barra de anuncios" },
  { href: "/admin/configuracion/envios", label: "Envíos" },
  { href: "/admin/configuracion/garantias", label: "Garantías" },
  { href: "/admin/configuracion/stripe", label: "Stripe" },
  { href: "/admin/configuracion/google", label: "Google Shopping" },
  { href: "/admin/configuracion/legal", label: "Legal y privacidad" },
  { href: "/admin/configuracion/correos", label: "Correos" },
];

export function ConfigTabs() {
  const path = usePathname();
  const list = useRef<HTMLUListElement>(null);
  // En celular la fila se desplaza: la pestaña actual siempre queda a la vista.
  useEffect(() => { list.current?.querySelector<HTMLElement>("[aria-current=page]")?.scrollIntoView({ inline: "center", block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [path]);
  return (
    <nav aria-label="Secciones de configuración" className="mb-6">
      <ul ref={list} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [mask-image:linear-gradient(90deg,transparent,#000_16px,#000_calc(100%-16px),transparent)] sm:mx-0 sm:[mask-image:none] sm:flex-wrap sm:overflow-visible sm:px-0">
        {TABS.map((t) => {
          const on = t.href === "/admin/configuracion" ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={`press flex h-10 items-center whitespace-nowrap rounded-full border px-4 text-[14px] ${on ? "border-pink bg-pink-soft font-semibold text-ink" : "border-line bg-surface"}`}>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
