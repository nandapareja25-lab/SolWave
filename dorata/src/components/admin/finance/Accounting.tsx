"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ActionForm, type ActionResult } from "@/components/admin/forms";
import { chipBtn, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ENTRY_KINDS, ENTRY_TEMPLATES, PAID_FROM, type EntryKind } from "@/lib/accounting";
import { addBankLine, postEntry } from "@/app/admin/(panel)/finanzas/contabilidad/actions";

type Account = { code: string; name: string };

/** Asiento manual: la plantilla propone las cuentas; la dueña escribe fecha, monto y descripción. */
export function EntryForm({ accounts, today }: { accounts: Account[]; today: string }) {
  const [kind, setKind] = useState<EntryKind>("owner_contribution");
  const t = ENTRY_TEMPLATES[kind];
  const select = (name: "debit" | "credit", label: string, value: string) => (
    <label className={labelCls}>{label}
      <select key={`${kind}-${name}`} name={name} defaultValue={value} className={inputCls}>
        {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}
      </select>
    </label>
  );
  return (
    <ActionForm action={postEntry} submitLabel="Registrar asiento">
      <label className={labelCls}>Tipo de movimiento
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as EntryKind)} className={inputCls}>
          {ENTRY_KINDS.map((k) => <option key={k} value={k}>{ENTRY_TEMPLATES[k].label}</option>)}
        </select>
        <span className={helpCls}>{t.hint}</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelCls}>Fecha<input type="date" name="entry_date" defaultValue={today} max={today} required className={inputCls} /></label>
        <label className={labelCls}>Monto (USD)<input name="amount" inputMode="decimal" placeholder="125.00" required className={inputCls} /></label>
      </div>
      <label className={labelCls}>Descripción<input name="description" required minLength={3} maxLength={300} placeholder="Ej.: Aporte para abrir la cuenta del negocio" className={inputCls} /></label>
      <label className={labelCls}>Referencia (opcional)<input name="reference" maxLength={80} placeholder="N.º de factura, transferencia o recibo" className={inputCls} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        {select("debit", "Va al debe (recibe)", t.debit)}
        {select("credit", "Va al haber (entrega)", t.credit)}
      </div>
    </ActionForm>
  );
}

export function BankLineForm({ today }: { today: string }) {
  return (
    <ActionForm action={addBankLine} submitLabel="Agregar movimiento">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelCls}>Cuenta
          <select name="account" defaultValue="1000" className={inputCls}>
            <option value="1000">Banco del negocio</option><option value="1010">Saldo en Stripe</option><option value="2200">Tarjeta de crédito</option>
          </select>
        </label>
        <label className={labelCls}>Fecha<input type="date" name="posted_on" defaultValue={today} max={today} required className={inputCls} /></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelCls}>Tipo
          <select name="direction" defaultValue="out" className={inputCls}><option value="in">Entrada (+)</option><option value="out">Salida (−)</option></select>
        </label>
        <label className={labelCls}>Monto (USD)<input name="amount" inputMode="decimal" placeholder="89.90" required className={inputCls} /></label>
      </div>
      <label className={labelCls}>Descripción como aparece en el estado de cuenta<input name="description" required minLength={2} maxLength={200} className={inputCls} /></label>
    </ActionForm>
  );
}

/** Botón pequeño que llama a una acción del servidor con campos fijos y muestra el resultado. */
export function InlineAction({ action, fields, label, tone = "default", confirm }: {
  action: (p: ActionResult, f: FormData) => Promise<ActionResult>; fields: Record<string, string>; label: string;
  tone?: "default" | "danger" | "on"; confirm?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionResult>(null);
  const [asking, setAsking] = useState(false);
  const run = () => start(async () => {
    const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v);
    const r = await action(null, f); setMsg(r); setAsking(false); router.refresh();
  });
  const cls = `${chipBtn} ${tone === "danger" ? "text-danger" : tone === "on" ? "border-ink bg-ink text-on-ink" : ""}`;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {asking ? (
        <>
          <span className="text-[13px]">{confirm}</span>
          <button type="button" disabled={pending} onClick={run} className={`${chipBtn} border-danger text-danger`}>{pending && <Loader2 aria-hidden="true" size={14} className="animate-spin motion-reduce:animate-none" />}Sí</button>
          <button type="button" onClick={() => setAsking(false)} className={chipBtn}>No</button>
        </>
      ) : (
        <button type="button" disabled={pending} aria-pressed={tone === "on" ? true : undefined} onClick={() => (confirm ? setAsking(true) : run())} className={cls}>
          {pending && <Loader2 aria-hidden="true" size={14} className="animate-spin motion-reduce:animate-none" />}{label}
        </button>
      )}
      {msg && !msg.ok && <span role="alert" className="text-[13px] text-danger">{msg.message}</span>}
    </span>
  );
}

/** Selector "¿Con qué pagaste?" para compras y gastos. */
export function PaidFromSelect({ action, kind, id, value }: { action: (p: ActionResult, f: FormData) => Promise<ActionResult>; kind: "purchase" | "expense"; id: string; value: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <select aria-label="Con qué se pagó" defaultValue={value} disabled={pending} className="h-10 rounded-full border border-line bg-surface px-3 text-[13px]"
        onChange={(e) => start(async () => {
          const f = new FormData(); f.set("kind", kind); f.set("id", id); f.set("value", e.target.value);
          const r = await action(null, f); setErr(r && !r.ok ? r.message : null); router.refresh();
        })}>
        {Object.entries(PAID_FROM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {pending && <Loader2 aria-hidden="true" size={14} className="animate-spin motion-reduce:animate-none" />}
      {err && <span role="alert" className="text-[13px] text-danger">{err}</span>}
    </span>
  );
}
