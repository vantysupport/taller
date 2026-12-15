import { FORMA_ZONA, NOMBRE_ZONA, ZONAS, ZONAS_BAJO, type Zona } from "@/lib/zonas";

/** El vehículo visto desde arriba, con la zona marcada. Es una referencia: la posición exacta cambia según el modelo. */
export function DiagramaZona({ zona, compacto = false }: { zona: Zona; compacto?: boolean }) {
  const bajo = ZONAS_BAJO.includes(zona);
  return (
    <figure className={`diagrama-zona${compacto ? " compacto" : ""}`}>
      <svg viewBox="0 0 200 400" role="img" aria-label={`Zona: ${NOMBRE_ZONA[zona]}`}>
        {/* Ruedas */}
        {[60, 290].flatMap((y) => [14, 164].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width={22} height={52} rx={6} className="dz-rueda" />))}
        {/* Carrocería, parabrisas y luneta */}
        <rect x={30} y={12} width={140} height={376} rx={42} className="dz-cuerpo" />
        <path d="M44 150 Q100 136 156 150 L150 166 Q100 156 50 166 Z" className="dz-vidrio" />
        <path d="M50 316 Q100 308 150 316 L154 326 Q100 318 46 326 Z" className="dz-vidrio" />
        <text x={100} y={10} className="dz-texto">Adelante</text>
        <text x={36} y={232} className="dz-texto dz-lado" transform="rotate(-90 36 232)">Conductor</text>
        {/* Zonas de arriba, apenas marcadas para orientarse */}
        {ZONAS.filter((z) => !ZONAS_BAJO.includes(z) && z !== zona).flatMap((z) =>
          FORMA_ZONA[z].map((r, i) => <rect key={`${z}-${i}`} {...{ x: r.x, y: r.y, width: r.w, height: r.h }} rx={6} className="dz-zona" />),
        )}
        {FORMA_ZONA[zona].map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx={6} className={`dz-marcada${bajo ? " dz-bajo" : ""}`} />
        ))}
      </svg>
      <figcaption>{NOMBRE_ZONA[zona]}{bajo && <span className="suave"> · se ve desde abajo</span>}</figcaption>
    </figure>
  );
}
