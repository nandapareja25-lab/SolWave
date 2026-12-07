import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CategoryView } from "@/components/catalogo/CategoryView";
import { LegalView } from "@/components/catalogo/LegalView";
import { getCategoryBySlug, getLegalPage } from "@/server/catalog";
import { localeAlternates } from "@/lib/seo";

type Params = { locale: string; slug: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (category) return { title: category.name, description: category.description ?? (await getTranslations("pages"))("categoryDesc", { name: category.name }), alternates: localeAlternates(locale, `/${slug}`) };
  const page = await getLegalPage(slug);
  if (page) return { title: page.title, alternates: localeAlternates(locale, `/${slug}`), robots: page.inReview ? { index: false } : undefined };
  return {};
}

/** Un segmento: categoría (editable en el panel) o página legal (editable). */
export default async function SlugPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ filtro?: string; orden?: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const category = await getCategoryBySlug(slug);
  if (category) return <CategoryView category={category} basePath={`/${slug}`} search={await searchParams} />;
  const page = await getLegalPage(slug);
  if (page) return <LegalView page={page} />;
  notFound();
}
