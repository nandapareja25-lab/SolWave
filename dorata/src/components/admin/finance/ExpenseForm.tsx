"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Loader2, Paperclip, Save, X } from "lucide-react";
import { saveExpense, type ExpenseResult } from "@/app/admin/(panel)/finanzas/expenses-actions";
import { supabaseBrowser } from "@/server/supabase/browser";
import { FX_USUAL, PAYMENT_LABEL, PAYMENT_METHODS, RECEIPT_MAX_BYTES, RECEIPT_TYPES, parseAmount } from "@/lib/expenses";
import { parseFxRate } from "@/lib/cop";
import { btnPrimary, helpCls, inputCls, labelCls } from "@/components/admin/ui";

type Cat = { id: string; code: string | null; name: string; help: string | null };
type Camp = { id: string; name: string };

/** Registrar un gasto. El comprobante se sube primero a la carpeta privada y luego se guarda el gasto. */
export function ExpenseForm({ categories, campaigns, today, initialCategory, initialCampaign }: {
  categories: Cat[]; campaigns: Camp[]; today: string; initialCategory?: string; initialCampaign?: string;
}) {
  const [state, action, pending] = useActionState<ExpenseResult, FormData>(saveExpense, null);
  const formRef = useRef<HTMLFormElement>(null);
  const msgRef = useRef<HTMLParagraphElement>(null);
  const [cat, setCat] = useState(initialCategory ?? "");
  const [currency, setCurrency] = useState<"USD" | "COP">("USD");
  const [file, setFile] = useState<File | null>(null);
  const [path, setPath] = useState("");
  const [uploading, setUploading] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [shown, setShown] = useState<ExpenseResult>(null);
  const [dup, setDup] = useState(false);
  const [amt, setAmt] = useState("");
  const [fx, setFx] = useState("");
  const [date, setDate] = useState(today);
  const current = categories.find((c) => c.id === cat);
  const isAds = current?.code === "ads";

  // En computadora el formulario va abierto al lado; en el celular empieza plegado.
  useEffect(() => {
    const d = formRef.current?.closest("details");
    if (!d) return;
    if (window.matchMedia("(min-width: 1024px)").matches || window.location.hash === `#${d.id}`) d.open = true;
    const close = d.querySelector<HTMLButtonElement>("[data-close-details]");
    const onClose = () => { d.open = false; d.querySelector("summary")?.focus(); };
    close?.addEventListener("click", onClose);
    const onHash = () => { if (window.location.hash === `#${d.id}`) { d.open = true; d.scrollIntoView({ block: "start" }); } };
    window.addEventListener("hashchange", onHash);
    return () => { close?.removeEventListener("click", onClose); window.removeEventListener("hashchange", onHash); };
  }, []);

  useEffect(() => {
    if (!state) return;
    setShown(state);
    setDup(!!state.duplicate);
    msgRef.current?.focus();
    if (state.ok) {
      setDate(today);
      formRef.current?.reset();
      setCat(""); setCurrency("USD"); setFile(null); setPath(""); setAmt(""); setFx("");
    } else if (path) {
      // El gasto no se guardó: el comprobante subido se borra para no dejar archivos sueltos.
      void supabaseBrowser().storage.from("expense-receipts").remove([path]);
      setPath("");
    }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps -- solo al llegar un resultado nuevo

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (!file || path) return;            // sin archivo (o ya subido): envío normal
    e.preventDefault();
    const ext = RECEIPT_TYPES[file.type];
    if (!ext) { setFileErr("El comprobante debe ser foto (JPG, PNG, WEBP) o PDF."); return; }
    if (file.size > RECEIPT_MAX_BYTES) { setFileErr("El archivo pesa más de 10 MB. Toma la foto con menos resolución."); return; }
    setUploading(true); setFileErr(null);
    const date = String(new FormData(e.currentTarget).get("incurred_on") || today);
    const p = `${date.slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabaseBrowser().storage.from("expense-receipts").upload(p, file, { contentType: file.type });
    setUploading(false);
    if (error) { setFileErr("No se pudo subir el comprobante. Revisa tu conexión e inténtalo de nuevo."); return; }
    setPath(p);
    const form = e.currentTarget;
    requestAnimationFrame(() => form.requestSubmit());
  }

  const busy = pending || uploading;
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} onChange={() => setShown(null)} className="grid gap-4">
      <label className={labelCls}>Categoría
        <select name="category_id" required value={cat} onChange={(e) => setCat(e.target.value)} className={`${inputCls} min-w-0`}>
          <option value="" disabled>Elige…</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {current?.help && <p className={`-mt-2 ${helpCls}`}>{current.help}</p>}
      <label className={labelCls}>Fecha del pago<input name="incurred_on" type="date" required value={date} onChange={(e) => setDate(e.target.value)} max={today} className={`${inputCls} min-w-0`} />
        {/^\d{4}-\d{2}-\d{2}$/.test(date) && <span className="text-[14px] font-normal text-ink">{new Date(`${date}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>}</label>
      {isAds && (
        <label className={labelCls}>Campaña
          {campaigns.length ? (
            <select name="campaign_id" defaultValue={initialCampaign ?? ""} className={inputCls}>
              <option value="">Sin campaña</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          ) : <span className={helpCls}>Aún no tienes campañas. Créala en Publicidad para ver cuánto gastas en cada una.</span>}
        </label>
      )}
      <label className={labelCls}>Qué pagaste<input name="description" required minLength={2} maxLength={200} placeholder="Ej: Dominio maxlo.com por un año" className={inputCls} /></label>
      <label className={labelCls}><span>Proveedor <span className={helpCls}>(opcional)</span></span><input name="supplier" maxLength={120} placeholder="Ej: GoDaddy" className={inputCls} /></label>

      <fieldset className="grid gap-1">
        <legend className="text-[13px] font-medium text-ink-2">Moneda</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["USD", "COP"] as const).map((c) => (
            <label key={c} className={`press flex h-11 cursor-pointer items-center justify-center rounded-full border text-[14px] ${currency === c ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface"}`}>
              <input type="radio" name="currency" value={c} checked={currency === c} onChange={() => setCurrency(c)} className="sr-only" />
              {c === "USD" ? "Dólares" : "Pesos"}
            </label>
          ))}
        </div>
      </fieldset>
      <div className={`grid gap-3 ${currency === "COP" ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}>
        <label className={labelCls}>{currency === "COP" ? "Valor en pesos" : "Valor en dólares"}
          <input name="amount" required inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={currency === "COP" ? "Ej: 68.000" : "Ej: 45.50"} className={`${inputCls} min-w-0 tabular`} />
        </label>
        {currency === "COP" && (
          <label className={labelCls}>Tasa de ese día
            <input name="fx" required inputMode="decimal" value={fx} onChange={(e) => setFx(e.target.value)} placeholder="Ej: 3.400" className={`${inputCls} min-w-0 tabular`} />
          </label>
        )}
      </div>
      {currency === "COP" && <CopPreview amount={amt} fx={fx} />}

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <label className={labelCls}>Cómo pagaste
          <select name="payment_method" defaultValue="" className={`${inputCls} min-w-0`}>
            <option value="">Sin indicar</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
          </select>
        </label>
        <label className={labelCls}><span>N.º factura <span className={helpCls}>(opcional)</span></span><input name="reference" maxLength={60} className={`${inputCls} min-w-0`} /></label>
      </div>

      <div className="grid gap-1">
        <span className="text-[13px] font-medium text-ink-2">Comprobante <span className={helpCls}>(opcional · foto o PDF)</span></span>
        {file ? (
          <div className="flex min-h-11 items-center gap-2 rounded-[4px] border border-line bg-ivory px-3">
            <Paperclip aria-hidden="true" size={16} className="shrink-0 text-ink-2" />
            <span className="min-w-0 flex-1 truncate text-[14px]">{file.name}</span>
            <button type="button" onClick={() => { setFile(null); setPath(""); }} aria-label="Quitar comprobante" className="press grid size-9 place-items-center rounded-full text-ink-2"><X aria-hidden="true" size={16} /></button>
          </div>
        ) : (
          <label className="press flex h-11 w-fit cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-4 text-[14px]">
            <Paperclip aria-hidden="true" size={16} /> Adjuntar
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPath(""); setFileErr(null); }} />
          </label>
        )}
        {fileErr && <p role="alert" className="text-[13px] text-danger">{fileErr}</p>}
        <input type="hidden" name="receipt_path" value={path} />
      </div>
      <label className={labelCls}><span>Notas <span className={helpCls}>(opcional)</span></span><input name="notes" maxLength={500} className={inputCls} /></label>

      {dup && (
        <label className="flex min-h-11 items-center gap-3 rounded-[4px] bg-gold/15 px-3 text-[14px] font-medium">
          <input type="checkbox" name="not_duplicate" value="1" className="size-5 accent-ink" /> Es un gasto distinto
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={`${btnPrimary} w-full sm:w-auto`}>
          {busy ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : <Save aria-hidden="true" size={16} />}
          {uploading ? "Subiendo comprobante…" : "Guardar gasto"}
        </button>
        {shown && (
          <p ref={msgRef} tabIndex={-1} role={shown.ok ? "status" : "alert"} className={`fade-in text-[14px] outline-none ${shown.ok ? "text-success" : shown.duplicate ? "text-gold-deep" : "text-danger"}`}>{shown.message}</p>
        )}
      </div>
    </form>
  );
}

/** Vista previa en vivo: "= US$20.00 (68.000 ÷ 3.400)". Avisa si la tasa parece tener un cero de más o de menos. */
function CopPreview({ amount, fx }: { amount: string; fx: string }) {
  const a = parseAmount(amount, true);
  const r = parseFxRate(fx);
  const ok = a != null && !Number.isNaN(a) && a > 0 && r != null && !Number.isNaN(r) && r > 0;
  const odd = r != null && !Number.isNaN(r) && (r < FX_USUAL.min || r > FX_USUAL.max);
  return (
    <div className="-mt-1 grid gap-1" aria-live="polite">
      {ok
        ? <p className="rounded-[4px] bg-cream px-3 py-2 text-[14px]"><strong className="tabular">= US${(Math.round((a / r) * 100) / 100).toFixed(2)}</strong> <span className="tabular text-ink-2">({a.toLocaleString("es-CO")} ÷ {r.toLocaleString("es-CO")})</span></p>
        : <p className={helpCls}>Escribe el valor y la tasa: verás aquí cuánto es en dólares.</p>}
      {odd && <p className="text-[13px] text-warning">Revisa la tasa: {r!.toLocaleString("es-CO")} pesos por dólar no es común. ¿Le sobra o le falta un cero?</p>}
      <p className={helpCls}>Se guarda en dólares con esta tasa y no cambia aunque el dólar suba o baje después.</p>
    </div>
  );
}
