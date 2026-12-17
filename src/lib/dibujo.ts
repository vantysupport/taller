/**
 * Piezas que se pueden marcar en el dibujo, con su posición habitual en cada vista.
 * Es una referencia general: la posición exacta la confirma el taller con sus fotos.
 */
import { FORMA_ZONA, type Zona } from "./zonas";

/** motor: el vano visto desde arriba. bajo: el vehículo de lado, por debajo. cabina: el tablero desde el asiento. auto: todo el vehículo desde arriba. */
export type Vista = "motor" | "bajo" | "cabina" | "auto";
export const DISPOSICIONES = ["transversal", "longitudinal"] as const;
export type Disposicion = (typeof DISPOSICIONES)[number];
type Punto = readonly [number, number];

interface Pieza {
  /** Lo que se escribe en el globo del dibujo. */
  corto: string;
  /** El nombre que elige la IA. */
  nombre: string;
  vista: Vista;
  /** Posición con motor transversal (o la única). */
  t: Punto;
  /** Posición con motor longitudinal, si cambia. */
  l?: Punto;
  /** Su lugar cambia mucho entre modelos: manda la zona que diga la IA o el taller. */
  variable?: boolean;
  /** Se marca una zona entera (por ejemplo, las cuatro ruedas), no un punto. */
  zonaFija?: Zona;
}

