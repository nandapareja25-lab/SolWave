/**
 * Limpieza de lo que llega en enlaces (UTM y rutas) ANTES de guardarlo en estadísticas.
 * Un enlace puede traer datos personales por error (ej. ?utm_campaign=ana@correo.com o un teléfono):
 * esos valores nunca se guardan, se reemplazan por un marcador genérico.
 */
const PERSONAL = /@|%40|\d{7,}|(?:\d[\s.()-]?){10,}/;

/** Nombre de campaña: solo letras, números, guion, punto o guion bajo (máx. 80). Si no cumple → "otra". */
export function safeCampaign(v: string | null | undefined): string | null {
  const s = (v ?? "").trim().toLowerCase();
  if (!s) return null;
  if (PERSONAL.test(s) || !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(s)) return "otra";
  return s;
}

/** Ruta de la página sin parámetros ni fragmento; si parece llevar un dato personal → "/otra". */
export function safePath(v: string | null | undefined): string | null {
  if (!v) return null;
  const p = v.split(/[?#]/)[0]!.slice(0, 200);
  if (!p.startsWith("/") || PERSONAL.test(p)) return "/otra";
  return p;
}
