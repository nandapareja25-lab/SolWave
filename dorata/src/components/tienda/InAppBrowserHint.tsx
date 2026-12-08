"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Copy, Check } from "lucide-react";
import { inAppBrowser } from "@/lib/in-app-browser";

export type InAppLabels = { body: string; openChrome: string; copyLink: string; copied: string; iosSteps: string };

/**
 * Solo dentro del navegador de Instagram, Facebook o TikTok (no se muestra en Safari/Chrome).
 * Android: abre la misma página en Chrome. iPhone: no hay forma de forzarlo; se copia el enlace con instrucciones.
 */
export function InAppBrowserHint({ labels }: { labels: InAppLabels }) {
  const [env, setEnv] = useState<ReturnType<typeof inAppBrowser>>(null);
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  useEffect(() => { if (copied !== "yes") return; const id = setTimeout(() => setCopied("no"), 3000); return () => clearTimeout(id); }, [copied]);
  useEffect(() => { setEnv(inAppBrowser(navigator.userAgent)); }, []);
  if (!env) return null;
  const url = new URL(window.location.href);
  url.searchParams.set("carrito", "1"); // al abrir fuera, el carrito se muestra de nuevo
  const intent = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=com.android.chrome;end`;
  return (
    <div className="mt-3 rounded-[16px] border border-line bg-ivory px-3 py-2 text-[12px] leading-[1.45] text-ink-2">
      <p>{labels.body.replace("{app}", env.app)}</p>
      {env.os === "android" ? (
        <a href={intent} className="press mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline underline-offset-4">
          <ExternalLink aria-hidden="true" size={14} />{labels.openChrome}</a>
      ) : (
        <>
          <button type="button" className="press mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline underline-offset-4"
            onClick={() => {
              if (!navigator.clipboard) { setCopied("failed"); return; }
              navigator.clipboard.writeText(url.toString()).then(() => setCopied("yes"), () => setCopied("failed"));
            }}>
            {copied === "yes" ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />}<span role="status">{copied === "yes" ? labels.copied : labels.copyLink}</span></button>
          {copied === "failed" && (
            <input readOnly value={url.toString()} aria-label={labels.copyLink} onFocus={(e) => e.currentTarget.select()}
              className="mb-1 h-11 w-full rounded-[8px] border border-line bg-surface px-2 text-[13px]" />
          )}
          <p>{labels.iosSteps}</p>
        </>
      )}
    </div>
  );
}