export const PIEZAS = {
  pcm: { corto: "PCM / ECU", nombre: "PCM o ECU (computador del motor)", vista: "motor", t: [58, 150], variable: true },
  modulo_carroceria: { corto: "Módulo de carrocería", nombre: "BCM, GEM o módulo de carrocería", vista: "cabina", t: [48, 168], variable: true },
  tablero_instrumentos: { corto: "Tablero de instrumentos", nombre: "Tablero de instrumentos (cluster)", vista: "cabina", t: [110, 73] },
  antena_inmovilizador: { corto: "Antena del inmovilizador", nombre: "Antena del inmovilizador (anillo en la chapa de contacto)", vista: "cabina", t: [150, 120] },
  conector_obd: { corto: "Conector OBD2", nombre: "Conector OBD2 de diagnóstico", vista: "cabina", t: [71, 146] },
  caja_fusibles_cabina: { corto: "Fusibles de cabina", nombre: "Caja de fusibles de la cabina", vista: "cabina", t: [26, 140], variable: true },
  modulo_airbag: { corto: "Módulo del airbag", nombre: "Módulo del airbag", vista: "cabina", t: [190, 200] },
  pedal_acelerador: { corto: "Pedal / sensor del acelerador", nombre: "Pedal del acelerador con su sensor", vista: "cabina", t: [140, 206] },
  bateria: { corto: "Batería", nombre: "Batería", vista: "motor", t: [58, 68], variable: true },
  caja_fusibles_motor: { corto: "Fusibles y relés del motor", nombre: "Caja de fusibles y relés del motor", vista: "motor", t: [58, 109], variable: true },
  radiador: { corto: "Radiador", nombre: "Radiador", vista: "motor", t: [180, 27] },
  ventilador: { corto: "Electroventilador", nombre: "Electroventilador del radiador", vista: "motor", t: [140, 47] },
  deposito_refrigerante: { corto: "Depósito de refrigerante", nombre: "Depósito de refrigerante", vista: "motor", t: [318, 140] },
  termostato: { corto: "Termostato", nombre: "Termostato", vista: "motor", t: [252, 96], l: [180, 50] },
  sensor_temperatura: { corto: "Sensor de temperatura (ECT)", nombre: "Sensor de temperatura del refrigerante (ECT)", vista: "motor", t: [252, 110], l: [194, 50] },
  filtro_aire: { corto: "Filtro de aire", nombre: "Caja del filtro de aire", vista: "motor", t: [300, 68] },
  maf: { corto: "Sensor MAF", nombre: "Sensor MAF (flujo de aire)", vista: "motor", t: [300, 100], l: [266, 64] },
  cuerpo_aceleracion: { corto: "Cuerpo de aceleración", nombre: "Cuerpo de aceleración (mariposa)", vista: "motor", t: [246, 172], l: [242, 64] },
  multiple_admision: { corto: "Múltiple de admisión", nombre: "Múltiple de admisión", vista: "motor", t: [180, 173], l: [237, 122] },
  map: { corto: "Sensor MAP", nombre: "Sensor MAP (presión del múltiple)", vista: "motor", t: [212, 173], l: [237, 150] },
  valvula_egr: { corto: "Válvula EGR", nombre: "Válvula EGR", vista: "motor", t: [142, 173], l: [128, 152] },
  bobinas: { corto: "Bobinas y bujías", nombre: "Bobinas y bujías", vista: "motor", t: [180, 119], l: [180, 118] },
  inyectores: { corto: "Inyectores", nombre: "Inyectores", vista: "motor", t: [180, 152], l: [222, 118] },
  multiple_escape: { corto: "Múltiple de escape", nombre: "Múltiple de escape", vista: "motor", t: [180, 70], l: [132, 118] },
  sensor_ckp: { corto: "Sensor de cigüeñal (CKP)", nombre: "Sensor de posición del cigüeñal (CKP)", vista: "motor", t: [124, 150], l: [180, 180] },
  sensor_cmp: { corto: "Sensor de árbol de levas (CMP)", nombre: "Sensor de posición del árbol de levas (CMP)", vista: "motor", t: [238, 119], l: [166, 62] },
  alternador: { corto: "Alternador", nombre: "Alternador", vista: "motor", t: [264, 140], l: [150, 62] },
  caja_cambios: { corto: "Caja de cambios", nombre: "Caja de cambios", vista: "motor", t: [99, 124], l: [180, 197] },
  bomba_freno: { corto: "Bomba de freno", nombre: "Bomba de freno y depósito del líquido", vista: "motor", t: [62, 190] },
  carter: { corto: "Cárter", nombre: "Cárter de aceite", vista: "bajo", t: [72, 168] },
  motor_arranque: { corto: "Motor de arranque", nombre: "Motor de arranque", vista: "bajo", t: [118, 156] },
  sonda_antes: { corto: "Sonda antes del catalizador (S1)", nombre: "Sonda de oxígeno antes del catalizador (sensor 1)", vista: "bajo", t: [128, 182] },
  catalizador: { corto: "Catalizador", nombre: "Catalizador", vista: "bajo", t: [162, 182] },
  sonda_despues: { corto: "Sonda después del catalizador (S2)", nombre: "Sonda de oxígeno después del catalizador (sensor 2)", vista: "bajo", t: [198, 182] },
  silenciador: { corto: "Silenciador", nombre: "Silenciador y salida de escape", vista: "bajo", t: [322, 182] },
  estanque: { corto: "Estanque de combustible", nombre: "Estanque de combustible", vista: "bajo", t: [244, 160] },
  bomba_combustible: { corto: "Bomba de combustible", nombre: "Bomba de combustible (dentro del estanque)", vista: "bajo", t: [244, 148] },
  canister: { corto: "Cánister (EVAP)", nombre: "Cánister del sistema EVAP", vista: "bajo", t: [288, 152] },
  sensor_abs: { corto: "Sensor de rueda (ABS)", nombre: "Sensor de velocidad de rueda (ABS)", vista: "auto", t: [0, 0], zonaFija: "ruedas_delanteras" },
  freno_estacionamiento: { corto: "Freno de mano eléctrico (calipers traseros)", nombre: "Freno de estacionamiento eléctrico (motores en los calipers traseros)", vista: "auto", t: [0, 0], zonaFija: "ruedas_traseras" },
  sensor_tpms: { corto: "Sensores TPMS (en las válvulas)", nombre: "Sensores de presión de neumáticos TPMS (en las válvulas)", vista: "auto", t: [0, 0], zonaFija: "ruedas_delanteras" },
  sensor_angulo_direccion: { corto: "Sensor de ángulo de dirección", nombre: "Sensor de ángulo de dirección (SAS, en la columna bajo el volante)", vista: "cabina", t: [110, 150] },
  unidad_abs: { corto: "Unidad del ABS", nombre: "Unidad hidráulica y módulo del ABS", vista: "motor", t: [104, 200], variable: true },
  filtro_dpf: { corto: "Filtro de partículas (DPF)", nombre: "Filtro de partículas diésel (DPF)", vista: "bajo", t: [204, 182] },
} as const satisfies Record<string, Pieza>;

export type IdPieza = keyof typeof PIEZAS;
export const IDS_PIEZA = Object.keys(PIEZAS) as IdPieza[];
export const NOMBRES_PIEZA_IA: string[] = IDS_PIEZA.map((id) => PIEZAS[id].nombre);

