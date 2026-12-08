"use client";

import { useMemo, useState } from "react";
import { CopyButton } from "@/components/admin/CopyButton";
import { helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { LINK_CHANNELS, trackedLink, type LinkChannel } from "@/lib/utm";

type Dest = { path: string; name: string; group: string };

/** Crea el enlace exacto para pegar en un anuncio, historia, publicación, Marketplace, TikTok o WhatsApp. No guarda nada. */
export function LinkBuilder({ site, destinations, campaigns }: {
  site: string; destinations: Dest[]; campaigns: { slug: string; name: string }[];
}) {
  const [path, setPath] = useState("/");
  const [channel, setChannel] = useState<LinkChannel>("instagram_stories");
  const [campaign, setCampaign] = useState("");
  const [lang, setLang] = useState<"" | "es" | "en">("es");
  const link = useMemo(() => trackedLink(site, { path, channel, campaign: campaign || null, lang: lang || null }), [site, path, channel, campaign, lang]);
  const groups = useMemo(() => [...new Set(destinations.map((d) => d.group))], [destinations]);

  return (
    <div className="grid gap-3">
      <label className={labelCls}>A dónde lleva
        <select value={path} onChange={(e) => setPath(e.target.value)} className={inputCls}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {destinations.filter((d) => d.group === g).map((d) => <option key={d.path} value={d.path}>{d.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelCls}>Dónde lo vas a publicar
          <select value={channel} onChange={(e) => setChannel(e.target.value as LinkChannel)} className={inputCls}>
            {(Object.keys(LINK_CHANNELS) as LinkChannel[]).map((k) => <option key={k} value={k}>{LINK_CHANNELS[k].label}</option>)}
          </select>
        </label>
        <label className={labelCls}>Idioma de la tienda
          <select value={lang} onChange={(e) => setLang(e.target.value as "" | "es" | "en")} className={inputCls}>
            <option value="es">Español</option>
            <option value="en">Inglés</option>
            <option value="">Automático (según el celular)</option>
          </select>
        </label>
      </div>
      <label className={labelCls}><span>Campaña <span className={helpCls}>(opcional)</span></span>
        <select value={campaign} onChange={(e) => setCampaign(e.target.value)} className={inputCls}>
          <option value="">Sin campaña: «{LINK_CHANNELS[channel].campaign}»</option>
          {campaigns.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
      </label>
      <p className="break-all rounded-[8px] bg-ivory px-3 py-2 font-mono text-[12px] leading-[1.5] text-ink-2">{link}</p>
      <CopyButton text={link} label="Copiar enlace" className="press inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border border-line bg-surface px-4 text-[14px] font-semibold sm:w-auto sm:justify-self-start" />
      <p className={helpCls}>Si la clienta ya eligió idioma en la tienda, se respeta su elección. El enlace no guarda datos personales.</p>
    </div>
  );
}
