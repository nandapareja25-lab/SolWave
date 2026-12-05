import { getTranslations } from "next-intl/server";
import { Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/brand/Logo";
import { CartButton, MenuButton } from "./HeaderActions";
import { getLegalPages, getNavCategories, getStoreSettings } from "@/server/catalog";

export async function Header({ canSell }: { canSell: boolean }) {
  const [t, f, categories, settings, legal] = await Promise.all([getTranslations("nav"), getTranslations("footer"), getNavCategories(), getStoreSettings(), getLegalPages()]);
  // Mismas entradas de Ayuda que el pie; las páginas solo aparecen cuando están publicadas.
  const HELP: [string, string][] = [["faq", "faq"], ["warranty", "warranty"], ["shipping", "shipping"], ["returns", "returns"], ["care", "care"]];
  const help = [{ slug: "mi-pedido", title: f("myOrder") }, { slug: "contacto", title: f("contact") },
    ...HELP.flatMap(([kind, key]) => { const p = legal.find((x) => x.kind === kind); return p ? [{ slug: p.slug, title: f(key) }] : []; })];
  const labels = {
    menu: t("menu"), close: t("close"), language: t("language"), categories: t("categories"), help: t("help"), shop: t("shop"), home: t("home"),
    cart: t("cart"), search: t("search"), cartWithCount: t("cartWithCount", { count: 999 }).replace("999", "#"),
  };
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 text-ink backdrop-blur supports-[backdrop-filter]:bg-surface/90">
      <div className="mx-auto grid h-[68px] max-w-6xl grid-cols-[96px_1fr_96px] items-center px-2">
        <MenuButton categories={categories.map(({ slug, name }) => ({ slug, name }))} help={help} settings={settings} labels={labels} />
        <Link href="/" aria-label={t("home")} className="justify-self-center">
          <Logo logoUrl={settings.logoUrl} tone="dark" size="sm" />
        </Link>
        <div className="flex items-center justify-self-end">
          <Link href="/tienda#buscar" aria-label={labels.search} className="press grid size-11 place-items-center rounded-full">
            <Search aria-hidden="true" size={21} strokeWidth={1.5} />
          </Link>
          {canSell && <CartButton labels={labels} />}
        </div>
      </div>
    </header>
  );
}
