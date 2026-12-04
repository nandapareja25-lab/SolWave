import { configuredSiteUrl } from "@/lib/site";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Jost } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { SvgDefs } from "@/components/brand/SvgDefs";
import "../globals.css";

const jost = Jost({ subsets: ["latin"], variable: "--font-jost", display: "swap" });

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const site = configuredSiteUrl(); // sin dominio definitivo no se inventa uno
  return {
    ...(site ? { metadataBase: new URL(site) } : {}),
    title: { default: t("title"), template: "%s · Maxlo" },
    description: t("description"),
    openGraph: { siteName: "Maxlo", locale: "es_US", type: "website", title: t("title"), description: t("description") },
    ...(site ? { alternates: { canonical: "/" } } : {}),
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { themeColor: "#141210", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <html lang={locale} className={`${jost.variable} tienda`}>
      <body className="min-h-dvh bg-ivory text-ink antialiased">
        <SvgDefs />
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
