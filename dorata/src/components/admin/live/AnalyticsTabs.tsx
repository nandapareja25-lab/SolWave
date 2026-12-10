import Link from "next/link";

/** Pestañas de Analítica: «En vivo» (este momento) e «Historial» (períodos). */
export function AnalyticsTabs({ active }: { active: "live" | "history" }) {
  const tab = (key: "live" | "history", href: string, label: string) => (
    <Link href={href} aria-current={active === key ? "page" : undefined}
      className={`press flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[8px] px-4 text-[14px] font-medium sm:flex-none ${active === key ? "bg-surface text-ink shadow-[0_1px_2px_rgb(89_74_54/.12)]" : "text-ink-2 hover:text-ink"}`}>
      {key === "live" && <span aria-hidden="true" className="size-2 rounded-full bg-success" />}{label}
    </Link>
  );
  return (
    <nav aria-label="Secciones de analítica" className="mb-4 flex gap-1 rounded-[12px] border border-line bg-cream p-1 sm:inline-flex">
      {tab("live", "/admin/en-vivo", "En vivo")}
      {tab("history", "/admin/analitica", "Historial")}
    </nav>
  );
}
