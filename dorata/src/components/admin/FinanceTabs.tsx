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

export function FinanceTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Secciones de finanzas" className="-mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-2">
        {TABS.map((t) => {
          const on = t.href === "/admin/finanzas" ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href} className="shrink-0">
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={`press flex h-11 items-center whitespace-nowrap rounded-full border px-4 text-[14px] ${on ? "border-ink bg-ink font-semibold text-on-dark" : "border-line bg-surface"}`}>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
