"use client";

import { createContext, useContext } from "react";
import type { Carroceria } from "@/lib/auto3d";
import { dondeMarcar, PIEZAS, type Disposicion, type IdPieza, type Vista } from "@/lib/dibujo";
import { FORMA_ZONA, NOMBRE_ZONA, ZONAS, ZONAS_BAJO, type Zona } from "@/lib/zonas";
import { LupaPieza } from "./FormaPieza";

/** La carrocería del vehículo que se está viendo: cambia la silueta de los dibujos. */
export const CarroceriaDibujo = createContext<Carroceria | undefined>(undefined);

/** Las familias de silueta: cada una tiene su forma de lado y desde arriba. */
type Familia = "sedan" | "hatchback" | "alto" | "coupe" | "convertible" | "pickup" | "camion" | "van" | "bus" | "tracto";
function familiaDe(c?: Carroceria): Familia {
  switch (c) {
    case "hatchback": return "hatchback";
    case "station": case "suv": case "todoterreno": case "minivan": return "alto";
    case "coupe": return "coupe";
    case "convertible": return "convertible";
    case "pickup": return "pickup";
    case "camion": return "camion";
    case "van": case "furgon": return "van";
    case "bus": return "bus";
    case "tracto": return "tracto";
    default: return "sedan";
  }
}
/** El motor va bajo la cabina. */
const CABINA_SOBRE_MOTOR: Familia[] = ["camion", "bus", "tracto"];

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

/** Una pieza de referencia numerada en el dibujo (como en los despieces de los manuales). */
type Referencia = { nombre: string; b: [number, number]; id?: IdPieza };

/** Las referencias de cada vista, en el orden en que se numeran. Las coordenadas calzan con el dibujo. */
export function referencias(vista: Vista, disposicion: Disposicion = "transversal", carroceria?: Carroceria): Referencia[] {
  const longitudinal = disposicion === "longitudinal";
  const fam = familiaDe(carroceria);
  switch (vista) {
    case "motor":
      return [
        { nombre: "Radiador", b: [180, 27], id: "radiador" },
        { nombre: "Electroventilador", b: [140, 47], id: "ventilador" },
        { nombre: "Batería", b: [58, 70], id: "bateria" },
        { nombre: "Fusibles y relés", b: [58, 109], id: "caja_fusibles_motor" },
        { nombre: "Filtro de aire", b: [300, 70], id: "filtro_aire" },
        { nombre: "Depósito de refrigerante", b: [313, 139], id: "deposito_refrigerante" },
        { nombre: "Bomba y líquido de freno", b: [63, 188], id: "bomba_freno" },
        { nombre: "Unidad del ABS", b: [104, 199], id: "unidad_abs" },
        longitudinal
          ? { nombre: "Motor (bobinas al centro)", b: [180, 168] }
          : { nombre: "Motor, con el escape hacia adelante", b: [238, 148] },
        longitudinal ? { nombre: "Múltiple de admisión", b: [237, 122], id: "multiple_admision" } : { nombre: "Múltiple de admisión", b: [180, 173], id: "multiple_admision" },
        longitudinal ? { nombre: "Múltiple de escape", b: [124, 118], id: "multiple_escape" } : { nombre: "Múltiple de escape", b: [180, 70], id: "multiple_escape" },
        longitudinal ? { nombre: "Caja de cambios (hacia atrás)", b: [180, 197], id: "caja_cambios" } : { nombre: "Caja de cambios", b: [99, 124], id: "caja_cambios" },
        longitudinal ? { nombre: "Alternador", b: [150, 62], id: "alternador" } : { nombre: "Alternador y correa", b: [264, 140], id: "alternador" },
      ];
    case "bajo":
      return [
        { nombre: "Motor", b: [72, 122] },
        { nombre: "Caja de cambios", b: [121, 141], id: "caja_cambios" },
        { nombre: "Cárter (tapón del aceite)", b: [72, 164], id: "carter" },
        { nombre: "Sonda antes del catalizador (S1)", b: [128, 168], id: "sonda_antes" },
        { nombre: "Catalizador", b: [163, 200], id: "catalizador" },
        { nombre: "Sonda después del catalizador (S2)", b: [198, 168], id: "sonda_despues" },
        { nombre: "Estanque y bomba de combustible", b: [244, 153], id: "estanque" },
        { nombre: "Silenciador", b: [322, 200], id: "silenciador" },
      ];
    case "cabina":
      return [
        { nombre: "Tablero de instrumentos", b: [110, 71], id: "tablero_instrumentos" },
        { nombre: "Radio y clima", b: [190, 72] },
        { nombre: "Guantera", b: [291, 101] },
        { nombre: "Consola (módulo del airbag debajo)", b: [190, 150] },
        { nombre: "Volante y columna de dirección", b: [143, 98], id: "sensor_angulo_direccion" },
        { nombre: "Conector OBD2", b: [71, 162], id: "conector_obd" },
        { nombre: "Fusibles de la cabina", b: [25, 141], id: "caja_fusibles_cabina" },
        { nombre: "Pedales", b: [76, 210], id: "pedal_acelerador" },
      ];
    case "auto":
      return [
        { nombre: CABINA_SOBRE_MOTOR.includes(fam) ? "Motor (bajo la cabina)" : "Vano del motor", b: [84, 120] },
        { nombre: fam === "bus" ? "Pasillo y asientos" : "Cabina", b: [200, 120] },
        { nombre: fam === "pickup" || fam === "camion" ? "Caja de carga" : fam === "tracto" ? "Chasis y quinta rueda" : fam === "van" || fam === "bus" ? "Zona de carga o pasajeros" : "Maleta", b: [300, 120] },
        { nombre: "Ruedas delanteras", b: [89, 200] },
        { nombre: "Ruedas traseras", b: [273, 200] },
      ];
  }
}

