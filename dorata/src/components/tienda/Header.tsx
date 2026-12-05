import { getTranslations } from "next-intl/server";
import { Heart, Search } from "lucide-react";
import { FavoritesCount } from "./Favorites";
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
  const nav = categories.map(({ slug, name }) => ({ slug, name }));
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 text-ink backdrop-blur supports-[backdrop-filter]:bg-surface/90">
      <div className="mx-auto grid h-[68px] max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-2 md:h-[96px] md:grid-cols-[auto_1fr_auto] md:gap-8 md:px-6">
        <div className="md:hidden"><MenuButton categories={nav} help={help} settings={settings} labels={labels} /></div>
        <Link href="/" aria-label={t("home")} className="justify-self-center md:justify-self-start">
          <Logo logoUrl={settings.logoUrl} tone="dark" size="header" />
        </Link>
        <nav aria-label={labels.categories} className="hidden justify-center md:flex">
          <ul className="flex items-center gap-1">
            <li><Link href="/tienda" className="inline-flex h-11 items-center rounded-[8px] px-4 text-[15px] font-semibold hover:bg-pink-soft">{labels.shop}</Link></li>
            {nav.map((c) => (
              <li key={c.slug}><Link href={`/${c.slug}`} className="inline-flex h-11 items-center rounded-[8px] px-4 text-[15px] font-semibold hover:bg-pink-soft">{c.name}</Link></li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center justify-self-end">
          <Link href="/tienda#buscar" aria-label={labels.search} className="press grid size-11 place-items-center rounded-full hover:bg-pink-soft">
            <Search aria-hidden="true" size={21} strokeWidth={1.5} />
          </Link>
          <Link href="/favoritos" aria-label={t("favorites")} className="press relative grid size-11 place-items-center rounded-full hover:bg-pink-soft">
            <Heart aria-hidden="true" size={21} strokeWidth={1.5} /><FavoritesCount />
          </Link>
          {canSell && <CartButton labels={labels} />}
          <div className="hidden md:block"><MenuButton categories={nav} help={help} settings={settings} labels={labels} /></div>
        </div>
      </div>
    </header>
  );
}
