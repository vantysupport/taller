/*
 * La «lupa» del diagrama: cómo se ve la pieza y cómo reconocerla.
 * Son dibujos genéricos de cada tipo de pieza (no de un modelo exacto), en estilo de manual técnico.
 */
import type { ReactElement } from "react";
import type { IdPieza } from "@/lib/dibujo";

type Forma =
  | "modulo" | "tablero" | "anillo" | "obd" | "fusibles" | "pedal" | "bateria" | "radiador" | "ventilador" | "deposito"
  | "termostato" | "sensor_roscado" | "filtro" | "maf" | "mariposa" | "multiple" | "sensor_brida" | "valvula" | "bobina"
  | "inyector" | "motor_electrico" | "caja" | "carter" | "catalizador" | "silenciador" | "estanque" | "bomba" | "canister"
  | "abs" | "epb" | "tpms" | "columna" | "modulo_abs";

export const FICHA_PIEZA: Record<IdPieza, { forma: Forma; reconocer: string }> = {
  pcm: { forma: "modulo", reconocer: "Caja metálica o plástica con uno o dos conectores grandes de muchos pines. Suele estar en el vano del motor, cerca de la batería, o bajo el tablero." },
  modulo_carroceria: { forma: "modulo", reconocer: "Módulo con varios conectores grandes, a menudo junto a la caja de fusibles de la cabina o integrado en ella." },
  tablero_instrumentos: { forma: "tablero", reconocer: "El cuadro de relojes frente al volante. Sale hacia atrás quitando su moldura; tiene uno o dos conectores atrás." },
  antena_inmovilizador: { forma: "anillo", reconocer: "Anillo de plástico alrededor de la chapa de contacto, con un cable delgado y un conector chico." },
  conector_obd: { forma: "obd", reconocer: "Conector de 16 pines en forma de trapecio, bajo el tablero del conductor. Pines 4 y 5: masa. Pin 16: batería (+12 V). Pines 6 y 14: red CAN. Pin 7: línea K." },
  caja_fusibles_cabina: { forma: "fusibles", reconocer: "Tapa en el costado del tablero o bajo el volante. Adentro, fusibles de colores y relés; la tapa o el manual dicen qué es cada uno." },
  modulo_airbag: { forma: "modulo", reconocer: "Módulo apernado al piso bajo la consola central. Su conector suele ser amarillo. Desconecta la batería y espera unos minutos antes de tocarlo." },
  pedal_acelerador: { forma: "pedal", reconocer: "El sensor va en la base del pedal, con un conector que suele tener 6 cables (son dos sensores en uno)." },
  bateria: { forma: "bateria", reconocer: "Caja con dos bornes: el positivo (+) es más grueso y suele tener tapa roja; el negativo (−) va a la carrocería." },
  caja_fusibles_motor: { forma: "fusibles", reconocer: "Caja negra con tapa en el vano del motor, cerca de la batería. Adentro: fusibles, maxifusibles y relés; la tapa trae el dibujo." },
  radiador: { forma: "radiador", reconocer: "Panel de aletas delgadas al frente del vano, con una manguera gruesa arriba y otra abajo." },
  ventilador: { forma: "ventilador", reconocer: "Aspas detrás del radiador, con el motor al centro y su conector." },
  deposito_refrigerante: { forma: "deposito", reconocer: "Botella de plástico con marcas MIN y MAX y tapa. No la abras con el motor caliente." },
  termostato: { forma: "termostato", reconocer: "Carcasa donde la manguera superior del radiador llega al motor, sujeta con dos o tres pernos." },
  sensor_temperatura: { forma: "sensor_roscado", reconocer: "Sensor chico atornillado en la carcasa del termostato o en la culata, con conector de 2 cables (a veces 3 o 4)." },
  filtro_aire: { forma: "filtro", reconocer: "Caja plástica con broches o tornillos; adentro, el filtro de papel plisado." },
  maf: { forma: "maf", reconocer: "Sensor enchufado en el ducto, entre la caja del filtro y la mariposa, con conector de 3 a 5 cables. No toques el elemento de adentro." },
  cuerpo_aceleracion: { forma: "mariposa", reconocer: "Cuerpo de aluminio con una placa redonda adentro, entre el ducto de aire y el múltiple. El motor eléctrico va al costado, con su conector." },
  multiple_admision: { forma: "multiple", reconocer: "Pieza (a menudo de plástico) con un tubo por cilindro, que lleva el aire desde la mariposa a la culata." },
  map: { forma: "sensor_brida", reconocer: "Sensor chico apernado al múltiple de admisión con un tornillo, con conector de 3 o 4 cables." },
  valvula_egr: { forma: "valvula", reconocer: "Válvula redonda apernada entre el escape y la admisión, con un conector (si es eléctrica) o una manguera de vacío." },
  bobinas: { forma: "bobina", reconocer: "Una bobina sobre cada bujía, encima de la culata, cada una con su conector; se sacan soltando un perno." },
  inyectores: { forma: "inyector", reconocer: "Cilindro delgado entre el riel de combustible y el múltiple o la culata, con conector de 2 cables." },
  multiple_escape: { forma: "multiple", reconocer: "Tubos de fierro que salen de la culata y se juntan en uno. Suele tener protector térmico, y la sonda S1 va cerca." },
  sensor_ckp: { forma: "sensor_brida", reconocer: "Sensor con una oreja y un perno, cerca de la polea del cigüeñal o en la campana de la caja, con conector de 2 o 3 cables." },
  sensor_cmp: { forma: "sensor_brida", reconocer: "Sensor con una oreja y un perno en la culata o en la tapa de válvulas, frente al árbol de levas, con conector de 3 cables." },
  alternador: { forma: "motor_electrico", reconocer: "Cilindro con polea y correa al frente del motor. Tiene un borne grueso (B+) y un conector chico." },
  caja_cambios: { forma: "caja", reconocer: "Pegada al motor por la campana. Con motor transversal queda a un costado; con motor longitudinal, hacia atrás." },
  bomba_freno: { forma: "deposito", reconocer: "Depósito traslúcido con tapa sobre la bomba, pegado al cortafuego del lado del conductor, con marcas MIN y MAX." },
  carter: { forma: "carter", reconocer: "Bandeja bajo el motor, con el tapón de vaciado del aceite." },
  motor_arranque: { forma: "motor_electrico", reconocer: "Cilindro apernado a la campana de la caja, con el solenoide encima y un cable grueso que viene de la batería." },
  sonda_antes: { forma: "sensor_roscado", reconocer: "Sensor atornillado en el tubo de escape antes del catalizador, con un cable hasta su conector (suele tener 4 cables: 2 del calefactor y 2 de señal)." },
  catalizador: { forma: "catalizador", reconocer: "Ensanche del tubo de escape con protector térmico, después del múltiple, entre las dos sondas." },
  sonda_despues: { forma: "sensor_roscado", reconocer: "Sensor atornillado en el tubo de escape después del catalizador, con un cable hasta su conector (suele tener 4 cables)." },
  silenciador: { forma: "silenciador", reconocer: "Tarro ovalado al final del escape, colgado con gomas." },
  estanque: { forma: "estanque", reconocer: "Estanque plástico o metálico bajo el asiento trasero, sujeto con dos zunchos." },
  bomba_combustible: { forma: "bomba", reconocer: "Va dentro del estanque. Se llega por una tapa bajo el asiento trasero o bajando el estanque; arriba tiene un conector de 4 o 5 cables." },
  canister: { forma: "canister", reconocer: "Tarro negro de carbón, cerca del estanque o en el vano, con dos o tres mangueras." },
  sensor_abs: { forma: "abs", reconocer: "Sensor con un perno en la mangueta, mirando al anillo dentado o al rodamiento, con su cable hasta un conector en el tapabarro." },
  freno_estacionamiento: { forma: "epb", reconocer: "Motor eléctrico apernado detrás de cada caliper trasero, con su conector de 2 cables." },
  sensor_tpms: { forma: "tpms", reconocer: "Sensor unido a la válvula de inflado, por dentro de la llanta. Se ve al desmontar el neumático." },
  sensor_angulo_direccion: { forma: "columna", reconocer: "Anillo en la columna de dirección, detrás del volante (junto al anillo del airbag), o abajo, en la cremallera." },
  unidad_abs: { forma: "modulo_abs", reconocer: "Bloque de aluminio con muchas cañerías de freno y el módulo electrónico con un conector grande, en el vano del motor." },
  filtro_dpf: { forma: "catalizador", reconocer: "Ensanche grande del escape en un diésel, después del catalizador, con sensores de presión y de temperatura." },
};

