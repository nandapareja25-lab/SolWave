import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/tienda/ProductCard";
import { getWarrantyPolicies, hasLegalPage, listProducts } from "@/server/catalog";
import { definedByDuration, formatWarranty } from "@/lib/warranty";
import { cleanQuery, SEARCH_MAX } from "@/lib/search";
import { Search as SearchIcon, ShieldCheck, X } from "lucide-react";
import { ShopToolbar } from "./ShopToolbar";
import type { Category, ProductQuery } from "@/server/types";

type Search = { filtro?: string; orden?: string; buscar?: string; tipo?: string };

/** Tipos que se filtran dentro de una categoría (etiquetas del producto). Solo se muestran los que tienen piezas. */
export const TYPE_TAGS = ["tejida", "neopreno", "balineria", "oro-laminado", "topitos", "artesanal"] as const;

export function parseQuery(sp: Search): Pick<ProductQuery, "filter" | "sort"> {
  const filter = sp.filtro === "nuevos" ? "new" : sp.filtro === "oferta" ? "sale" : undefined;
  const sort = sp.orden === "nuevos" ? "new" : sp.orden === "precio-asc" ? "price-asc" : sp.orden === "precio-desc" ? "price-desc" : "featured";
  return { filter, sort };
}

/** Listado con filtros visibles (chips) y orden, guardados en la URL (se pueden compartir). */
export async function CategoryView({ category, basePath, search, collection = false }: { category: Category | null; basePath: string; search: Search; collection?: boolean }) {
  const t = await getTranslations("category");
  const { filter, sort } = parseQuery(search);
  // El buscador vive solo en "Toda la tienda" (sin categoría): busca en todo el catálogo publicado.
  const searchable = !category && !collection;
  const query = searchable ? cleanQuery(search.buscar) : null;
  const tipo = (TYPE_TAGS as readonly string[]).includes(search.tipo ?? "") ? search.tipo : undefined;
  const base = collection ? { collectionSlug: category?.slug, filter, sort } : { categorySlug: category?.slug, filter, sort, search: query ?? undefined };
  const products = await listProducts({ ...base, type: tipo });
  const present = category && !collection ? new Set((await listProducts({ categorySlug: category.slug })).flatMap((p) => p.tags)) : new Set<string>();
  const types = TYPE_TAGS.filter((k) => present.has(k));
  // Línea de garantía: qué cubre (pérdida de color y defectos de fabricación) con las duraciones reales del panel.
  const [policies, warrantyPage] = await Promise.all([getWarrantyPolicies(), hasLegalPage("garantia")]);
  const byLen = definedByDuration(policies);
  const lang = (await getLocale()) === "en" ? "en" : "es";
  const warrantyLine = byLen.length >= 2 ? t("warrantyLine", { short: formatWarranty(byLen[0]!.months, lang), long: formatWarranty(byLen.at(-1)!.months, lang) }) : null;
  const title = query ? t("resultsFor", { query }) : category?.name ?? t("allProducts");
  const qs = (next: Partial<Search>) => {
    const merged = { ...search, ...next };
    const params = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as [string, string][]);
    const str = params.toString();
    return str ? `${basePath}?${str}` : basePath;
  };
  const filters = [
    { key: undefined, label: t("all") },
    ...(category?.autoRule !== "new" ? [{ key: "nuevos", label: t("onlyNew") }] : []),
    ...(category?.autoRule !== "sale" ? [{ key: "oferta", label: t("onlySale") }] : []),
  ];
  const sorts = [
    { key: undefined, label: t("sortFeatured") },
    { key: "nuevos", label: t("sortNew") },
    { key: "precio-asc", label: t("sortPriceAsc") },
    { key: "precio-desc", label: t("sortPriceDesc") },
  ];

  return (
    <>
      <header className="mx-auto max-w-7xl px-4 pt-5 md:px-6 md:pt-8">
        <nav aria-label={t("breadcrumb")} className="text-[12px] text-ink-2"><Link href="/" className="underline-offset-2 hover:underline">{t("home")}</Link> <span aria-hidden="true">/</span> {title}</nav>
        <div className="mt-1 flex items-end justify-between gap-3">
          <h1 className="font-display text-[26px] leading-tight md:text-[34px]">{title}</h1>
          <p className="shrink-0 pb-1 text-[13px] text-ink-2" aria-live="polite">{t("count", { count: products.length })}</p>
        </div>
        {warrantyLine && (
          <p className="mt-2 flex items-start gap-2 text-[13px] leading-snug text-ink-2">
            <ShieldCheck aria-hidden="true" size={16} strokeWidth={1.6} className="mt-px shrink-0 text-gold-deep" />
            <span>{warrantyLine}{warrantyPage && <>{" "}<Link href="/garantia" className="font-semibold text-ink underline decoration-pink decoration-2 underline-offset-4">{t("warrantyLink")}</Link></>}</span>
          </p>
        )}
      </header>

      <div className="mx-auto max-w-7xl md:px-2">
        {searchable && (
          <form role="search" action={basePath} method="get" className="px-4 pt-4">
            {search.filtro && <input type="hidden" name="filtro" value={search.filtro} />}
            {search.orden && <input type="hidden" name="orden" value={search.orden} />}
            <label htmlFor="buscar" className="sr-only">{t("searchLabel")}</label>
            <div className="flex h-11 items-center gap-2 rounded-[8px] border border-line bg-surface pl-3 pr-1 focus-within:border-ink-3">
              <SearchIcon aria-hidden="true" size={18} strokeWidth={1.5} className="shrink-0 text-ink-3" />
              <input id="buscar" name="buscar" type="search" defaultValue={query ?? ""} maxLength={SEARCH_MAX} enterKeyHint="search" autoComplete="off"
                placeholder={t("searchPlaceholder")} className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3" />
              {query && <Link href={qs({ buscar: undefined })} aria-label={t("searchClear")} className="press grid size-9 shrink-0 place-items-center rounded-[6px] text-ink-2"><X aria-hidden="true" size={18} strokeWidth={1.5} /></Link>}
              <button type="submit" className="press h-9 shrink-0 rounded-[6px] bg-pink-soft px-4 text-[13px] font-semibold text-ink hover:bg-pink">{t("searchSubmit")}</button>
            </div>
          </form>
        )}
        <ShopToolbar
          groups={[
            ...(types.length > 0 ? [{ label: t("typeFilter"), options: [{ label: t("allTypes"), href: qs({ tipo: undefined }), active: !tipo },
              ...types.map((k) => ({ label: t(`types.${k}`), href: qs({ tipo: k }), active: tipo === k }))] }] : []),
            { label: t("show"), options: filters.map((f) => ({ label: f.label, href: qs({ filtro: f.key }), active: search.filtro === f.key || (!search.filtro && !f.key) })) },
          ]}
          sort={sorts.map((o) => ({ label: o.label, href: qs({ orden: o.key }), active: search.orden === o.key || (!search.orden && !o.key) }))}
          activeCount={(tipo ? 1 : 0) + (filter ? 1 : 0)}
          clearHref={qs({ tipo: undefined, filtro: undefined })}
          labels={{ filter: t("filterBtn"), sortBy: t("sortBy"), close: t("closeFilters"), clear: t("clearFilters"), showProducts: t("showProducts", { count: products.length }), filters: t("filters") }}
        />

        {products.length === 0 ? (
          <div className="mx-4 mt-8 flex flex-col items-center rounded-[16px] border border-line bg-surface px-6 py-12 text-center">
            <div className="grid size-16 place-items-center rounded-full bg-pink-soft"><SearchIcon aria-hidden="true" size={24} strokeWidth={1.5} /></div>
            <h2 className="mt-6 font-display text-[20px]">{query ? t("searchEmptyTitle") : t("emptyTitle")}</h2>
            <p className="mt-2 max-w-xs text-[15px] text-ink-2">{query ? t("searchEmptyBody") : t("emptyBody")}</p>
            <div className="mt-6 flex flex-col gap-2">
              {(search.filtro || search.orden || search.tipo || query) && <Link href={basePath} className="press btn-secondary flex h-11 items-center justify-center rounded-[8px] px-6 text-[14px] font-semibold">{query ? t("searchClear") : t("clearFilters")}</Link>}
              <Link href="/tienda" className="press flex h-11 items-center justify-center rounded-[8px] btn-primary px-6 text-[14px] font-semibold">{t("emptyCta")}</Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 px-4 pb-16 pt-5 md:grid-cols-4 md:gap-x-5 md:gap-y-8">
            {products.map((p, i) => <ProductCard key={p.id} product={p} priority={i < 2} />)}
          </div>
        )}
      </div>
    </>
  );
}
