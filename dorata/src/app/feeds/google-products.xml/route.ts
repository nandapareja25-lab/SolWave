import { getGoogleFeed } from "@/server/google-feed";

// Siempre con datos frescos de Supabase; Cloudflare lo guarda 15 minutos para no consultar la base en cada lectura de Google.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const feed = await getGoogleFeed();
    if (feed.validation.length) {
      console.error("google_feed_invalid", feed.validation.slice(0, 5).join(" | "));
      return new Response("Feed temporalmente no disponible.", { status: 503, headers: { "Retry-After": "900", "Cache-Control": "no-store" } });
    }
    return new Response(feed.xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=900, s-maxage=900",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    // Nunca un feed vacío: Google interpretaría que todos los productos desaparecieron.
    console.error("google_feed_error", e instanceof Error ? e.message : "unknown");
    return new Response("Feed temporalmente no disponible.", { status: 503, headers: { "Retry-After": "900", "Cache-Control": "no-store" } });
  }
}
