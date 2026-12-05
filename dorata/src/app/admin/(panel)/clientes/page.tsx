import Link from "next/link";
import { ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { PageHeader, btnQuiet, inputCls } from "@/components/admin/ui";
import { formatUSD } from "@/lib/money";

export const metadata = { title: "Clientas" };

const PAGE = 25;
type Row = { id: string; email: string; full_name: string | null; instagram_handle: string | null; phone_e164: string | null;
  anonymized_at: string | null; created_at: string; orders_count: number; spent_cents: number; last_order_at: string | null; total_count: number };

const day = (s: string) => new Date(s).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/New_York" });

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; p?: string }> }) {
  const { sb } = await requireAdmin("staff");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, Number(sp.p) || 1);
  const { data, error } = await sb.rpc("admin_customer_list", { p_search: q || null, p_limit: PAGE, p_offset: (page - 1) * PAGE });
  const rows = (data ?? []) as Row[];
  const total = rows[0]?.total_count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const anyone = q && rows.length === 0 ? ((await sb.from("customers").select("id", { count: "exact", head: true })).count ?? 0) > 0 : true;
  const href = (p: number) => { const u = new URLSearchParams(); if (q) u.set("q", q); if (p > 1) u.set("p", String(p)); const s = u.toString(); return `/admin/clientes${s ? `?${s}` : ""}`; };

  return (
    <>
      <PageHeader title="Clientas" description="Cada persona que te compró por la web o en una venta manual con correo." />

      <form role="search" action="/admin/clientes" className="mb-5 flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar clienta</span>
          <Search aria-hidden="true" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
          <input name="q" defaultValue={q} maxLength={80} placeholder="Nombre, correo o @instagram" className={`${inputCls} pl-10`} />
        </label>
        <button type="submit" className="press inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink">Buscar</button>
      </form>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-danger/40 bg-danger/5 px-4 py-3 text-[14px] text-danger">No pudimos cargar las clientas. <Link href={href(page)} className={btnQuiet}>Reintentar</Link></div>
      ) : rows.length === 0 ? (
        <div className="filete-doble rise rise-1 grid place-items-center rounded-[4px] bg-cream px-6 py-14 text-center">
          <Users aria-hidden="true" size={32} strokeWidth={1.5} className="text-gold-deep" />
          <p className="mt-4 text-[17px] font-semibold">{q ? `Nadie coincide con «${q}»` : "Todavía no hay clientas"}</p>
          <p className="mt-1 max-w-sm text-[14px] text-ink-2">{q && anyone ? "Prueba con menos letras o con otro dato (correo, teléfono o Instagram)." : q ? "Todavía no tienes clientas: aparecen solas con cada compra web y con tus ventas manuales con correo." : "Aparecen solas con cada compra web y con las ventas manuales que registras con correo."}</p>
          {q && anyone && <Link href="/admin/clientes" className="press mt-4 inline-flex h-11 items-center rounded-full border border-line px-5 text-[14px]">Ver todas</Link>}
        </div>
      ) : (
        <>
          <p className="mb-2 text-[13px] text-ink-2 tabular">{total === 1 ? "1 clienta" : `${total} clientas`}{q ? ` para «${q}»` : ""}</p>
          <ul className="divide-y divide-line rounded-[4px] border border-line bg-surface shadow-[0_1px_2px_rgb(89_74_54/.06),0_6px_16px_-10px_rgb(89_74_54/.14)]">
            {rows.map((c, i) => (
              <li key={c.id} className="rise" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                <Link href={`/admin/clientes/${c.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 hover:bg-cream/60">
                  <span className="min-w-0 truncate text-[15px] font-semibold">{c.anonymized_at ? "Clienta anonimizada" : c.full_name ?? c.email}</span>
                  <span className="tabular text-right text-[15px] font-semibold">{formatUSD(c.spent_cents)}</span>
                  <span className="min-w-0 truncate text-[13px] text-ink-2">
                    {c.anonymized_at ? "Datos personales borrados" : [c.full_name ? c.email : null, c.instagram_handle ? `@${c.instagram_handle}` : null].filter(Boolean).join(" · ") || "Sin más datos"}
                  </span>
                  <span className="text-right text-[13px] text-ink-2 tabular">
                    {c.orders_count === 0 ? "Sin compras pagadas" : `${c.orders_count} ${c.orders_count === 1 ? "pedido" : "pedidos"} · ${day(c.last_order_at!)}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {pages > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-center gap-3 text-[14px]">
          {page > 1 ? <Link href={href(page - 1)} aria-label="Página anterior" className="press grid size-11 place-items-center rounded-full border border-line"><ChevronLeft aria-hidden="true" size={18} /></Link> : <span className="size-11" />}
          <span className="tabular">Página {page} de {pages}</span>
          {page < pages ? <Link href={href(page + 1)} aria-label="Página siguiente" className="press grid size-11 place-items-center rounded-full border border-line"><ChevronRight aria-hidden="true" size={18} /></Link> : <span className="size-11" />}
        </nav>
      )}
    </>
  );
}