/* ---------- Dibujo de cada vista (estilo de manual: línea oscura, sombra suave). ---------- */

const Caja = ({ x, y, w, h, rx = 4, c = "dp-p" }: { x: number; y: number; w: number; h: number; rx?: number; c?: string }) => (
  <rect x={x} y={y} width={w} height={h} rx={rx} className={c} />
);

function VistaMotor({ disposicion }: { disposicion: Disposicion }) {
  const longitudinal = disposicion === "longitudinal";
  return (
    <g>
      {/* Vano y torres de suspensión */}
      <rect x={4} y={4} width={352} height={232} rx={18} className="dp-vano" />
      <path d="M30 40 L30 214 M330 40 L330 214" className="dp-l" />
      <circle cx={30} cy={150} r={12} className="dp-p2" /><circle cx={30} cy={150} r={4} className="dp-osc" />
      <circle cx={330} cy={176} r={12} className="dp-p2" /><circle cx={330} cy={176} r={4} className="dp-osc" />
      <text x={180} y={12} className="dp-orienta">▲ Adelante (parachoques)</text>

      {/* Radiador con aletas y ventiladores */}
      <Caja x={60} y={18} w={240} h={18} rx={3} />
      {Array.from({ length: 39 }, (_, i) => <path key={i} d={`M${66 + i * 6} 20 v14`} className="dp-det" />)}
      {[140, 220].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={47} r={10} className="dp-p2" />
          <path d={`M${cx - 7} ${47} h14 M${cx} ${40} v14 M${cx - 5} ${42} l10 10 M${cx + 5} ${42} l-10 10`} className="dp-det" />
          <circle cx={cx} cy={47} r={2.5} className="dp-osc" />
        </g>
      ))}

      {/* Batería con bornes */}
      <Caja x={36} y={54} w={44} h={30} />
      <rect x={41} y={50} width={8} height={5} rx={1} className="dp-pos" />
      <rect x={67} y={50} width={8} height={5} rx={1} className="dp-osc" />
      <path d="M45 52 C45 44 30 44 28 52" className="dp-cable-rojo" />

      {/* Caja de fusibles */}
      <Caja x={38} y={96} w={40} h={26} />
      {[0, 1, 2, 3].map((i) => <rect key={i} x={43 + i * 8} y={100} width={4} height={7} className="dp-det-r" />)}
      <rect x={43} y={111} width={13} height={7} className="dp-det-r" /><rect x={59} y={111} width={13} height={7} className="dp-det-r" />

      {/* Filtro de aire y depósito */}
      <Caja x={276} y={52} w={48} h={34} rx={7} />
      <path d="M276 62 h48 M284 52 v-3 M316 52 v-3" className="dp-det" />
      <Caja x={300} y={124} w={26} h={30} rx={8} c="dp-traslucido" />
      <path d="M303 136 h20" className="dp-nivel" /><rect x={307} y={119} width={12} height={6} rx={2} className="dp-osc" />

      {/* Bomba de freno y ABS */}
      <Caja x={46} y={176} w={34} h={24} />
      <circle cx={63} cy={182} r={5} className="dp-traslucido" />
      <path d="M80 188 C86 188 88 196 92 198" className="dp-det-g" />
      <Caja x={92} y={190} w={24} h={18} rx={3} c="dp-p2" />
      <path d="M98 190 v-6 M104 190 v-8 M110 190 v-6" className="dp-det-g" />

      {longitudinal ? (
        <g>
          <path d="M276 66 C262 64 254 62 246 62" className="dp-ducto" />
          <rect x={136} y={56} width={88} height={130} rx={10} className="dp-motor" />
          <rect x={160} y={70} width={40} height={102} rx={6} className="dp-p" />
          {[82, 106, 130, 154].map((y) => <g key={y}><circle cx={180} cy={y} r={8} className="dp-bobina" /><circle cx={180} cy={y} r={3} className="dp-osc" /></g>)}
          <circle cx={150} cy={62} r={9} className="dp-p2" /><circle cx={150} cy={62} r={3} className="dp-osc" />
          <circle cx={180} cy={50} r={6} className="dp-p" />
          <path d="M143 62 Q180 40 210 62" className="dp-correa" />
          <Caja x={226} y={72} w={22} h={100} rx={6} />
          {[86, 110, 134, 158].map((y) => <path key={y} d={`M226 ${y} h-26`} className="dp-det" />)}
          <circle cx={242} cy={64} r={7} className="dp-p2" />
          <path d="M136 80 L124 84 L124 152 L136 156" className="dp-escape" />
          <Caja x={160} y={188} w={40} h={18} rx={4} />
          <path d="M140 176 q-6 6 0 10" className="dp-varilla" />
        </g>
      ) : (
        <g>
          <path d="M300 86 C300 130 270 150 252 168" className="dp-ducto" />
          <rect x={112} y={66} width={136} height={96} rx={10} className="dp-motor" />
          <rect x={124} y={104} width={112} height={30} rx={6} className="dp-p" />
          {[144, 168, 192, 216].map((x) => <g key={x}><circle cx={x} cy={119} r={8} className="dp-bobina" /><circle cx={x} cy={119} r={3} className="dp-osc" /></g>)}
          <path d="M126 66 L130 74 L230 74 L234 66" className="dp-escape" />
          <circle cx={226} cy={92} r={6} className="dp-tapa-aceite" />
          <path d="M130 150 q-6 -4 -2 -10" className="dp-varilla" />
          <Caja x={124} y={162} w={112} h={22} rx={6} />
          {[138, 162, 186, 210].map((x) => <path key={x} d={`M${x} 162 v-8`} className="dp-det" />)}
          <circle cx={246} cy={172} r={8} className="dp-p2" /><path d="M240 166 l12 12" className="dp-det" />
          <Caja x={84} y={92} w={30} h={64} rx={6} />
          <path d="M88 100 h22 M88 148 h22" className="dp-det" />
          {/* Correa de accesorios del lado del acompañante */}
          <circle cx={256} cy={100} r={6} className="dp-p" />
          <circle cx={264} cy={140} r={9} className="dp-p2" /><circle cx={264} cy={140} r={3} className="dp-osc" />
          <path d="M250 100 L255 140 M262 100 L273 140" className="dp-correa" />
        </g>
      )}
      <rect x={30} y={206} width={300} height={10} className="dp-p2" />
      <text x={180} y={229} className="dp-orienta">Cortafuego · parabrisas ▼</text>
      <text x={14} y={128} className="dp-orienta" transform="rotate(-90 14 128)">Conductor</text>
      <text x={346} y={128} className="dp-orienta" transform="rotate(90 346 128)">Acompañante</text>
    </g>
  );
}