/** Acepta la clave («maf») o el nombre que elige la IA. */
export function leerPieza(x: unknown): IdPieza | null {
  if (typeof x !== "string") return null;
  if ((IDS_PIEZA as string[]).includes(x)) return x as IdPieza;
  return IDS_PIEZA.find((id) => PIEZAS[id].nombre === x) ?? null;
}

export const NOMBRE_DISPOSICION: Record<Disposicion, string> = {
  transversal: "Motor transversal (atravesado, casi siempre tracción delantera)",
  longitudinal: "Motor longitudinal (a lo largo, tracción trasera o 4x4 tipo camioneta)",
};
export function leerDisposicion(x: unknown): Disposicion | null {
  if ((DISPOSICIONES as readonly unknown[]).includes(x)) return x as Disposicion;
  return DISPOSICIONES.find((d) => NOMBRE_DISPOSICION[d] === x) ?? null;
}

interface Rect { x: number; y: number; w: number; h: number }

/** En el dibujo del auto entero (vertical, 200 × 400) se gira para que quede acostado: frente a la izquierda. */
export const girarAuto = (x: number, y: number): Punto => [0.8 * y + 20, 200 - 0.8 * x];
const girarRect = (r: Rect): Rect => {
  const [x1, y1] = girarAuto(r.x, r.y);
  const [x2, y2] = girarAuto(r.x + r.w, r.y + r.h);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
};

/** Cada zona, en qué vista se dibuja y su área. */
export const ZONA_EN_VISTA: Record<Zona, { vista: Vista; areas: Rect[] }> = {
  motor_adelante: { vista: "motor", areas: [{ x: 40, y: 14, w: 280, h: 44 }] },
  motor_izquierda: { vista: "motor", areas: [{ x: 30, y: 60, w: 74, h: 140 }] },
  motor_centro: { vista: "motor", areas: [{ x: 106, y: 60, w: 148, h: 128 }] },
  motor_derecha: { vista: "motor", areas: [{ x: 256, y: 60, w: 74, h: 140 }] },
  motor_fondo: { vista: "motor", areas: [{ x: 40, y: 188, w: 280, h: 28 }] },
  tablero_conductor: { vista: "cabina", areas: [{ x: 14, y: 122, w: 146, h: 96 }] },
  tablero_acompanante: { vista: "cabina", areas: [{ x: 222, y: 84, w: 130, h: 110 }] },
  consola: { vista: "cabina", areas: [{ x: 162, y: 118, w: 56, h: 108 }] },
  bajo_motor: { vista: "bajo", areas: [{ x: 34, y: 104, w: 112, h: 80 }] },
  bajo_escape: { vista: "bajo", areas: [{ x: 96, y: 172, w: 252, h: 22 }] },
  bajo_tanque: { vista: "bajo", areas: [{ x: 206, y: 140, w: 76, h: 38 }] },
  asiento_trasero: { vista: "auto", areas: FORMA_ZONA.asiento_trasero.map(girarRect) },
  maleta: { vista: "auto", areas: FORMA_ZONA.maleta.map(girarRect) },
  ruedas_delanteras: { vista: "auto", areas: FORMA_ZONA.ruedas_delanteras.map(girarRect) },
  ruedas_traseras: { vista: "auto", areas: FORMA_ZONA.ruedas_traseras.map(girarRect) },
};

const centro = (r: Rect): Punto => [r.x + r.w / 2, r.y + r.h / 2];

export interface Marca {
  vista: Vista;
  /** Dónde va la flecha. */
  punto: Punto;
  /** El área que se pinta suave, si se sabe la zona. */
  areas: Rect[];
}

/** Dónde marcar: la pieza en su lugar habitual o, si su lugar cambia según el modelo, en la zona indicada. */
export function dondeMarcar(componente: IdPieza | null | undefined, zona: Zona | null | undefined, disposicion: Disposicion = "transversal"): Marca | null {
  const z = zona ? ZONA_EN_VISTA[zona] : null;
  const fija = componente ? (PIEZAS[componente] as Pieza).zonaFija : undefined;
  if (componente && !fija) {
    const p: Pieza = PIEZAS[componente];
    if (p.variable && z) return { vista: z.vista, punto: centro(z.areas[0]), areas: z.areas };
    return { vista: p.vista, punto: disposicion === "longitudinal" && p.l ? p.l : p.t, areas: z && z.vista === p.vista ? z.areas : [] };
  }
  if (z) return { vista: z.vista, punto: centro(z.areas[0]), areas: z.areas };
  if (fija) {
    const a = ZONA_EN_VISTA[fija].areas;
    return { vista: "auto", punto: centro(a[0]), areas: a };
  }
  return null;
}

