/** Mientras se arma el feed: silueta con la forma del estado y las listas. */
export default function Loading() {
  return (
    <div role="status" aria-label="Revisando el feed de Google" className="grid gap-6">
      <div className="skeleton h-10 max-w-2xl rounded-[8px]" />
      <div className="skeleton h-72 rounded-[16px]" />
      <div className="skeleton h-24 rounded-[16px]" />
      <div className="skeleton h-16 rounded-[16px]" />
    </div>
  );
}
