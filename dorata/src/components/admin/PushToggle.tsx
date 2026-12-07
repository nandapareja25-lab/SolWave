"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, BellRing, Share, SquarePlus } from "lucide-react";
import { btnPrimary, btnQuiet, btnSecondary } from "@/components/admin/ui";
import { removePushSubscription, savePushSubscription, sendTestPush } from "@/app/admin/(panel)/configuracion/push-actions";

type State = "loading" | "needs-install" | "unsupported" | "denied" | "off" | "on";

function toKey(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "Otro aparato";
}

async function registration() {
  return navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin/" });
}

/** Activar/desactivar los avisos de pedidos en ESTE aparato + aviso de prueba. */
export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(ios && !standalone ? "needs-install" : "unsupported"); return;
      }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const enable = () => start(async () => {
    setMsg(null);
    if (!publicKey) { setMsg({ ok: false, text: "Los avisos aún no están conectados en el servidor." }); return; }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); setMsg({ ok: false, text: "No diste permiso para avisos." }); return; }
    try {
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) });
      const r = await savePushSubscription(sub.toJSON(), deviceLabel());
      if (!r.ok) await sub.unsubscribe().catch(() => {});
      setState(r.ok ? "on" : "off");
      setMsg({ ok: r.ok, text: r.message });
    } catch {
      setMsg({ ok: false, text: "Este aparato no pudo activar los avisos. Intenta de nuevo." });
    }
  });

  const disable = () => start(async () => {
    setMsg(null);
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const r = await removePushSubscription(sub.endpoint);
      if (!r.ok) { setMsg({ ok: false, text: r.message }); return; }
      await sub.unsubscribe().catch(() => {});
    }
    setState("off");
    setMsg({ ok: true, text: "Avisos desactivados en este aparato." });
  });

  const test = () => start(async () => {
    setMsg(null);
    const r = await sendTestPush();
    setMsg({ ok: r.ok, text: r.message });
  });

  return (
    <div className="grid gap-4">
      <p className="text-[15px] leading-relaxed text-ink">
        Te llega un aviso al celular <b>en cuanto Stripe confirma el pago</b> de un pedido. Al tocarlo se abre ese pedido.
      </p>

      {state === "loading" && <div className="h-11 w-48 animate-pulse rounded-[8px] bg-line/60 motion-reduce:animate-none" aria-label="Cargando" />}

      {state === "needs-install" && (
        <div className="grid gap-2 rounded-[12px] border border-line bg-ivory p-4 text-[14px] leading-relaxed text-ink">
          <b>En iPhone, primero abre el panel desde su ícono en la pantalla de inicio:</b>
          <span className="flex items-center gap-2"><Share aria-hidden="true" size={18} className="shrink-0 text-gold-deep" /> En Safari toca Compartir.</span>
          <span className="flex items-center gap-2"><SquarePlus aria-hidden="true" size={18} className="shrink-0 text-gold-deep" /> Elige «Agregar a inicio» y abre el panel desde ese ícono.</span>
          <span className="text-ink-2">Ahí aparece el botón para activar los avisos.</span>
        </div>
      )}

      {state === "unsupported" && <p className="text-[14px] text-ink-2">Este navegador no permite avisos. En iPhone usa el ícono del panel en tu pantalla de inicio (iOS 16.4 o más nuevo).</p>}

      {state === "denied" && (
        <p className="text-[14px] leading-relaxed text-ink">
          Los avisos están bloqueados en este aparato. En iPhone: <b>Ajustes › Notificaciones › MAXLO</b> → activa «Permitir notificaciones» y vuelve aquí.
        </p>
      )}

      {state === "off" && (
        <button type="button" onClick={enable} disabled={pending} className={`${btnPrimary} w-full sm:w-fit`}>
          <Bell aria-hidden="true" size={18} /> {pending ? "Activando…" : "Activar avisos de pedidos"}
        </button>
      )}

      {state === "on" && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-success"><BellRing aria-hidden="true" size={18} /> Activos en este aparato</span>
          <button type="button" onClick={test} disabled={pending} className={btnSecondary}>{pending ? "Enviando…" : "Enviar aviso de prueba"}</button>
          <button type="button" onClick={disable} disabled={pending} className={btnQuiet}><BellOff aria-hidden="true" size={16} /> Desactivar</button>
        </div>
      )}

      {msg && <p role="status" className={`text-[14px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
