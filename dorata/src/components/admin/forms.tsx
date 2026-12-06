"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Check, Loader2, Save, Trash2 } from "lucide-react";
import { btnDanger, btnPrimary, btnSecondary } from "./ui";
import { useUnsavedGuard } from "./useUnsavedGuard";

export type ActionResult = { ok: boolean; message: string; /** Campo con el error (name del input) para marcarlo. */ field?: string } | null;

/** React 19 vacía el formulario al enviarlo: si hubo error, se devuelven los valores escritos para no perderlos. */
function restore(form: HTMLFormElement | null, snap: [string, string][]) {
  if (!form) return;
  for (const [name, value] of snap) {
    const el = form.elements.namedItem(name);
    if (el instanceof HTMLInputElement && !["hidden", "file", "checkbox", "radio", "submit"].includes(el.type)) el.value = value;
    else if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) el.value = value;
  }
}

/**
 * Tarjeta de ajustes que se guarda sola (páginas con varias tarjetas independientes, como Configuración).
 * Regla del panel: el botón dice QUÉ guarda ("Guardar contacto") y solo se vuelve negro (principal) cuando
 * esa tarjeta tiene cambios; así nunca hay varios botones principales compitiendo.
 * Los editores de una sola cosa (producto, categoría…) usan la barra fija SaveBar.
 * Avisa "Cambios sin guardar" (y antes de salir), muestra el resultado en lenguaje simple y bloquea el doble envío.
 */
export function ActionForm({ action, children, submitLabel = "Guardar", className = "", primary = false, danger = false, icon, disabled = false }: {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>;
  children: React.ReactNode; submitLabel?: string; className?: string;
  /** Acciones que no dependen de cambios (ej. "Publicar versión"): siempre botón principal. */
  primary?: boolean;
  /** Acción irreversible (borrar datos): botón rojo. */
  danger?: boolean;
  /** Ícono propio de la acción (comprar, cotizar…) en lugar del de guardar. */
  icon?: React.ReactNode;
  /** Bloquea el envío (ej. nada seleccionado). */
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, null);
  const [dirty, setDirty] = useState(false);
  const [shown, setShown] = useState<ActionResult>(null);
  const msgRef = useRef<HTMLParagraphElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const snap = useRef<[string, string][]>([]);
  useUnsavedGuard(dirty);
  useEffect(() => {
    if (!state) return;
    setShown(state);
    if (state.ok) setDirty(false);
    else restore(formRef.current, snap.current);
    const form = formRef.current;
    form?.querySelectorAll("[aria-invalid=true]").forEach((el) => el.removeAttribute("aria-invalid"));
    const bad = !state.ok && state.field ? form?.elements.namedItem(state.field) : null;
    if (bad instanceof HTMLElement) { bad.setAttribute("aria-invalid", "true"); bad.focus(); }
    else msgRef.current?.focus();
  }, [state]);
  return (
    <form ref={formRef} action={formAction} onChange={() => { setDirty(true); setShown(null); }}
      onSubmit={(e) => { snap.current = [...new FormData(e.currentTarget).entries()].filter((x): x is [string, string] => typeof x[1] === "string"); }}
      onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); e.currentTarget.requestSubmit(); } }}
      className={`grid gap-4 ${className}`}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || disabled} className={`${danger ? btnDanger : dirty || primary ? btnPrimary : btnSecondary.replace("border-ink", "border-line")} w-full sm:w-auto`}>
          {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" /> : danger ? <Trash2 aria-hidden="true" size={16} /> : icon ? icon : dirty || primary ? <Save aria-hidden="true" size={16} /> : <Check aria-hidden="true" size={16} />}
          {submitLabel}
        </button>
        {shown ? (
          <p ref={msgRef} tabIndex={-1} role={shown.ok ? "status" : "alert"} className={`fade-in text-[14px] outline-none ${shown.ok ? "shine text-success" : "text-danger"}`}>
            {shown.message}
          </p>
        ) : dirty && <span className="fade-in text-[13px] text-gold-deep">Cambios sin guardar</span>}
      </div>
    </form>
  );
}