/** Palabras con que se nombra cada pieza en un paso escrito a mano. La más específica va primero. */
const PALABRAS_PIEZA: [IdPieza, RegExp][] = [
  ["sonda_despues", /\b(?:sonda|sensor (?:de )?(?:o2|oxigeno)|lambda)\b.*\b(?:despues|post|s2|trasera)\b|\bb\d ?s2\b/],
  ["sonda_antes", /\b(?:sonda|sensor (?:de )?(?:o2|oxigeno)|lambda)\b|\bb\d ?s1\b/],
  ["freno_estacionamiento", /freno (?:de )?(?:mano|estacionamiento) electrico|\bepb\b/],
  ["sensor_tpms", /\btpms\b|sensor(?:es)? de presion de (?:los )?neumaticos/],
  ["sensor_angulo_direccion", /angulo de (?:la )?direccion|\bsas\b|sensor de giro del volante/],
  ["unidad_abs", /(?:unidad|modulo|bomba) (?:hidraulica )?(?:del )?abs\b|\bpurga(?:r)? (?:del )?abs\b/],
  ["sensor_abs", /sensor (?:de )?(?:velocidad de )?rueda|sensor (?:del )?abs\b/],
  ["filtro_dpf", /\bdpf\b|filtro de particulas/],
  ["modulo_airbag", /\bairbag\b|\bsrs\b/],
  ["conector_obd", /conector (?:obd|de diagnostico)|\bobd ?2?\b/],
  ["caja_fusibles_cabina", /fusibles? (?:de (?:la )?)?(?:cabina|interior|bajo el tablero)/],
  ["caja_fusibles_motor", /fusibles?|reles?\b|relay/],
  ["tablero_instrumentos", /tablero de instrumentos|cluster|cuadro de instrumentos|odometro|\btrip\b/],
  ["modulo_carroceria", /\bbcm\b|\bgem\b|modulo de carroceria/],
  ["pcm", /\b(?:pcm|ecm|ecu)\b|computador del motor/],
  ["pedal_acelerador", /pedal (?:del )?acelerador/],
  ["cuerpo_aceleracion", /cuerpo de aceleracion|mariposa|\betc\b|\bets\b/],
  ["bateria", /bateria|borne/],
  ["alternador", /alternador/],
  ["motor_arranque", /motor de arranque|burro de arranque/],
  ["radiador", /radiador/],
  ["ventilador", /electroventilador|ventilador/],
  ["deposito_refrigerante", /deposito (?:de )?(?:refrigerante|agua)|deposito de expansion/],
  ["termostato", /termostato/],
  ["sensor_temperatura", /sensor (?:de )?temperatura (?:del )?(?:refrigerante|motor|agua)|\bect\b/],
  ["filtro_aire", /filtro (?:de )?aire/],
  ["maf", /\bmaf\b|flujo de aire|caudalimetro/],
  ["map", /\bmap\b|presion (?:absoluta )?del multiple/],
  ["valvula_egr", /\begr\b/],
  ["bobinas", /bobinas?|bujias?/],
  ["inyectores", /inyector(?:es)?/],
  ["multiple_admision", /multiple de admision/],
  ["multiple_escape", /multiple de escape/],
  ["sensor_ckp", /\bckp\b|sensor (?:de )?(?:posicion del )?cig[uü]enal/],
  ["sensor_cmp", /\bcmp\b|sensor (?:de )?(?:posicion del )?arbol de levas/],
  ["caja_cambios", /caja (?:de )?cambios|transmision/],
  ["bomba_freno", /bomba de freno|liquido de frenos|deposito (?:del )?liquido/],
  ["carter", /carter|tapon de (?:vaciado|aceite)/],
  ["catalizador", /catalizador/],
  ["silenciador", /silenciador|tubo de escape/],
  ["bomba_combustible", /bomba de (?:combustible|bencina)/],
  ["estanque", /estanque|tanque de combustible/],
  ["canister", /canister|\bevap\b/],
  ["antena_inmovilizador", /inmovilizador/],
];

/** La pieza que nombra un texto, para mostrar dónde está. null si no nombra ninguna conocida. */
export function piezaEnTexto(texto: string): IdPieza | null {
  const t = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return PALABRAS_PIEZA.find(([, r]) => r.test(t))?.[0] ?? null;
}
