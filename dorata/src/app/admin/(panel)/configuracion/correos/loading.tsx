/** Mientras carga otro correo o idioma: silueta con la forma de la vista previa. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando vista previa" className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="skeleton h-40 rounded-[16px] lg:h-[600px]" />
      <div className="grid gap-3">
        <div className="skeleton h-8 w-2/3 rounded-[8px]" />
        <div className="skeleton h-12 rounded-[8px]" />
        <div className="skeleton h-[560px] rounded-[16px]" />
      </div>
    </div>
  );
}
