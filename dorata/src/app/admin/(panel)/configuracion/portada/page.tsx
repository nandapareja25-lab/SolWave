import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, btnPrimary } from "@/components/admin/ui";
import { createBanner } from "./actions";

export const metadata = { title: "Portada" };

type Row = { id: string; title: Record<string, string>; image_desktop: string | null; image_mobile: string | null; is_active: boolean; sort_order: number; href: string; starts_at: string | null; ends_at: string | null };

export default async function HomeBannersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const { error } = await searchParams;
  const { data } = await sb.from("home_banners").select("id,title,image_desktop,image_mobile,is_active,sort_order,href,starts_at,ends_at").order("sort_order").order("created_at");
  const rows = (data ?? []) as Row[];
  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/category-media/`;
  const now = Date.now();
  const status = (r: Row) => !r.is_active ? ["Oculto", "bg-line/60 text-ink-2"] : r.starts_at && Date.parse(r.starts_at) > now ? ["Programado", "bg-gold/15 text-gold-deep"]
    : r.ends_at && Date.parse(r.ends_at) <= now ? ["Terminado", "bg-line/60 text-ink-2"] : ["Se ve en la portada", "bg-success/10 text-success"];
  return (
    <div className="grid gap-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-xl text-[14px] text-ink-2">Banners publicitarios a todo el ancho al inicio de la tienda. Cada uno lleva una imagen para <strong>computadora</strong> (panorámica) y otra para <strong>celular</strong> (vertical). Pueden llevar título, texto y botón encima, o ser una imagen ya diseñada por ti. Se muestran en el orden de la lista y van pasando solos.</p>
          <form action={createBanner}><button type="submit" className={btnPrimary}><Plus aria-hidden="true" size={16} />Nuevo banner</button></form>
        </div>
        {error && <p role="alert" className="mt-3 text-[14px] text-danger">No se pudo crear el banner. Intenta de nuevo.</p>}
      </Card>
      {rows.length === 0 ? (
        <Card><p className="text-[15px]">Aún no hay banners. Mientras tanto la portada muestra el título de la tienda con la primera foto de tus joyas.</p></Card>
      ) : (
        <ul className="grid gap-3">
          {rows.map((r) => {
            const [label, cls] = status(r);
            const img = r.image_desktop ?? r.image_mobile;
            return (
              <li key={r.id}>
                <Link href={`/admin/configuracion/portada/${r.id}`} className="press flex items-center gap-4 rounded-[12px] border border-line bg-surface p-3 hover:border-ink-3">
                  {img ? <img src={base + img} alt="" className="h-16 w-28 shrink-0 rounded-[8px] object-cover" /> : <span className="grid h-16 w-28 shrink-0 place-items-center rounded-[8px] bg-pink-soft text-[12px] text-ink-2">Sin foto</span>}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-semibold">{r.title.es || "Banner sin título"}</p>
                    <p className="text-[13px] text-ink-2">Lleva a {r.href} · {r.image_desktop ? "✓" : "falta"} computadora · {r.image_mobile ? "✓" : "falta"} celular</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${cls}`}>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