/** La silueta de lado (y = 208 es el suelo; las ruedas van en x = 70 y x = 290). */
const LADO: Record<Familia, { carro: string; vidrio: string; det: string }> = {
  sedan: {
    carro: "M14 152 L20 112 Q30 98 70 94 L110 92 Q132 58 172 56 L250 56 Q282 58 302 92 L340 98 Q352 102 352 122 L350 152 Z",
    vidrio: "M118 92 Q136 64 170 62 L200 62 L200 92 Z M206 62 L248 62 Q276 64 292 92 L206 92 Z",
    det: "M203 60 v90 M120 100 h4 M210 100 h4",
  },
  hatchback: {
    carro: "M18 152 L22 112 Q32 98 70 94 L110 92 Q134 56 174 54 L286 54 Q308 56 318 84 L326 108 L326 152 Z",
    vidrio: "M118 92 Q138 62 172 60 L206 60 L206 92 Z M212 60 L282 60 Q300 62 308 88 L212 92 Z",
    det: "M209 58 v92 M122 100 h4 M216 100 h4",
  },
  alto: {
    carro: "M14 152 L16 108 Q24 94 62 90 L102 88 Q124 46 160 44 L322 44 Q346 46 348 76 L350 152 Z",
    vidrio: "M112 88 Q130 52 160 50 L196 50 L196 88 Z M202 50 L262 50 L262 88 L202 88 Z M268 50 L322 50 Q338 52 340 84 L268 88 Z",
    det: "M199 48 v102 M265 48 v102 M118 98 h4 M206 98 h4",
  },
  coupe: {
    carro: "M14 152 L20 114 Q30 102 70 98 L118 96 Q150 64 190 62 L240 62 Q276 66 310 96 L342 102 Q352 106 352 124 L350 152 Z",
    vidrio: "M126 96 Q154 70 188 68 L232 68 Q262 72 290 96 Z",
    det: "M128 104 h4",
  },
  convertible: {
    carro: "M14 152 L20 114 Q30 102 70 98 L136 96 L158 66 L164 68 L148 96 L342 102 Q352 106 352 124 L350 152 Z",
    vidrio: "M142 96 L160 70 L163 72 L148 96 Z",
    det: "M200 100 q14 -12 28 0 M250 100 q14 -12 28 0",
  },
  pickup: {
    carro: "M12 152 L16 108 Q24 94 62 90 L108 88 Q128 50 158 48 L220 48 Q228 48 230 58 L230 96 L350 96 L350 152 Z",
    vidrio: "M116 88 Q134 56 158 54 L184 54 L184 88 Z M190 54 L220 54 L222 88 L190 88 Z",
    det: "M230 96 v56 M234 104 h112 M187 52 v98",
  },
  camion: {
    carro: "M8 152 L8 66 Q10 38 36 34 L114 34 Q122 34 122 44 L122 152 Z M128 130 L128 44 L352 44 L352 130 Z",
    vidrio: "M14 84 Q16 46 40 42 L100 42 L100 84 Z",
    det: "M104 44 v100 M128 138 h224 M140 50 v76 M340 50 v76",
  },
  van: {
    carro: "M12 152 L14 104 Q20 90 46 86 L70 82 Q92 38 128 32 L340 32 Q352 34 352 52 L352 152 Z",
    vidrio: "M78 84 Q98 44 126 40 L160 40 L160 84 Z M166 40 L236 40 L236 84 L166 84 Z",
    det: "M163 38 v112 M240 38 v112 M170 96 h4",
  },
  bus: {
    carro: "M6 152 L6 40 Q8 20 32 18 L340 18 Q354 20 354 40 L354 152 Z",
    vidrio: "M12 92 Q12 28 34 26 L60 26 L60 92 Z M70 30 h270 v40 h-270 Z",
    det: "M66 26 v122 M96 30 v40 M126 30 v40 M156 30 v40 M186 30 v40 M216 30 v40 M246 30 v40 M276 30 v40 M306 30 v40",
  },
  tracto: {
    carro: "M6 152 L6 52 Q8 24 38 22 L120 22 Q132 22 132 34 L132 152 Z M132 138 L354 138 L354 150 L132 150 Z",
    vidrio: "M12 84 Q14 32 42 30 L104 30 L104 84 Z",
    det: "M110 22 v126 M270 130 h44 v8 h-44 Z",
  },
};

