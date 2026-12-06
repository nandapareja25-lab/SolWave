/** Mientras se revisa la lista: silueta con la forma del estado (píldora, cifra, botón) y del enlace. */
export default function Loading() {
  return (
    <div role="status" aria-label="Revisando tu catálogo para Google" className="grid gap-6">
      <div className="grid gap-3 rounded-[16px] border border-line bg-surface p-4 md:p-6">
        <div className="skeleton h-7 w-40 rounded-full" />
        <div className="skeleton h-12 w-3/4 rounded-[8px]" />
        <div className="skeleton h-32 rounded-[16px]" />
      </div>
      <div className="grid gap-3 rounded-[16px] border border-line bg-surface p-4 md:p-6">
        <div className="skeleton h-4 w-32 rounded-[8px]" />
        <div className="skeleton h-14 rounded-[8px]" />
        <div className="skeleton h-11 rounded-[8px]" />
      </div>
    </div>
  );
}
