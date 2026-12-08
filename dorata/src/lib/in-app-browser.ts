/** Detecta los navegadores internos de redes sociales (donde a veces no aparecen Apple Pay / Google Pay). */
export function inAppBrowser(ua: string): { app: "Instagram" | "Facebook" | "TikTok"; os: "ios" | "android" | "other" } | null {
  const app = /Instagram/i.test(ua) ? "Instagram" : /FBAN|FBAV|FB_IAB|FBIOS/i.test(ua) ? "Facebook" : /TikTok|musical_ly|BytedanceWebview|trill/i.test(ua) ? "TikTok" : null;
  if (!app) return null;
  const os = /Android/i.test(ua) ? "android" : /iPhone|iPad|iPod/i.test(ua) ? "ios" : "other";
  return { app, os };
}
