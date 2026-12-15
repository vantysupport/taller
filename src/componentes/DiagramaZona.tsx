import { dondeMarcar, PIEZAS, type Disposicion, type IdPieza, type Vista } from "@/lib/dibujo";
import { FORMA_ZONA, NOMBRE_ZONA, ZONAS, ZONAS_BAJO, type Zona } from "@/lib/zonas";

export type Certeza = "confirmada" | "habitual" | "no_segura";
const TEXTO_CERTEZA: Record<Certeza, string> = {
  confirmada: "Confirmada por el taller",
  habitual: "Posición habitual",
  no_segura: "Posición no segura",
};
const TITULO_VISTA: Record<Vista, string> = {
  motor: "Vano del motor visto desde arriba",
  bajo: "Bajo el vehículo, visto de lado",
  cabina: "Tablero, visto desde el asiento",
  auto: "Vehículo visto desde arriba",
};

const Ref = ({ x, y, w, h, texto, rx = 5, ty }: { x: number; y: number; w: number; h: number; texto?: string; rx?: number; ty?: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={rx} className="dp-ref" />
    {texto && <text x={x + w / 2} y={ty ?? y + h / 2 + 3} className="dp-txt">{texto}</text>}
  </g>
);

function VistaMotor({ disposicion }: { disposicion: Disposicion }) {
  const longitudinal = disposicion === "longitudinal";
  return (
    <g>
      <rect x={4} y={4} width={352} height={232} rx={18} className="dp-fondo" />
      <path d="M30 40 L30 214 M330 40 L330 214" className="dp-linea" />
      <text x={180} y={12} className="dp-txt dp-orienta">▲ Adelante (parachoques)</text>
      <Ref x={60} y={18} w={240} h={18} texto="Radiador" rx={3} />
      <circle cx={140} cy={47} r={9} className="dp-ref-claro" />
      <circle cx={220} cy={47} r={9} className="dp-ref-claro" />
      <Ref x={36} y={54} w={44} h={28} texto="Batería" />
      <Ref x={38} y={96} w={40} h={26} texto="Fusibles" />
      <Ref x={276} y={52} w={48} h={34} texto="Filtro aire" rx={7} />
      <Ref x={300} y={124} w={26} h={30} rx={8} />
      <Ref x={46} y={176} w={34} h={24} texto="Freno" />
      {longitudinal ? (
        <g>
          <path d="M276 66 C262 64 254 62 246 62" className="dp-ducto" />
          <rect x={136} y={56} width={88} height={130} rx={10} className="dp-motor" />
          <rect x={160} y={70} width={40} height={102} rx={6} className="dp-ref" />
          {[82, 106, 130, 154].map((y) => <circle key={y} cx={180} cy={y} r={8} className="dp-cilindro" />)}
          <Ref x={226} y={72} w={22} h={100} rx={6} />
          <text x={237} y={185} className="dp-txt">Admisión</text>
          <path d="M136 80 L124 84 L124 152 L136 156" className="dp-escape" />
          <text x={112} y={176} className="dp-txt">Escape</text>
          <Ref x={160} y={188} w={40} h={18} texto="Caja" rx={4} />
          <text x={180} y={168} className="dp-txt dp-claro">Motor</text>
        </g>
      ) : (
        <g>
          <path d="M300 86 C300 130 270 150 252 168" className="dp-ducto" />
          <rect x={112} y={66} width={136} height={96} rx={10} className="dp-motor" />
          <rect x={124} y={104} width={112} height={30} rx={6} className="dp-ref" />
          {[144, 168, 192, 216].map((x) => <circle key={x} cx={x} cy={119} r={8} className="dp-cilindro" />)}
          <path d="M126 66 L130 74 L230 74 L234 66" className="dp-escape" />
          <text x={180} y={90} className="dp-txt dp-claro">Motor · escape adelante</text>
          <Ref x={124} y={162} w={112} h={22} texto="Admisión" rx={6} />
          <circle cx={246} cy={172} r={8} className="dp-ref" />
          <Ref x={84} y={92} w={30} h={64} texto="Caja" rx={6} />
          <circle cx={264} cy={140} r={9} className="dp-ref-claro" />
        </g>
      )}
      <rect x={30} y={206} width={300} height={10} className="dp-ref" />
      <text x={180} y={229} className="dp-txt dp-orienta">Cortafuego · parabrisas ▼</text>
      <text x={14} y={128} className="dp-txt dp-orienta" transform="rotate(-90 14 128)">Conductor</text>
      <text x={346} y={128} className="dp-txt dp-orienta" transform="rotate(90 346 128)">Acompañante</text>
    </g>
  );
}

function VistaBajo() {
  return (
    <g>
      <path d="M14 152 L20 112 Q30 98 70 94 L110 92 Q132 58 172 56 L250 56 Q282 58 302 92 L340 98 Q352 102 352 122 L350 152 Z" className="dp-carro" />
      <path d="M118 92 Q136 64 170 62 L200 62 L200 92 Z M206 62 L248 62 Q276 64 292 92 L206 92 Z" className="dp-vidrio" />
      <line x1={4} y1={208} x2={356} y2={208} className="dp-linea" />
      {/* Las ruedas atrás: así no tapan el escape. */}
      <circle cx={70} cy={182} r={24} className="dp-rueda dp-atras" />
      <circle cx={290} cy={182} r={24} className="dp-rueda dp-atras" />
      <Ref x={40} y={110} w={64} h={48} texto="Motor" rx={6} />
      <Ref x={104} y={124} w={34} h={34} texto="Caja" rx={5} />
      <Ref x={48} y={158} w={50} h={12} rx={4} />
      <path d="M72 150 L96 178 L132 182 L348 182" className="dp-tubo" />
      <Ref x={142} y={174} w={42} h={16} texto="Catalizador" rx={7} ty={203} />
      <Ref x={300} y={172} w={44} h={20} texto="Silenciador" rx={8} ty={203} />
      <Ref x={214} y={140} w={60} h={26} texto="Estanque" rx={6} />
      <circle cx={128} cy={182} r={4} className="dp-ref" />
      <circle cx={198} cy={182} r={4} className="dp-ref" />
      <text x={14} y={88} className="dp-txt dp-orienta" textAnchor="start">◀ Adelante</text>
      <text x={180} y={232} className="dp-txt dp-orienta">Visto desde el lado del conductor</text>
    </g>
  );
}

function VistaCabina() {
  return (
    <g>
      <path d="M24 8 L336 8 L318 46 L42 46 Z" className="dp-vidrio" />
      <rect x={10} y={48} width={340} height={72} rx={14} className="dp-fondo" />
      <Ref x={70} y={56} w={80} h={30} texto="Instrumentos" rx={10} />
      <Ref x={164} y={58} w={52} h={56} texto="Radio / clima" />
      <Ref x={250} y={86} w={82} h={30} texto="Guantera" rx={6} />
      <Ref x={164} y={120} w={52} h={104} texto="Consola" rx={8} ty={170} />
      <circle cx={110} cy={112} r={34} className="dp-volante" />
      <circle cx={110} cy={112} r={10} className="dp-ref" />
      <rect x={102} y={146} width={16} height={34} className="dp-ref" />
      <Ref x={62} y={141} w={18} h={10} rx={2} />
      <text x={71} y={162} className="dp-txt">OBD</text>
      <Ref x={14} y={126} w={22} h={30} rx={3} />
      {[92, 112, 136].map((x) => <rect key={x} x={x} y={200} width={x === 136 ? 10 : 16} height={x === 136 ? 20 : 12} rx={2} className="dp-ref" />)}
      <text x={110} y={232} className="dp-txt dp-orienta">Pedales</text>
      <text x={300} y={232} className="dp-txt dp-orienta">Lado acompañante ▶</text>
    </g>
  );
}

function VistaAuto() {
  return (
    <g>
      <g transform="translate(20 200) scale(0.8) rotate(-90)">
        {[60, 290].flatMap((y) => [14, 164].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width={22} height={52} rx={6} className="dp-rueda" />))}
        <rect x={30} y={12} width={140} height={376} rx={42} className="dp-carro" />
        <path d="M44 150 Q100 136 156 150 L150 166 Q100 156 50 166 Z" className="dp-vidrio" />
        <path d="M50 316 Q100 308 150 316 L154 326 Q100 318 46 326 Z" className="dp-vidrio" />
        {ZONAS.filter((z) => !ZONAS_BAJO.includes(z)).flatMap((z) => FORMA_ZONA[z].map((r, i) => <rect key={`${z}-${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={6} className="dp-zona-guia" />))}
      </g>
      <text x={14} y={20} className="dp-txt dp-orienta" textAnchor="start">◀ Adelante</text>
      <text x={180} y={232} className="dp-txt dp-orienta">Abajo: lado del conductor</text>
    </g>
  );
}

const VISTAS: Record<Vista, (p: { disposicion: Disposicion }) => React.ReactElement> = { motor: VistaMotor, bajo: VistaBajo, cabina: VistaCabina, auto: VistaAuto };


/**
 * Dónde está la pieza: el dibujo de la parte del vehículo que corresponde, con la pieza marcada y su nombre.
 * Es una referencia general: la posición exacta cambia según el modelo.
 */
export function DiagramaPieza({ componente, zona, disposicion = "transversal", pieza, certeza = "habitual", compacto = false }: {
  componente?: IdPieza | null; zona?: Zona | null; disposicion?: Disposicion; pieza?: string; certeza?: Certeza; compacto?: boolean;
}) {
  const m = dondeMarcar(componente, zona, disposicion);
  if (!m) return null;
  const Fondo = VISTAS[m.vista];
  const [px, py] = m.punto;
  const texto = (pieza || (componente ? PIEZAS[componente].corto : "")).trim();
  const nombre = texto.length > 34 ? `${texto.slice(0, 33)}…` : texto;
  const dudosa = certeza === "no_segura";
  // El nombre va en una franja abajo, para no tapar ninguna pieza del dibujo.
  const franja = 248;
  return (
    <figure className={`diagrama-pieza${compacto ? " compacto" : ""}`}>
      <svg viewBox="0 0 360 284" role="img" aria-label={`${TITULO_VISTA[m.vista]}. Marcado: ${nombre || "la zona"}${zona ? `, ${NOMBRE_ZONA[zona]}` : ""}`}>
        <Fondo disposicion={disposicion} />
        {m.areas.map((a, i) => <rect key={i} x={a.x} y={a.y} width={a.w} height={a.h} rx={8} className="dp-area" />)}
        <line x1={px} y1={py + 12} x2={px} y2={franja} className="dp-flecha" />
        <circle cx={px} cy={py} r={13} className={`dp-pulso${dudosa ? " dudosa" : ""}`} />
        <circle cx={px} cy={py} r={6} className={`dp-punto${dudosa ? " dudosa" : ""}`} />
        <rect x={4} y={franja} width={352} height={32} rx={8} className={`dp-globo${dudosa ? " dudosa" : ""}`} />
        <text x={14} y={franja + 20} className="dp-globo-txt">{nombre ? `AQUÍ: ${nombre}` : "AQUÍ"}</text>
        <text x={346} y={franja + 20} className="dp-globo-sub" textAnchor="end">{TEXTO_CERTEZA[certeza]}</text>
      </svg>
      <figcaption>
        <strong>{TITULO_VISTA[m.vista]}</strong>
        {zona && <> · {NOMBRE_ZONA[zona]}</>}
        {certeza !== "confirmada" && <span className="suave"> · Referencia general: la posición exacta cambia según el modelo.</span>}
      </figcaption>
    </figure>
  );
}

/** Solo la zona (las guías de ubicación del taller). */
export function DiagramaZona({ zona, pieza, compacto = false, confirmada = false }: { zona: Zona; pieza?: string; compacto?: boolean; confirmada?: boolean }) {
  return <DiagramaPieza zona={zona} pieza={pieza} compacto={compacto} certeza={confirmada ? "confirmada" : "habitual"} />;
}