function VistaBajo({ carroceria }: { carroceria?: Carroceria }) {
  const fam = familiaDe(carroceria);
  const lado = LADO[fam];
  return (
    <g>
      <path d={lado.carro} className="dp-carro" />
      <path d={lado.vidrio} className="dp-vidrio" />
      <path d={lado.det} className="dp-det" />
      {fam === "tracto" && <circle cx={238} cy={182} r={24} className="dp-rueda dp-atras" />}
      <line x1={4} y1={208} x2={356} y2={208} className="dp-l" />
      {Array.from({ length: 22 }, (_, i) => <path key={i} d={`M${8 + i * 16} 208 l-8 8`} className="dp-det" />)}
      <circle cx={70} cy={182} r={24} className="dp-rueda dp-atras" />
      <circle cx={290} cy={182} r={24} className="dp-rueda dp-atras" />
      <Caja x={40} y={110} w={64} h={48} rx={6} />
      <path d="M48 118 h48 M48 126 h48" className="dp-det" />
      <Caja x={104} y={124} w={34} h={34} rx={5} />
      <Caja x={48} y={158} w={50} h={12} rx={4} c="dp-p2" />
      <rect x={66} y={169} width={6} height={4} rx={1} className="dp-osc" />
      <path d="M72 150 L96 178 L132 182 L348 182" className="dp-tubo" />
      <Caja x={142} y={174} w={42} h={16} rx={7} />
      {[150, 158, 166, 174].map((x) => <path key={x} d={`M${x} 176 v12`} className="dp-det" />)}
      <Caja x={300} y={172} w={44} h={20} rx={8} />
      <Caja x={214} y={140} w={60} h={26} rx={6} />
      <path d="M226 140 v26 M262 140 v26" className="dp-det-g" />
      <circle cx={244} cy={148} r={5} className="dp-p2" />
      <Caja x={280} y={146} w={16} h={12} rx={3} c="dp-osc" />
      {[128, 198].map((x) => <g key={x}><path d={`M${x} 182 v-8`} className="dp-det-g" /><circle cx={x} cy={182} r={4} className="dp-osc" /></g>)}
      <text x={fam === "sedan" || fam === "hatchback" || fam === "coupe" || fam === "convertible" ? 14 : 6} y={fam === "bus" || fam === "tracto" || fam === "camion" ? 12 : fam === "van" || fam === "alto" || fam === "pickup" ? 26 : 88} className="dp-orienta" textAnchor="start">◀ Adelante</text>
      <text x={180} y={232} className="dp-orienta">Visto desde el lado del conductor</text>
    </g>
  );
}

