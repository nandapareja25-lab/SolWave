import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { BannerEditor, type BannerData } from "@/components/admin/BannerEditor";

export const metadata = { title: "Banner de portada" };

export default async function BannerEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { sb } = await requireAdmin("admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data }, { data: cats }] = await Promise.all([
    sb.from("home_banners").select("id,title,subtitle,cta_label,href,image_desktop,image_mobile,text_tone,sort_order,is_active,starts_at,ends_at,show_text,text_position,text_position_mobile").eq("id", id).maybeSingle(),
    sb.from("categories").select("category_translations(locale,name,slug)").eq("is_visible", true).order("sort_order"),
  ]);
  if (!data) notFound();
  const links = [{ href: "/tienda", label: "Todas las joyas" }, ...((cats ?? []) as { category_translations: { locale: string; name: string; slug: string }[] }[])
    .map((c) => c.category_translations.find((t) => t.locale === "es")).filter((t): t is { locale: string; name: string; slug: string } => !!t)
    .map((t) => ({ href: `/${t.slug}`, label: t.name }))];
  return (
    <>
      <Link href="/admin/configuracion/portada" className="press mb-3 inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Banners</Link>
      <BannerEditor banner={data as BannerData} links={links} storageBase={`${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/category-media/`} />
    </>
  );
}
