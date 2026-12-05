import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Heart } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/tienda/ProductCard";
import { FavoritesGrid } from "@/components/tienda/Favorites";
import { listProducts } from "@/server/catalog";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("home"))("favoritesTitle"), robots: { index: false } };
}

/** Favoritos guardados en este navegador (sin cuenta). */
export default async function FavoritesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, products] = await Promise.all([getTranslations("home"), listProducts()]);
  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 md:px-6 md:pt-10">
      <h1 className="mb-5 font-display text-[26px] md:text-[34px]">{t("favoritesTitle")}</h1>
      <FavoritesGrid
        items={products.map((p) => ({ id: p.id, node: <ProductCard product={p} /> }))}
        empty={
          <div className="flex flex-col items-center rounded-[18px] bg-pink-soft px-6 py-12 text-center">
            <Heart aria-hidden="true" size={32} strokeWidth={1.5} />
            <p className="mt-4 max-w-xs text-[15px] text-ink-2">{t("favoritesEmpty")}</p>
            <Link href="/tienda" className="press mt-5 inline-flex h-12 items-center rounded-full bg-ink px-6 text-[15px] font-bold text-on-ink">{t("favoritesCta")}</Link>
          </div>
        }
      />
    </div>
  );
}