function VistaCabina() {
  return (
    <g>
      <path d="M24 8 L336 8 L318 46 L42 46 Z" className="dp-vidrio" />
      <path d="M60 14 L100 40 M250 14 L290 40" className="dp-reflejo" />
      <rect x={10} y={48} width={340} height={72} rx={14} className="dp-vano" />
      <Caja x={70} y={56} w={80} h={30} rx={10} />
      <circle cx={92} cy={71} r={10} className="dp-blanco" /><circle cx={128} cy={71} r={10} className="dp-blanco" />
      <path d="M92 71 l-6 -5 M128 71 l6 -6" className="dp-aguja" />
      <Caja x={164} y={58} w={52} h={56} />
      <rect x={170} y={63} width={40} height={18} rx={2} className="dp-pantalla" />
      {[174, 186, 198].map((x) => <circle key={x} cx={x + 4} cy={100} r={4} className="dp-p2" />)}
      <Caja x={250} y={86} w={82} h={30} rx={6} />
      <rect x={284} y={92} width={14} height={4} rx={2} className="dp-osc" />
      <Caja x={164} y={120} w={52} h={104} rx={8} />
      <rect x={184} y={132} width={12} height={28} rx={5} className="dp-p2" />
      <circle cx={110} cy={112} r={34} className="dp-volante" />
      <path d="M78 112 h20 M122 112 h20 M110 124 v20" className="dp-volante-r" />
      <circle cx={110} cy={112} r={11} className="dp-p2" />
      <rect x={102} y={146} width={16} height={34} className="dp-p" />
      <path d="M57 141 h28 l-3 12 h-22 z" className="dp-osc" />
      <Caja x={14} y={126} w={22} h={30} rx={3} />
      <path d="M17 132 h16 M17 138 h16 M17 144 h16" className="dp-det" />
      {[92, 112, 136].map((x) => <rect key={x} x={x} y={200} width={x === 136 ? 10 : 16} height={x === 136 ? 20 : 12} rx={2} className="dp-p2" />)}
      <text x={110} y={240} className="dp-orienta">Lado del conductor</text>
      <text x={300} y={240} className="dp-orienta">Acompañante ▶</text>
    </g>
  );
}