/* Trazos comunes. */
const L = { fill: "none", stroke: "#2b3140", strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
const C = { fill: "#eef1f6", stroke: "#2b3140", strokeWidth: 1.6, strokeLinejoin: "round" as const };
const O = { fill: "#3a404c", stroke: "#2b3140", strokeWidth: 1.2 };
const B = { fill: "#ffffff", stroke: "#2b3140", strokeWidth: 1.2 };

const conector = (x: number, y: number, w = 16, h = 10) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={2} {...O} />
    <path d={`M${x + 3} ${y + 3} h${w - 6} M${x + 3} ${y + 6.5} h${w - 6}`} stroke="#9aa3b2" strokeWidth={1} />
  </g>
);
const cable = (d: string) => <path d={d} fill="none" stroke="#2b3140" strokeWidth={2.2} strokeLinecap="round" />;

const FORMAS: Record<Forma, () => ReactElement> = {
  modulo: () => (
    <g>
      <path d="M18 30 h84 v40 h-84 z" {...C} />
      <path d="M10 34 h8 v8 h-8 z M102 34 h8 v8 h-8 z M10 58 h8 v8 h-8 z M102 58 h8 v8 h-8 z" {...B} />
      <circle cx={14} cy={38} r={1.8} fill="#2b3140" /><circle cx={106} cy={62} r={1.8} fill="#2b3140" />
      <path d="M22 34 h76" stroke="#c3cad6" strokeWidth={1} />
      {conector(28, 18, 30, 14)}{conector(64, 18, 24, 14)}
      {cable("M43 18 C43 8 30 8 22 6")}{cable("M76 18 C76 8 90 8 100 6")}
    </g>
  ),
  tablero: () => (
    <g>
      <path d="M8 66 Q8 22 60 20 Q112 22 112 66 z" {...C} />
      <circle cx={38} cy={48} r={15} {...B} /><circle cx={82} cy={48} r={15} {...B} />
      {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M38 48 m${-12 * Math.cos((i * Math.PI) / 4)} ${-12 * Math.sin((i * Math.PI) / 4)} l${2.5 * Math.cos((i * Math.PI) / 4)} ${2.5 * Math.sin((i * Math.PI) / 4)}`} {...L} strokeWidth={1} />)}
      <path d="M38 48 L28 40 M82 48 L90 38" stroke="#d1541b" strokeWidth={1.8} strokeLinecap="round" />
      <rect x={52} y={60} width={16} height={6} rx={1} {...O} />
    </g>
  ),
  anillo: () => (
    <g>
      <circle cx={60} cy={44} r={24} {...C} /><circle cx={60} cy={44} r={12} {...B} />
      <rect x={56} y={38} width={8} height={12} rx={1.5} {...O} />
      {cable("M82 52 C96 60 98 70 100 76")}{conector(92, 74, 16, 9)}
    </g>
  ),
  obd: () => (
    <g>
      <path d="M14 26 h92 l-8 38 h-76 z" {...C} />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <circle key={`a${i}`} cx={25 + i * 10} cy={38} r={2.6} fill={[3, 4].includes(i) ? "#2b3140" : i === 5 ? "#1f4fd1" : i === 6 ? "#b45d00" : "#fff"} stroke="#2b3140" strokeWidth={1} />)}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <circle key={`b${i}`} cx={29 + i * 9} cy={52} r={2.6} fill={i === 7 ? "#c0261c" : i === 5 ? "#1f4fd1" : "#fff"} stroke="#2b3140" strokeWidth={1} />)}
      <text x={25} y={22} fontSize={7} fill="#2b3140" textAnchor="middle">1</text>
      <text x={95} y={22} fontSize={7} fill="#2b3140" textAnchor="middle">8</text>
      <text x={29} y={74} fontSize={7} fill="#2b3140" textAnchor="middle">9</text>
      <text x={92} y={74} fontSize={7} fill="#2b3140" textAnchor="middle">16</text>
    </g>
  ),
  fusibles: () => (
    <g>
      <rect x={14} y={14} width={92} height={62} rx={5} {...C} />
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={22 + i * 10} y={22} width={6} height={14} rx={1} fill={["#e0b100", "#1f4fd1", "#c0261c", "#2f8f4e", "#e0b100", "#d1541b"][i]} stroke="#2b3140" strokeWidth={1} />)}
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={`b${i}`} x={22 + i * 10} y={42} width={6} height={14} rx={1} fill={["#c0261c", "#e0b100", "#1f4fd1", "#e0b100", "#2f8f4e", "#c0261c"][i]} stroke="#2b3140" strokeWidth={1} />)}
      <rect x={84} y={22} width={16} height={16} rx={2} {...O} /><rect x={84} y={42} width={16} height={16} rx={2} {...O} />
      <rect x={22} y={62} width={20} height={8} rx={1.5} fill="#f2c94c" stroke="#2b3140" strokeWidth={1} />
    </g>
  ),
  pedal: () => (
    <g>
      <path d="M50 10 L56 10 L66 66" {...L} strokeWidth={3} />
      <rect x={52} y={60} width={26} height={18} rx={3} transform="rotate(-12 65 69)" {...C} />
      <rect x={38} y={6} width={30} height={16} rx={3} {...C} />
      {conector(20, 8, 16, 10)}{cable("M20 13 C10 13 8 22 6 30")}
    </g>
  ),
  bateria: () => (
    <g>
      <path d="M14 30 h92 v46 h-92 z" {...C} />
      <path d="M14 30 l8 -8 h76 l8 8" {...C} />
      <rect x={28} y={14} width={12} height={10} rx={2} fill="#c0261c" stroke="#2b3140" strokeWidth={1.2} />
      <rect x={80} y={16} width={10} height={8} rx={2} {...O} />
      <text x={34} y={46} fontSize={13} fontWeight={700} fill="#c0261c" textAnchor="middle">+</text>
      <text x={85} y={46} fontSize={13} fontWeight={700} fill="#2b3140" textAnchor="middle">−</text>
      <path d="M14 58 h92" stroke="#c3cad6" strokeWidth={1} />
    </g>
  ),
  radiador: () => (
    <g>
      <rect x={10} y={16} width={100} height={58} rx={3} {...C} />
      {Array.from({ length: 16 }, (_, i) => <path key={i} d={`M${16 + i * 5.8} 20 v50`} stroke="#9aa3b2" strokeWidth={1} />)}
      <rect x={4} y={22} width={8} height={46} rx={2} {...B} /><rect x={108} y={22} width={8} height={46} rx={2} {...B} />
      <path d="M112 24 h6 M2 66 h6" {...L} strokeWidth={4} />
    </g>
  ),
  ventilador: () => (
    <g>
      <circle cx={60} cy={45} r={34} {...C} />
      {[0, 72, 144, 216, 288].map((a) => <path key={a} d="M60 45 C70 30 82 28 86 36 C80 42 70 46 60 45" fill="#cfd6e2" stroke="#2b3140" strokeWidth={1.2} transform={`rotate(${a} 60 45)`} />)}
      <circle cx={60} cy={45} r={8} {...O} />
      {conector(92, 74, 16, 9)}
    </g>
  ),
  deposito: () => (
    <g>
      <path d="M24 22 h72 q6 0 6 6 v44 q0 6 -6 6 h-72 q-6 0 -6 -6 v-44 q0 -6 6 -6 z" fill="#f4f7fb" stroke="#2b3140" strokeWidth={1.6} />
      <path d="M20 56 h80" fill="none" stroke="#7fb2e5" strokeWidth={1} />
      <rect x={22} y={56} width={76} height={20} fill="#cfe2f6" opacity={0.7} />
      <path d="M86 40 h10 M86 60 h10" {...L} strokeWidth={1.2} />
      <text x={82} y={42} fontSize={7} textAnchor="end" fill="#2b3140">MAX</text>
      <text x={82} y={62} fontSize={7} textAnchor="end" fill="#2b3140">MIN</text>
      <rect x={42} y={10} width={22} height={14} rx={3} {...O} />
    </g>
  ),
  termostato: () => (
    <g>
      <path d="M30 30 h50 v30 h-50 z" {...C} />
      <path d="M80 38 h28 v14 h-28" {...C} />
      <circle cx={36} cy={36} r={2.5} {...B} /><circle cx={74} cy={54} r={2.5} {...B} />
      <path d="M30 70 h50" {...L} strokeDasharray="3 3" />
      <text x={55} y={82} fontSize={7} textAnchor="middle" fill="#6d7480">hacia el motor</text>
    </g>
  ),
  sensor_roscado: () => (
    <g>
      <path d="M40 60 h40" stroke="#6d7480" strokeWidth={10} />
      <path d="M20 66 h80" {...L} />
      <path d="M52 40 h16 l3 6 h-22 z" {...C} />
      <path d="M50 46 h20 v8 h-20 z" {...C} />
      {[0, 1, 2].map((i) => <path key={i} d={`M53 ${57 + i * 3} h14`} {...L} strokeWidth={1} />)}
      {cable("M60 40 C60 24 80 18 94 16")}{conector(94, 10, 16, 11)}
      <text x={60} y={84} fontSize={7} textAnchor="middle" fill="#6d7480">rosca en el tubo o la culata</text>
    </g>
  ),
  filtro: () => (
    <g>
      <rect x={12} y={24} width={96} height={46} rx={6} {...C} />
      <path d="M12 42 h96" {...L} />
      {[22, 52, 82].map((x) => <rect key={x} x={x} y={38} width={10} height={8} rx={1.5} {...O} />)}
      {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${20 + i * 7} 50 l3.5 14 l3.5 -14`} {...L} strokeWidth={0.9} />)}
      <path d="M108 40 h10 v16 h-10" {...C} />
    </g>
  ),
  maf: () => (
    <g>
      <rect x={10} y={40} width={100} height={26} rx={12} {...C} />
      <rect x={48} y={22} width={24} height={22} rx={3} {...O} />
      <rect x={56} y={44} width={8} height={16} fill="#cfd6e2" stroke="#2b3140" strokeWidth={1} />
      {cable("M60 22 C60 12 78 10 92 10")}{conector(92, 4, 16, 10)}
      <path d="M2 53 h8 M110 53 h8" {...L} strokeWidth={1} strokeDasharray="2 2" />
      <text x={60} y={84} fontSize={7} textAnchor="middle" fill="#6d7480">aire → hacia la mariposa</text>
    </g>
  ),
  mariposa: () => (
    <g>
      <rect x={18} y={20} width={64} height={60} rx={8} {...C} />
      <circle cx={50} cy={50} r={22} {...B} />
      <ellipse cx={50} cy={50} rx={20} ry={6} transform="rotate(-30 50 50)" fill="#cfd6e2" stroke="#2b3140" strokeWidth={1.2} />
      <rect x={82} y={30} width={26} height={30} rx={4} {...C} />
      {conector(88, 62, 16, 10)}
    </g>
  ),
  multiple: () => (
    <g>
      <rect x={14} y={18} width={92} height={18} rx={6} {...C} />
      {[24, 46, 68, 90].map((x) => <path key={x} d={`M${x - 6} 36 v30 h12 v-30`} {...C} />)}
      <rect x={10} y={66} width={100} height={8} rx={2} {...B} />
    </g>
  ),
  sensor_brida: () => (
    <g>
      <rect x={44} y={40} width={22} height={36} rx={4} {...C} />
      <path d="M30 40 h50 v10 h-50 z" {...C} />
      <circle cx={36} cy={45} r={3} {...B} />
      <rect x={46} y={22} width={18} height={18} rx={3} {...O} />
      {cable("M55 22 C55 12 74 10 88 10")}{conector(88, 4, 16, 10)}
    </g>
  ),
  valvula: () => (
    <g>
      <circle cx={52} cy={40} r={24} {...C} />
      <path d="M22 64 h60 v10 h-60 z" {...C} />
      <circle cx={28} cy={69} r={2.5} {...B} /><circle cx={76} cy={69} r={2.5} {...B} />
      {conector(72, 16, 18, 11)}
    </g>
  ),
  bobina: () => (
    <g>
      <rect x={40} y={14} width={36} height={22} rx={4} {...C} />
      <rect x={50} y={36} width={16} height={44} rx={4} {...C} />
      <path d="M76 20 h10 v8 h-10" {...C} />
      {conector(84, 18, 14, 10)}
      <circle cx={46} cy={20} r={2.5} {...B} />
      <path d="M58 80 v6" {...L} />
    </g>
  ),
  inyector: () => (
    <g>
      <rect x={52} y={10} width={16} height={16} rx={3} {...C} />
      <rect x={48} y={26} width={24} height={30} rx={4} {...C} />
      <path d="M54 56 h12 l-2 18 h-8 z" {...C} />
      <path d="M60 74 v8" {...L} strokeDasharray="1.5 2" />
      {conector(72, 32, 16, 10)}
    </g>
  ),
  motor_electrico: () => (
    <g>
      <rect x={30} y={22} width={62} height={46} rx={20} {...C} />
      {[40, 52, 64, 76].map((x) => <path key={x} d={`M${x} 26 v38`} stroke="#9aa3b2" strokeWidth={1} />)}
      <rect x={14} y={36} width={16} height={18} rx={3} {...O} />
      <circle cx={100} cy={45} r={6} {...B} />
      <path d="M96 30 h10" {...L} strokeWidth={3} />
    </g>
  ),
  caja: () => (
    <g>
      <path d="M14 20 L44 14 L44 76 L14 70 z" {...C} />
      <rect x={44} y={24} width={60} height={42} rx={8} {...C} />
      <circle cx={74} cy={45} r={6} {...B} />
      <text x={29} y={86} fontSize={7} textAnchor="middle" fill="#6d7480">campana</text>
    </g>
  ),
  carter: () => (
    <g>
      <path d="M10 24 h100 l-12 40 h-76 z" {...C} />
      <path d="M10 24 h100" {...L} strokeWidth={3} />
      <path d="M78 64 v8 h10 v-8" {...O} />
      <text x={83} y={84} fontSize={7} textAnchor="middle" fill="#6d7480">tapón</text>
    </g>
  ),
  catalizador: () => (
    <g>
      <path d="M4 45 h22 M94 45 h22" stroke="#6d7480" strokeWidth={8} />
      <path d="M26 28 h68 q8 0 8 8 v18 q0 8 -8 8 h-68 q-8 0 -8 -8 v-18 q0 -8 8 -8 z" {...C} />
      {[36, 48, 60, 72, 84].map((x) => <path key={x} d={`M${x} 30 v30`} stroke="#9aa3b2" strokeWidth={1} />)}
      <rect x={22} y={34} width={6} height={22} rx={1} {...B} /><rect x={92} y={34} width={6} height={22} rx={1} {...B} />
    </g>
  ),
  silenciador: () => (
    <g>
      <path d="M4 45 h18" stroke="#6d7480" strokeWidth={8} />
      <ellipse cx={62} cy={45} rx={42} ry={22} {...C} />
      <path d="M100 45 h16" stroke="#6d7480" strokeWidth={8} />
      <path d="M40 24 v-8 M84 24 v-8" {...L} />
      <circle cx={40} cy={14} r={3} {...O} /><circle cx={84} cy={14} r={3} {...O} />
    </g>
  ),
  estanque: () => (
    <g>
      <path d="M12 30 Q12 20 24 20 h72 q12 0 12 10 v30 q0 12 -12 12 h-72 q-12 0 -12 -12 z" {...C} />
      <path d="M36 16 v60 M84 16 v60" {...L} strokeWidth={3} />
      <circle cx={60} cy={30} r={7} {...B} />
    </g>
  ),
  bomba: () => (
    <g>
      <path d="M12 30 Q12 20 24 20 h72 q12 0 12 10 v34 q0 12 -12 12 h-72 q-12 0 -12 -12 z" fill="#f4f7fb" stroke="#9aa3b2" strokeWidth={1.2} strokeDasharray="3 2" />
      <circle cx={60} cy={20} r={14} {...C} />
      <rect x={50} y={28} width={20} height={38} rx={6} {...C} />
      {conector(52, 4, 16, 10)}
    </g>
  ),
  canister: () => (
    <g>
      <rect x={26} y={18} width={68} height={58} rx={10} {...O} />
      {[42, 60, 78].map((x) => <path key={x} d={`M${x} 18 v-10`} stroke="#2b3140" strokeWidth={4} strokeLinecap="round" />)}
    </g>
  ),
  abs: () => (
    <g>
      <circle cx={52} cy={48} r={34} {...C} />
      <circle cx={52} cy={48} r={22} fill="none" stroke="#2b3140" strokeWidth={1.2} strokeDasharray="2.5 2" />
      <circle cx={52} cy={48} r={10} {...B} />
      <rect x={82} y={30} width={10} height={20} rx={2} {...O} />
      {cable("M92 36 C104 32 108 24 110 14")}
    </g>
  ),
  epb: () => (
    <g>
      <circle cx={44} cy={48} r={34} {...C} />
      <circle cx={44} cy={48} r={10} {...B} />
      <path d="M66 22 q18 26 0 52 h12 q12 -26 0 -52 z" fill="#cfd6e2" stroke="#2b3140" strokeWidth={1.4} />
      <rect x={80} y={34} width={30} height={24} rx={6} fill="#d1541b" fillOpacity={0.18} stroke="#2b3140" strokeWidth={1.4} />
      {conector(92, 60, 16, 10)}
      <text x={95} y={30} fontSize={7} textAnchor="middle" fill="#6d7480">motor</text>
    </g>
  ),
  tpms: () => (
    <g>
      <path d="M8 70 Q60 40 112 70" fill="none" stroke="#2b3140" strokeWidth={6} />
      <rect x={40} y={46} width={30} height={14} rx={4} {...C} />
      <path d="M70 52 L90 30" stroke="#2b3140" strokeWidth={5} strokeLinecap="round" />
      <circle cx={92} cy={28} r={4} {...O} />
      <text x={60} y={86} fontSize={7} textAnchor="middle" fill="#6d7480">dentro de la llanta</text>
    </g>
  ),
  columna: () => (
    <g>
      <circle cx={34} cy={45} r={28} fill="none" stroke="#2b3140" strokeWidth={6} />
      <path d="M34 45 L110 70" stroke="#2b3140" strokeWidth={8} />
      <ellipse cx={70} cy={57} rx={8} ry={16} transform="rotate(-18 70 57)" fill="#d1541b" fillOpacity={0.2} stroke="#2b3140" strokeWidth={1.4} />
      {conector(78, 24, 16, 10)}
    </g>
  ),
  modulo_abs: () => (
    <g>
      <rect x={20} y={30} width={50} height={42} rx={4} {...C} />
      <rect x={70} y={34} width={30} height={34} rx={4} {...O} />
      {[30, 42, 54].map((x) => <path key={x} d={`M${x} 30 v-16`} stroke="#6d7480" strokeWidth={3} />)}
      {[26, 38, 50, 62].map((x) => <circle key={x} cx={x} cy={40} r={2.5} {...B} />)}
      {conector(76, 24, 18, 10)}
    </g>
  ),
};

/** La lupa: el dibujo de la pieza y cómo reconocerla. */
export function LupaPieza({ componente }: { componente: IdPieza }) {
  const ficha = FICHA_PIEZA[componente];
  const Dibujo = FORMAS[ficha.forma];
  return (
    <div className="dp-lupa">
      <svg viewBox="0 0 120 92" role="img" aria-label="Cómo se ve la pieza">
        <circle cx={60} cy={46} r={44} fill="#fbfcfe" stroke="#d6dbe6" strokeWidth={1} />
        <Dibujo />
      </svg>
      <p><strong>Cómo reconocerla:</strong> {ficha.reconocer}</p>
    </div>
  );
}
