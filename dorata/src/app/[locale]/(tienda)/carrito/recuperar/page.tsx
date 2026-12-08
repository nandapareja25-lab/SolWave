import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { CartLine } from "@/components/tienda/CartProvider";
import { getProduct } from "@/server/catalog";
import { checkRate, clientIp } from "@/server/security/rate-limit";
import { callPublicRpcCoded } from "@/server/supabase/rpc";
import { CartRestore } from "./CartRestore";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("restoreTitle"), robots: { index: false } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Saved = { locale: "es" | "en"; items: { variant_id: string; quantity: number; product_slug: string; category_slug: string }[] } | null;

/** Enlace del recordatorio de carrito: vuelve a poner las piezas guardadas en el carrito (precio y existencias de hoy). */
async function load(t: string | undefined): Promise<{ kind: "bad" | "busy" | "error" | "gone" } | { kind: "ok"; lines: CartLine[]; missing: number }> {
  if (!t || !UUID.test(t)) return { kind: "bad" };
  if (!(await checkRate("lookup", clientIp(await headers()))).allowed) return { kind: "busy" };
  let saved: Saved;
  try { saved = await callPublicRpcCoded<Saved>("public_automation_cart", { p_token: t }); } catch { return { kind: "error" }; }
  if (!saved || saved.items.length === 0) return { kind: "bad" };
  const lines: CartLine[] = [];
  for (const it of saved.items) {
    const p = await getProduct(it.category_slug, it.product_slug);
    const v = p?.variants.find((x) => x.id === it.variant_id);
    if (!p || !v || !v.available) continue;
    lines.push({
      variantId: v.id, productSlug: p.slug, categorySlug: p.categorySlug, name: p.name,
      variantTitle: p.variants.length > 1 ? v.title : null, priceCents: v.priceCents,
      image: { ...p.image, tint: v.swatch ?? p.image.tint }, hasWarranty: p.hasWarranty, qty: it.quantity,
    });
  }
  if (lines.length === 0) return { kind: "gone" };
  return { kind: "ok", lines, missing: saved.items.length - lines.length };
}

export default async function RestoreCartPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ t?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { t } = await searchParams;
  const tr = await getTranslations("pages");
  const r = await load(t?.slice(0, 40));

  const msg = r.kind === "ok" ? null
    : r.kind === "gone" ? { t: tr("restoreGoneT"), b: tr("restoreGoneB") }
    : r.kind === "busy" || r.kind === "error" ? { t: tr("restoreFailT"), b: tr("restoreFailB") }
    : { t: tr("restoreBadT"), b: tr("restoreBadB") };

  return (
    <div className="bg-surface px-4 pb-16 pt-12">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <span className="rise grid size-20 place-items-center rounded-full bg-cream text-gold">
          <ShoppingBag aria-hidden="true" size={34} strokeWidth={1.5} />
        </span>
        {r.kind === "ok" ? (
          <CartRestore lines={r.lines} labels={{
            title: tr("restoreOkT"),
            body: r.missing > 0 ? tr("restoreOkPartial", { count: r.missing }) : tr("restoreOkB"),
            view: tr("restoreView"),
          }} />
        ) : (
          <>
            <h1 className="rise rise-1 mt-6 font-display text-h2">{msg!.t}</h1>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">{msg!.b}</p>
            <Link href="/tienda" className="press mt-8 inline-flex h-11 w-full items-center justify-center rounded-[8px] btn-buy text-[14px] font-semibold">{tr("restoreShop")}</Link>
          </>
        )}
        <Link href="/" className="press mt-4 inline-flex min-h-11 items-center text-[14px] text-ink-2 underline underline-offset-2">{tr("backHome")}</Link>
      </div>
    </div>
  );
}