/** Desde arriba (antes de girar: y = 12 es el frente). */
function Planta({ fam }: { fam: Familia }) {
  switch (fam) {
    case "camion":
      return (
        <>
          <rect x={30} y={12} width={140} height={112} rx={16} className="dp-carro" />
          <rect x={26} y={132} width={148} height={256} rx={4} className="dp-carro" />
          <path d="M40 24 Q100 16 160 24 L156 40 Q100 34 44 40 Z" className="dp-vidrio" />
          <path d="M34 150 h132 M34 370 h132" className="dp-det" />
          <path d="M36 60 L24 68 M164 60 L176 68" className="dp-l" />
        </>
      );
    case "tracto":
      return (
        <>
          <rect x={28} y={12} width={144} height={130} rx={16} className="dp-carro" />
          <path d="M60 142 h12 v246 h-12 Z M128 142 h12 v246 h-12 Z" className="dp-carro" />
          <circle cx={100} cy={300} r={30} className="dp-p2" />
          <path d="M40 24 Q100 16 160 24 L156 42 Q100 36 44 42 Z" className="dp-vidrio" />
          <path d="M34 64 L22 72 M166 64 L178 72" className="dp-l" />
        </>
      );
    case "bus":
      return (
        <>
          <rect x={28} y={12} width={144} height={376} rx={14} className="dp-carro" />
          <path d="M38 22 Q100 14 162 22 L160 40 Q100 34 40 40 Z" className="dp-vidrio" />
          <path d="M100 60 v320" className="dp-det" />
          <path d="M34 44 L22 52 M166 44 L178 52" className="dp-l" />
        </>
      );
    case "van":
      return (
        <>
          <rect x={30} y={12} width={140} height={376} rx={26} className="dp-carro" />
          <path d="M42 80 Q100 66 158 80 L154 100 Q100 90 46 100 Z" className="dp-vidrio" />
          <path d="M36 92 L24 100 M164 92 L176 100" className="dp-l" />
        </>
      );
    case "pickup":
      return (
        <>
          <rect x={30} y={12} width={140} height={376} rx={30} className="dp-carro" />
          <path d="M44 150 Q100 136 156 150 L150 166 Q100 156 50 166 Z" className="dp-vidrio" />
          <path d="M40 240 h120 M44 250 h112 v126 h-112 Z" className="dp-det" />
          <path d="M36 140 L24 150 M164 140 L176 150" className="dp-l" />
        </>
      );
    default:
      return (
        <>
          <rect x={30} y={12} width={140} height={fam === "hatchback" ? 350 : 376} rx={42} className="dp-carro" />
          <path d="M44 150 Q100 136 156 150 L150 166 Q100 156 50 166 Z" className="dp-vidrio" />
          {fam !== "convertible" && <path d={fam === "hatchback" ? "M50 300 Q100 292 150 300 L154 312 Q100 304 46 312 Z" : "M50 316 Q100 308 150 316 L154 326 Q100 318 46 326 Z"} className="dp-vidrio" />}
          {fam === "convertible" && <path d="M56 200 h88 M56 250 h88" className="dp-det" />}
          <path d="M36 140 L24 150 M164 140 L176 150" className="dp-l" />
        </>
      );
  }
}

