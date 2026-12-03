/** Mientras carga una sección de Finanzas (las pestañas quedan arriba): esqueleto con la forma de las tarjetas, sin spinner. */
export default function FinanceLoading() {
  return (
    <div aria-busy="true" aria-label="Cargando" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
      <div className="rounded-[4px] border border-line bg-surface p-6 sm:col-span-2">
        <div className="skeleton h-3 w-40 rounded-[4px]" />
        <div className="skeleton mt-4 h-12 w-56 max-w-full rounded-[4px]" />
        <div className="skeleton mt-4 h-3 w-full rounded-[4px]" />
        <div className="skeleton mt-2 h-3 w-2/3 rounded-[4px]" />
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="rounded-[4px] border border-line bg-surface p-4">
          <div className="skeleton h-3 w-28 rounded-[4px]" />
          <div className="skeleton mt-4 h-7 w-32 rounded-[4px]" />
          <div className="skeleton mt-3 h-2 w-full rounded-[4px]" />
        </div>
      ))}
      <div className="grid gap-3 rounded-[4px] border border-line bg-cream p-4 sm:col-span-2 lg:col-span-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="skeleton size-9 shrink-0 rounded-full" />
            <div className="grid flex-1 gap-2"><div className="skeleton h-4 w-3/4 rounded-[4px]" /><div className="skeleton h-3 w-1/2 rounded-[4px]" /></div>
          </div>
        ))}
      </div>
    </div>
  );
}
