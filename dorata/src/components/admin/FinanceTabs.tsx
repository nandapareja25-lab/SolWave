"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

const TABS = [
  { href: "/admin/finanzas", label: "Resumen" },
  { href: "/admin/finanzas/precios", label: "Precios" },
  { href: "/admin/finanzas/compras", label: "Compras" },
  { href: "/admin/finanzas/gastos", label: "Gastos" },
  { href: "/admin/finanzas/materiales", label: "Materiales" },
  { href: "/admin/finanzas/empaques", label: "Empaques" },
  { href: "/admin/finanzas/publicidad", label: "Publicidad" },
  { href: "/admin/finanzas/contabilidad", label: "Contabilidad" },
  { href: "/admin/finanzas/impuestos", label: "Impuestos" },
  { href: "/admin/finanzas/mercado", label: "Mercado" },
  { href: "/admin/finanzas/ajustes", label: "Ajustes" },
];

/** Una fila de pestañas. En el celular se desliza y la pestaña actual se lleva a la vista (con un desvanecido a la derecha que avisa que hay más). */
export function FinanceTabs() {
  const path = usePathname();
  const ref = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: true });
  const measure = () => { const b = ref.current; if (b) setMore({ left: b.scrollLeft > 4, right: b.scrollLeft + b.clientWidth < b.scrollWidth - 4 }); };
  // Centra la pestaña actual midiendo en pantalla (no con offsetLeft, que depende del contenedor y la dejaba cortada).
  useEffect(() => {
    const box = ref.current; const el = box?.querySelector<HTMLElement>("[aria-current=page]");
    if (box && el) { const b = box.getBoundingClientRect(), e = el.getBoundingClientRect(); box.scrollLeft += e.left - b.left - (b.width - e.width) / 2; }
    measure();
  }, [path]);
  return (
    <nav aria-label="Secciones de finanzas" className="relative -mx-4 mb-5 sm:mx-0">
      <ul ref={ref} onScroll={measure} className="flex scroll-px-4 gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {TABS.map((t) => {
          const on = t.href === "/admin/finanzas" ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href} className="shrink-0">
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={`press flex h-10 items-center justify-center whitespace-nowrap rounded-full border px-4 text-[14px] transition-colors duration-200 motion-reduce:transition-none ${on ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface"}`}>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
      {more.left && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-ivory sm:hidden" />}
      {more.right && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 flex w-12 items-center justify-end bg-gradient-to-l from-ivory from-40% pr-1 text-ink-2 sm:hidden"><ChevronRight size={18} /></span>}
    </nav>
  );
}
