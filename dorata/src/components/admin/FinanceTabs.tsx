"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/admin/finanzas", label: "Resumen" },
  { href: "/admin/finanzas/precios", label: "Precios" },
  { href: "/admin/finanzas/compras", label: "Compras" },
  { href: "/admin/finanzas/materiales", label: "Materiales" },
  { href: "/admin/finanzas/mercado", label: "Mercado" },
  { href: "/admin/finanzas/ajustes", label: "Ajustes" },
];

/** Las 6 secciones siempre visibles: 2 filas de 3 en el celular (nada escondido a la derecha), una fila desde tablet. */
export function FinanceTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Secciones de finanzas" className="mb-6">
      <ul className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
        {TABS.map((t) => {
          const on = t.href === "/admin/finanzas" ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href} className="min-w-0">
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={`press flex h-11 items-center justify-center whitespace-nowrap rounded-full border px-3 text-[14px] sm:px-4 ${on ? "border-ink bg-ink font-semibold text-on-dark" : "border-line bg-surface"}`}>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
