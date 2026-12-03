"use client";

import { usePathname } from "next/navigation";
import { PageHeader } from "./ui";

/** En el Resumen, el título grande. En las subpáginas del celular se oculta: las pestañas ya dicen dónde estás y el título de la página (la pieza, la compra) es el protagonista. */
export function FinanceHeader() {
  const sub = usePathname() !== "/admin/finanzas";
  return (
    <>
      {sub && <h1 className="sr-only sm:hidden">Finanzas</h1>}
      <div className={sub ? "max-sm:hidden" : ""}>
        <PageHeader title="Finanzas" />
      </div>
    </>
  );
}
