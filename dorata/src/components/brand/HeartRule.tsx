/** Separador dorado con corazón, tomado de las tarjetas de garantía MAXLO. Usar solo en momentos de marca (hero, correos). */
export function HeartRule({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`hr-corazon ${className}`}>
      <span />
      <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      <span />
    </div>
  );
}
