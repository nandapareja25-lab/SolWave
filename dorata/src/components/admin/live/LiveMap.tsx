"use client";

import { useMemo, useState } from "react";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import states from "us-atlas/states-albers-10m.json";
import { type LivePlace, countryName, placeLabel } from "./useLiveSnapshot";

/**
 * Mapa de EE. UU. con un punto por ciudad aproximada (Cloudflare, redondeada a ~11 km) de quienes están en línea.
 * El mapa base viene ya proyectado (Albers 975×610); los puntos usan la misma proyección. Fuera de EE. UU.: lista.
 */
const topo = states as unknown as Topology<{ states: GeometryCollection; nation: GeometryCollection }>;
const projection = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const path = geoPath();

export function LiveMap({ places }: { places: LivePlace[] }) {
  const base = useMemo(() => ({
    nation: path(feature(topo, topo.objects.nation)) ?? "",
    borders: path(mesh(topo, topo.objects.states, (a, b) => a !== b)) ?? "",
  }), []);
  const [active, setActive] = useState<number | null>(null);

  const dots = places.map((p, i) => {
    const xy = p.country === "US" && p.lat != null && p.lon != null ? projection([Number(p.lon), Number(p.lat)]) : null;
    return { ...p, i, xy };
  });
  const onMap = dots.filter((d) => d.xy);
    const max = Math.max(1, ...onMap.map((d) => d.n));
  const sel = active != null ? dots[active] : null;

  return (
    <div>
      <div className="relative">
        <svg viewBox="-20 -20 1015 650" role="img" aria-label={`Mapa: ${onMap.length} ${onMap.length === 1 ? "ubicación" : "ubicaciones"} en Estados Unidos`} className="mx-auto block h-auto max-h-[190px] w-full lg:max-h-[340px]">
          <path d={base.nation} className="fill-pink-soft stroke-ink-3" strokeWidth={1.5} />
          <path d={base.borders} fill="none" className="stroke-ink-3/40" strokeWidth={1} />
          {onMap.map((d) => {
            const r = 9 + 9 * Math.sqrt(d.n / max);
            const [x, y] = d.xy!;
            return (
              <g key={d.i} transform={`translate(${x},${y})`}>
                <circle r={r + 10} className="live-ping fill-pink motion-reduce:hidden" />
                <circle r={r} className="fill-pink stroke-ink" strokeWidth={3} />
                <circle r={Math.max(r + 14, 24)} fill="transparent" tabIndex={0} role="button"
                  aria-label={`${placeLabel(d)}: ${d.n} en línea`} className="cursor-pointer outline-none focus-visible:stroke-ink focus-visible:[stroke-width:3]"
                  onMouseEnter={() => setActive(d.i)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(d.i)} onBlur={() => setActive(null)}
                  onClick={() => setActive(active === d.i ? null : d.i)} />
              </g>
            );
          })}
        </svg>
        {sel?.xy && (
          <div role="status" className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+14px)] whitespace-nowrap rounded-[8px] border border-line bg-surface px-3 py-2 text-[14px] shadow-[0_6px_16px_-8px_rgb(89_74_54/.3)]"
            style={{ left: `${(sel.xy[0] / 975) * 100}%`, top: `${(sel.xy[1] / 610) * 100}%` }}>
            <span className="font-semibold text-ink">{placeLabel(sel)}</span>
            <span className="text-ink-2"> · {sel.n} en línea</span>
          </div>
        )}
        {onMap.length === 0 && (
          <p className="absolute inset-0 grid place-items-center text-center text-[14px] text-ink-2">
            {places.length === 0 ? "Nadie en línea en este momento" : "Nadie en línea desde EE. UU."}
          </p>
        )}
      </div>
      {places.length > 0 && (
        <ul className="mt-3 grid gap-2 text-[14px]" aria-label="Ubicaciones de quienes están en línea">
          {[...dots].sort((a, b) => b.n - a.n).map((d) => (
            <li key={d.i} className="flex items-center gap-2">
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${d.xy ? "border-[1.5px] border-ink bg-pink" : "border-[1.5px] border-ink-3 bg-surface"}`} />
              <span className="min-w-0 flex-1 truncate text-ink">{d.country ? placeLabel(d) : countryName(null)}{!d.xy && <span className="text-[12px] text-ink-3"> · fuera del mapa</span>}</span>
              <strong className="shrink-0 font-semibold tabular">{d.n}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