function VistaAuto({ carroceria }: { carroceria?: Carroceria }) {
  const fam = familiaDe(carroceria);
  const ejes = fam === "tracto" ? [60, 250, 310] : [60, 290];
  return (
    <g>
      <g transform="translate(20 200) scale(0.8) rotate(-90)">
        {ejes.flatMap((y) => [14, 164].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width={22} height={52} rx={6} className="dp-rueda" />))}
        <Planta fam={fam} />
        {ZONAS.filter((z) => !ZONAS_BAJO.includes(z)).flatMap((z) => FORMA_ZONA[z].map((r, i) => <rect key={`${z}-${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={6} className="dp-zona-guia" />))}
      </g>
      <text x={14} y={20} className="dp-orienta" textAnchor="start">◀ Adelante</text>
      <text x={180} y={232} className="dp-orienta">Abajo: lado del conductor</text>
    </g>
  );
}

const VISTAS: Record<Vista, (p: { disposicion: Disposicion; carroceria?: Carroceria }) => React.ReactElement> = { motor: VistaMotor, bajo: VistaBajo, cabina: VistaCabina, auto: VistaAuto };

/**
 * Dónde está la pieza: el dibujo de la parte del vehículo que corresponde, con las piezas numeradas,
 * la pieza buscada marcada y, al lado, cómo se ve esa pieza.
 * Es una referencia general: la posición exacta cambia según el modelo.
 */
export function DiagramaPieza({ componente, zona, disposicion = "transversal", pieza, certeza = "habitual", compacto = false }: {
  componente?: IdPieza | null; zona?: Zona | null; disposicion?: Disposicion; pieza?: string; certeza?: Certeza; compacto?: boolean;
}) {
  const carroceria = useContext(CarroceriaDibujo);
  const fam = familiaDe(carroceria);
  const m = dondeMarcar(componente, zona, disposicion);
  if (!m) return null;
  const Fondo = VISTAS[m.vista];
  const [px, py] = m.punto;
  const texto = (pieza || (componente ? PIEZAS[componente].corto : "")).trim();
  const nombre = texto.length > 34 ? `${texto.slice(0, 33)}…` : texto;
  const dudosa = certeza === "no_segura";
  // Las tarjetas chicas (sin pieza) van sin números ni lista, para no recargarlas.
  const numerado = !compacto || !!componente;
  const refs = numerado ? referencias(m.vista, disposicion, carroceria) : [];
  // El número de la pieza buscada no se dibuja encima del punto naranja.
  const tapa = (b: [number, number]) => Math.hypot(b[0] - px, b[1] - py) < 16;
  const franja = 248;
  return (
    <figure className={`diagrama-pieza${compacto ? " compacto" : ""}`}>
      <svg viewBox="0 0 360 284" role="img" aria-label={`${TITULO_VISTA[m.vista]}. Marcado: ${nombre || "la zona"}${zona ? `, ${NOMBRE_ZONA[zona]}` : ""}`}>
        <rect x={0} y={0} width={360} height={284} className="dp-papel" />
        <g className="dp-dibujo"><Fondo disposicion={disposicion} carroceria={carroceria} /></g>
        {refs.map((r, i) => !tapa(r.b) && (
          <g key={i} className={`dp-num${r.id && r.id === componente ? " es" : ""}`}>
            <circle cx={r.b[0]} cy={r.b[1]} r={6.5} />
            <text x={r.b[0]} y={r.b[1] + 3}>{i + 1}</text>
          </g>
        ))}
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
      {m.vista === "motor" && CABINA_SOBRE_MOTOR.includes(fam) && (
        <p className="dp-nota">
          {fam === "bus"
            ? "En los buses el motor puede ir adelante, bajo el piso o atrás: mira dónde está en este modelo. El dibujo muestra cómo se ordenan las piezas alrededor del motor."
            : "En este vehículo el motor va bajo la cabina: se llega levantando los asientos delanteros (Porter, Frontier y parecidos) o abatiendo la cabina hacia adelante (camiones más grandes). El dibujo muestra cómo se ordenan las piezas alrededor del motor."}
        </p>
      )}
      {numerado && (
        <div className="dp-pie">
          {componente && <LupaPieza componente={componente} />}
          {refs.length > 0 && (
            <ol className="dp-leyenda" aria-label="Piezas numeradas del dibujo">
              {refs.map((r, i) => (
                <li key={i} className={r.id && r.id === componente ? "es" : undefined}>
                  <span className="dp-leyenda-n">{i + 1}</span> {r.nombre}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </figure>
  );
}

/** Solo la zona (las guías de ubicación del taller). */
export function DiagramaZona({ zona, pieza, compacto = false, confirmada = false }: { zona: Zona; pieza?: string; compacto?: boolean; confirmada?: boolean }) {
  return <DiagramaPieza zona={zona} pieza={pieza} compacto={compacto} certeza={confirmada ? "confirmada" : "habitual"} />;
}
