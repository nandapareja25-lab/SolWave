"use client";

import { useCallback, useEffect, useState } from "react";
import { Heart } from "lucide-react";

/** Favoritos: comodidad de cada visitante, guardados solo en su navegador (sin cuenta, sin enviar datos). */
const KEY = "maxlo_favs";
const EVENT = "maxlo:favs";

function read(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 200) : []; } catch { return []; }
}

export function useFavorites() {
  const [ids, setIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sync = () => setIds(read());
    sync(); setReady(true);
    window.addEventListener(EVENT, sync); window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const toggle = useCallback((id: string) => {
    const now = read();
    const next = now.includes(id) ? now.filter((x) => x !== id) : [id, ...now];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* navegador sin almacenamiento: solo dura esta visita */ }
    setIds(next); window.dispatchEvent(new Event(EVENT));
  }, []);
  return { ids, ready, toggle, has: (id: string) => ids.includes(id) };
}

export function FavoriteButton({ id, name, addLabel, removeLabel }: { id: string; name: string; addLabel: string; removeLabel: string }) {
  const { has, toggle } = useFavorites();
  const on = has(id);
  return (
    <button type="button" onClick={() => toggle(id)} aria-pressed={on} aria-label={`${on ? removeLabel : addLabel}: ${name}`}
      className="press absolute right-2 top-2 z-[3] grid size-10 place-items-center rounded-full bg-surface/90 text-ink shadow-[0_2px_8px_rgba(17,17,17,.10)] backdrop-blur">
      <Heart aria-hidden="true" size={18} strokeWidth={1.75} className={on ? "fill-pink text-ink" : ""} />
    </button>
  );
}

/** Contador del encabezado. */
export function FavoritesCount() {
  const { ids, ready } = useFavorites();
  if (!ready || ids.length === 0) return null;
  return <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-pink px-1 text-[11px] font-bold leading-[18px] text-ink tabular">{ids.length}</span>;
}

/** En la página de favoritos: muestra cada tarjeta solo si está guardada; si no hay ninguna, el mensaje vacío. */
export function FavoritesGrid({ items, empty }: { items: { id: string; node: React.ReactNode }[]; empty: React.ReactNode }) {
  const { ids, ready } = useFavorites();
  if (!ready) return null;
  const shown = ids.map((id) => items.find((i) => i.id === id)).filter((x): x is { id: string; node: React.ReactNode } => !!x);
  if (!shown.length) return <>{empty}</>;
  return <div className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5">{shown.map((i) => <div key={i.id}>{i.node}</div>)}</div>;
}
