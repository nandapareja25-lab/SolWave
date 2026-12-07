import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CategoryView } from "@/components/catalogo/CategoryView";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: "category" }))("allProducts"), alternates: localeAlternates(locale, "/tienda") };
}

export default async function ShopPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ filtro?: string; orden?: string; buscar?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CategoryView category={null} basePath="/tienda" search={await searchParams} />;
}
