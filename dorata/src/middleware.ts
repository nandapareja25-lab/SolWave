import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { routing } from "@/i18n/routing";
import { detectHomeLocale, LANG_COOKIE, linkLocaleTarget } from "@/lib/locale-detect";
import { decideRoute } from "@/lib/store-mode";
import { fetchStoreMode, hashPreviewToken, isAlwaysPublic, PREVIEW_COOKIE, previewCookieValue } from "@/server/store-mode";

const intl = createIntlMiddleware(routing);

/**
 * 1) Vista previa: /?vista_previa=TOKEN (STORE_PREVIEW_TOKEN) deja a la dueña ver la tienda real
 *    aunque esté en Próximamente o Mantenimiento.
 * 2) Modo de la tienda (desde el panel): reescribe a /proximamente o /mantenimiento.
 * 3) Idioma (next-intl): español sin prefijo; la portada abre en el idioma guardado o el del navegador.
 */
/** Panel: refresca la sesión (cookies) y saca a quien no haya iniciado sesión. */
async function adminMiddleware(req: NextRequest) {
  const res = NextResponse.next({ request: req });
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "no-store");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return res;
  const sb = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => res.cookies.set(name, value, options)),
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  const isAuthPage = req.nextUrl.pathname === "/admin/login";
  if (!user && !isAuthPage) {
    const to = req.nextUrl.clone();
    to.pathname = "/admin/login";
    to.search = "";
    return NextResponse.redirect(to);
  }
  return res;
}

export default async function middleware(req: NextRequest) {
  if (req.nextUrl.pathname === "/admin" || req.nextUrl.pathname.startsWith("/admin/")) return adminMiddleware(req);
  const expected = await previewCookieValue();
  const token = req.nextUrl.searchParams.get("vista_previa");
  if (token !== null && expected) {
    const url = req.nextUrl.clone();
    url.searchParams.delete("vista_previa");
    const res = NextResponse.redirect(url);
    const ok = (await hashPreviewToken(token)) === expected; // se comparan huellas, no el secreto
    if (ok) {
      res.cookies.set(PREVIEW_COOKIE, expected, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
    }
    return res;
  }
  const hasPreview = !!expected && req.cookies.get(PREVIEW_COOKIE)?.value === expected;

  // Enlace con idioma (?lang=es|en, de anuncios o WhatsApp): manda el enlace salvo que la clienta ya haya elegido a mano.
  // Si hay que cambiar de idioma se redirige una vez (conservando utm_*); si ya está en el idioma correcto, sigue sin más.
  const linkLang = req.nextUrl.searchParams.get("lang");
  const linkTarget = linkLang !== null && (req.method === "GET" || req.method === "HEAD")
    ? linkLocaleTarget({ pathname: req.nextUrl.pathname, lang: linkLang, cookie: req.cookies.get(LANG_COOKIE)?.value }) : null;
  if (linkTarget && linkTarget.pathname !== req.nextUrl.pathname) {
    const to = req.nextUrl.clone();
    to.pathname = linkTarget.pathname;
    const res = NextResponse.redirect(to, 307);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  }
  // Navegación dentro de la tienda (viene de una página nuestra): el idioma no se vuelve a adivinar,
  // así quien entró por un anuncio en español no salta al inglés al tocar «Inicio».
  const fromOwnSite = (() => { try { return new URL(req.headers.get("referer") ?? "").host === req.nextUrl.host; } catch { return false; } })();

  // Portada sin prefijo: idioma guardado o del navegador. Solo aquí; los enlaces directos se abren tal cual.
  if (req.nextUrl.pathname === "/" && !linkTarget && !fromOwnSite && (req.method === "GET" || req.method === "HEAD")) {
    const want = detectHomeLocale({ cookie: req.cookies.get(LANG_COOKIE)?.value, acceptLanguage: req.headers.get("accept-language"), userAgent: req.headers.get("user-agent") });
    if (want === "en") {
      const to = req.nextUrl.clone();
      to.pathname = "/en"; // conserva ?utm_source=… y demás parámetros
      const res = NextResponse.redirect(to, 307);
      res.headers.set("Cache-Control", "private, no-store");
      res.headers.set("Vary", "Accept-Language, Cookie");
      return res;
    }
  }

  const { mode } = await fetchStoreMode();
  // Inglés vive en /en/…: el modo de la tienda se decide sobre la ruta sin el prefijo.
  const enMatch = /^\/en(\/|$)/.test(req.nextUrl.pathname);
  const bare = enMatch ? req.nextUrl.pathname.replace(/^\/en/, "") || "/" : req.nextUrl.pathname;
  const decision = decideRoute(mode, bare, hasPreview, isAlwaysPublic);

  if (decision.action === "redirect") {
    const to = decision.to; return NextResponse.redirect(new URL(enMatch ? `/en${to === "/" ? "" : to}` : to, req.url));
  }
  if (decision.action === "rewrite") {
    const url = req.nextUrl.clone();
    url.pathname = `/${enMatch ? "en" : routing.defaultLocale}${decision.to}`;
    const res = NextResponse.rewrite(url);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", decision.to === "/mantenimiento" ? "noindex" : "index");
    return res;
  }
  return intl(req);
}

export const config = {
  // Todo menos API, archivos de Next, el panel (fase 3) y archivos con extensión.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
