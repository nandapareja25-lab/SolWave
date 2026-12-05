"use client";

import { useState } from "react";
import { Check, Loader2, Send } from "lucide-react";
import { Turnstile } from "@/components/security/Turnstile";

export type ContactLabels = Record<"name" | "email" | "topic" | "order" | "orderHelp" | "message" | "submit" | "submitting" | "success"
  | "invalid" | "tooMany" | "unavailable" | "offline" | "privacy", string> & { topics: Record<string, string> };

type Status = "idle" | "submitting" | "success" | "error";
const field = "h-12 w-full rounded-[12px] border border-line bg-surface px-4 text-[16px] outline-none focus:border-ink";

/** Formulario de contacto: llega a la bandeja «Mensajes» del panel. */
export function ContactForm({ labels }: { labels: ContactLabels }) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "submitting") return;
    const f = new FormData(e.currentTarget);
    const data = Object.fromEntries(["name", "email", "topic", "orderNumber", "message", "website"].map((k) => [k, String(f.get(k) ?? "").trim()]));
    if (data.name!.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email!) || data.message!.length < 10 || (data.orderNumber && !/^#?\d{1,10}$/.test(data.orderNumber))) {
      setError(labels.invalid); setStatus("error"); return;
    }
    if (!navigator.onLine) { setError(labels.offline); setStatus("error"); return; }
    setStatus("submitting"); setError(null);
    try {
      const res = await fetch("/api/contacto", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, ...(token ? { turnstileToken: token } : {}) }) });
      if (res.ok) { setStatus("success"); return; }
      setError(res.status === 400 ? labels.invalid : res.status === 429 ? labels.tooMany : labels.unavailable); setStatus("error");
    } catch { setError(labels.unavailable); setStatus("error"); }
  }

  if (status === "success") {
    return (
      <p role="status" className="rise flex items-start gap-3 rounded-[16px] bg-pink-soft p-5 text-[15px] text-ink">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-gold"><Check aria-hidden="true" size={16} strokeWidth={2.5} /></span>
        {labels.success}
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} onInput={() => { setTouched(true); if (status === "error") setStatus("idle"); }} noValidate className="grid gap-4">
      <label className="grid gap-1.5 text-[14px] font-semibold">{labels.name}
        <input name="name" autoComplete="name" required minLength={2} maxLength={80} className={field} /></label>
      <label className="grid gap-1.5 text-[14px] font-semibold">{labels.email}
        <input name="email" type="email" inputMode="email" autoComplete="email" required maxLength={254} className={field} /></label>
      <label className="grid gap-1.5 text-[14px] font-semibold">{labels.topic}
        <select name="topic" defaultValue="pedido" className={`${field} font-normal`}>
          {Object.entries(labels.topics).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      <label className="grid gap-1.5 text-[14px] font-semibold">{labels.order}
        <input name="orderNumber" inputMode="numeric" maxLength={11} aria-describedby="ct-order-help" className={field} />
        <span id="ct-order-help" className="text-[13px] font-normal text-ink-3">{labels.orderHelp}</span></label>
      <label className="grid gap-1.5 text-[14px] font-semibold">{labels.message}
        <textarea name="message" required minLength={10} maxLength={2000} rows={5} className={`${field} h-auto py-3 leading-[1.5]`} /></label>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
      {touched && <Turnstile onToken={setToken} />}
      {status === "error" && error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
      <button type="submit" disabled={status === "submitting"} className="press btn-primary flex h-11 items-center justify-center gap-2 rounded-[8px] px-6 text-[14px] font-semibold disabled:opacity-70">
        {status === "submitting" ? <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" /> : <Send aria-hidden="true" size={18} />}
        {status === "submitting" ? labels.submitting : labels.submit}
      </button>
      <p className="text-[13px] leading-[1.45] text-ink-3">{labels.privacy}</p>
    </form>
  );
}
