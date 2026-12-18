/*
 * Lo demás que entrega el OBD2 estándar, además de códigos y datos en vivo:
 * - los monitores de emisiones (si el auto está listo para la revisión técnica);
 * - el modo 06: las pruebas que el computador hace solo (catalizador, sondas, EVAP, fallas de encendido por cilindro…);
 * - la identificación del computador (calibración, CVN y nombre).
 * Todo es de solo lectura y sale de SAE J1979.
 */

/** Un mensaje ya armado: de qué computador viene y sus bytes. */
export interface TramaObd { ecu: string; datos: number[] }

export type EstadoMonitor = "listo" | "no_listo";
export interface Monitor { nombre: string; estado: EstadoMonitor }
export interface Monitores {
  /** Luz de falla encendida. */
  mil: boolean;
  /** Cuántos códigos dice tener guardados el motor. */
  codigos: number;
  diesel: boolean;
  lista: Monitor[];
}

const CONTINUOS = ["Fallas de encendido", "Sistema de combustible", "Componentes"];
const BENCINA = ["Catalizador", "Catalizador calefaccionado", "Sistema EVAP (vapores de combustible)", "Aire secundario", "", "Sondas de oxígeno", "Calefactor de las sondas", "EGR / distribución variable"];
const DIESEL = ["Catalizador NMHC", "NOx / SCR (AdBlue)", "", "Presión del turbo", "", "Sensores de gases de escape", "Filtro de partículas (DPF)", "EGR / distribución variable"];

/** Lee el PID 0101: luz de falla, cuántos códigos y el estado de cada monitor que el auto tiene. */
export function leerMonitores(t: TramaObd | null): Monitores | null {
  if (!t || t.datos.length < 6) return null;
  const [, , a, b, c, d] = t.datos;
  const diesel = (b & 0x08) !== 0;
  const lista: Monitor[] = [];
  CONTINUOS.forEach((nombre, i) => {
    if (b & (1 << i)) lista.push({ nombre, estado: b & (1 << (i + 4)) ? "no_listo" : "listo" });
  });
  (diesel ? DIESEL : BENCINA).forEach((nombre, i) => {
    if (nombre && c & (1 << i)) lista.push({ nombre, estado: d & (1 << i) ? "no_listo" : "listo" });
  });
  return { mil: (a & 0x80) !== 0, codigos: a & 0x7f, diesel, lista };
}

export interface Prueba06 {
  mid: number;
  tid: number;
  nombre: string;
  valor: number;
  min: number;
  max: number;
  unidad: string;
  pasa: boolean;
}

/** Qué vigila cada prueba (MID). */
function nombreMid(mid: number): string {
  const sonda = (n: number) => `B${n < 4 ? 1 : 2}S${(n % 4) + 1}`;
  if (mid >= 0x01 && mid <= 0x08) return `Sonda de oxígeno ${sonda(mid - 1)}`;
  if (mid >= 0x21 && mid <= 0x24) return `Catalizador banco ${mid - 0x20}`;
  if (mid >= 0x31 && mid <= 0x34) return `EGR / distribución variable ${mid - 0x30}`;
  if (mid === 0x35) return "Distribución variable banco 1";
  if (mid === 0x36) return "Distribución variable banco 2";
  if (mid === 0x39) return "EVAP: fuga grande (0,150\")";
  if (mid === 0x3a) return "EVAP: fuga (0,090\")";
  if (mid === 0x3b) return "EVAP: fuga chica (0,040\")";
  if (mid === 0x3c) return "EVAP: fuga muy chica (0,020\")";
  if (mid === 0x3d) return "EVAP: flujo de la purga";
  if (mid >= 0x41 && mid <= 0x48) return `Calefactor de la sonda ${sonda(mid - 0x41)}`;
  if (mid >= 0x61 && mid <= 0x64) return `Catalizador calefaccionado ${mid - 0x60}`;
  if (mid >= 0x71 && mid <= 0x74) return `Aire secundario ${mid - 0x70}`;
  if (mid >= 0x81 && mid <= 0x84) return `Sistema de combustible banco ${mid - 0x80}`;
  if (mid >= 0x85 && mid <= 0x88) return `Presión del turbo ${mid - 0x84}`;
  if (mid === 0x90 || mid === 0x91) return `Sensor de NOx ${mid - 0x8f}`;
  if (mid === 0x98 || mid === 0x99) return `Catalizador de NOx ${mid - 0x97}`;
  if (mid === 0xa1) return "Fallas de encendido: todos los cilindros";
  if (mid >= 0xa2 && mid <= 0xad) return `Fallas de encendido: cilindro ${mid - 0xa1}`;
  if (mid === 0xb0 || mid === 0xb1) return `Filtro de partículas (DPF) ${mid - 0xaf}`;
  return `Prueba ${mid.toString(16).toUpperCase().padStart(2, "0")}`;
}

function nombreTid(mid: number, tid: number): string {
  if (mid >= 0xa1 && mid <= 0xad) {
    if (tid === 0x0b) return "promedio de los últimos 10 ciclos";
    if (tid === 0x0c) return "en el último ciclo de manejo";
  }
  if (mid >= 0x01 && mid <= 0x10) {
    const o2: Record<number, string> = {
      0x01: "voltaje umbral de rico a pobre", 0x02: "voltaje umbral de pobre a rico", 0x03: "voltaje bajo para el cambio", 0x04: "voltaje alto para el cambio",
      0x05: "tiempo de rico a pobre", 0x06: "tiempo de pobre a rico", 0x07: "voltaje mínimo", 0x08: "voltaje máximo", 0x09: "tiempo entre cambios", 0x0a: "período",
    };
    if (o2[tid]) return o2[tid];
  }
  return tid >= 0x80 ? `prueba del fabricante ${tid.toString(16).toUpperCase()}` : `prueba ${tid.toString(16).toUpperCase().padStart(2, "0")}`;
}

/** Escala y unidad de cada tipo de resultado (Unit and Scaling ID). Si no está, se muestra el número tal cual. */
const ESCALA: Record<number, [number, number, string]> = {
  0x01: [1, 0, ""], 0x02: [0.1, 0, ""], 0x03: [0.01, 0, ""], 0x04: [0.001, 0, ""], 0x05: [0.0000305, 0, ""], 0x06: [0.000305, 0, ""],
  0x07: [0.25, 0, "rpm"], 0x08: [0.01, 0, "km/h"], 0x09: [1, 0, "km/h"], 0x0a: [0.000122, 0, "V"], 0x0b: [0.001, 0, "V"], 0x0c: [0.01, 0, "V"],
  0x0d: [0.00390625, 0, "mA"], 0x0e: [0.001, 0, "A"], 0x0f: [0.01, 0, "A"], 0x10: [1, 0, "ms"], 0x11: [0.1, 0, "s"], 0x12: [1, 0, "s"],
  0x13: [0.001, 0, "Ω"], 0x14: [1, 0, "Ω"], 0x15: [1, 0, "kΩ"], 0x16: [0.1, -40, "°C"], 0x17: [0.01, 0, "kPa"], 0x18: [0.0117, 0, "kPa"],
  0x19: [0.079, 0, "kPa"], 0x1a: [1, 0, "kPa"], 0x1b: [10, 0, "kPa"], 0x1c: [0.01, 0, "°"], 0x1d: [0.5, 0, "°"], 0x1e: [0.0000305, 0, "λ"],
  0x1f: [0.05, 0, "A/F"], 0x20: [0.0039062, 0, ""], 0x21: [1, 0, "mHz"], 0x22: [1, 0, "Hz"], 0x23: [1, 0, "kHz"], 0x24: [1, 0, "veces"],
  0x25: [1, 0, "km"], 0x26: [0.1, 0, "mV/ms"], 0x27: [0.01, 0, "g/s"], 0x28: [1, 0, "g/s"], 0x29: [0.25, 0, "Pa/s"], 0x2a: [0.001, 0, "kg/h"],
  0x2b: [1, 0, "cambios"], 0x2c: [0.01, 0, "g/cil"], 0x2d: [0.01, 0, "mg/carrera"], 0x2f: [0.01, 0, "%"], 0x30: [0.001526, 0, "%"],
  0x31: [0.001, 0, "L"], 0x33: [0.00024414, 0, ""], 0x34: [1, 0, "min"], 0x35: [10, 0, "ms"], 0x36: [0.01, 0, "g"], 0x37: [0.1, 0, "g"],
  0x38: [1, 0, "g"], 0x3a: [0.001, 0, "g"], 0x3b: [0.0001, 0, "g"], 0x3c: [0.1, 0, "µs"], 0x3d: [0.01, 0, "mA"], 0x3f: [0.01, 0, "L"],
  0x81: [1, 0, ""], 0x82: [0.1, 0, ""], 0x83: [0.01, 0, ""], 0x84: [0.001, 0, ""], 0x85: [0.0000305, 0, ""], 0x86: [0.000305, 0, ""],
  0x8a: [0.000122, 0, "V"], 0x8b: [0.001, 0, "V"], 0x8c: [0.01, 0, "V"], 0x8d: [0.00390625, 0, "mA"], 0x8e: [0.001, 0, "A"], 0x90: [1, 0, "ms"],
  0x96: [0.1, 0, "°C"], 0x9c: [0.01, 0, "°"], 0x9d: [0.5, 0, "°"], 0xa8: [1, 0, "g/s"], 0xa9: [0.25, 0, "Pa/s"], 0xad: [0.01, 0, "mg/carrera"],
  0xaf: [0.01, 0, "%"], 0xb0: [0.003052, 0, "%"], 0xb1: [2, 0, "mV/s"], 0xfc: [0.01, 0, "kPa"], 0xfd: [0.001, 0, "kPa"], 0xfe: [0.25, 0, "Pa"],
};

const redondear = (n: number) => Number(n.toPrecision(5));

/** Las respuestas del modo 06 (en redes CAN): cada prueba con su valor, sus límites y si pasa. */
export function leerModo06(trs: TramaObd[]): Prueba06[] {
  const pruebas: Prueba06[] = [];
  const vistas = new Set<string>();
  for (const t of trs) {
    if (t.datos[0] !== 0x46) continue;
    const d = t.datos.slice(1);
    for (let i = 0; i + 9 <= d.length; i += 9) {
      const [mid, tid, uas, vh, vl, nh, nl, xh, xl] = d.slice(i, i + 9);
      if (mid % 0x20 === 0) break;
      const clave = `${t.ecu}-${mid}-${tid}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      const signo = uas >= 0x80;
      const crudo = (h: number, l: number) => {
        const n = h * 256 + l;
        return signo && n >= 0x8000 ? n - 0x10000 : n;
      };
      const [v, mn, mx] = [crudo(vh, vl), crudo(nh, nl), crudo(xh, xl)];
      const [factor, desfase, unidad] = ESCALA[uas] ?? [1, 0, ""];
      const escalar = (n: number) => redondear(n * factor + desfase);
      pruebas.push({ mid, tid, nombre: `${nombreMid(mid)}: ${nombreTid(mid, tid)}`, valor: escalar(v), min: escalar(mn), max: escalar(mx), unidad, pasa: v >= mn && v <= mx });
    }
  }
  return pruebas.slice(0, 400);
}

export interface Identificacion {
  /** Número de calibración del software de cada computador. */
  calibracion: string[];
  /** Número de verificación de la calibración. */
  cvn: string[];
  /** El nombre que da el computador («ECM-EngineControl»). */
  computador: string[];
}

const ascii = (b: number[]) => String.fromCharCode(...b.filter((c) => c >= 0x20 && c < 0x7f)).trim();

/** Los bytes de un pedido del modo 09 juntados por computador (en CAN viene un byte con la cantidad; en la línea K, uno de orden). */
function bytes09(trs: TramaObd[], pid: number): number[][] {
  const por = new Map<string, number[]>();
  for (const t of trs) {
    if (t.datos[0] !== 0x49 || t.datos[1] !== pid) continue;
    por.set(t.ecu, [...(por.get(t.ecu) ?? []), ...t.datos.slice(3)]);
  }
  return [...por.values()];
}

export function leerIdentificacion(t0904: TramaObd[], t0906: TramaObd[], t090a: TramaObd[]): Identificacion {
  const calibracion = bytes09(t0904, 0x04).flatMap((b) => {
    const partes: string[] = [];
    for (let i = 0; i < b.length; i += 16) partes.push(ascii(b.slice(i, i + 16)));
    return partes.filter(Boolean);
  });
  const cvn = bytes09(t0906, 0x06).flatMap((b) => {
    const partes: string[] = [];
    for (let i = 0; i + 4 <= b.length; i += 4) partes.push(b.slice(i, i + 4).map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join(""));
    return partes;
  });
  const computador = bytes09(t090a, 0x0a).map((b) => ascii(b.map((x) => (x === 0 ? 0x20 : x))).replace(/\s+/g, " ").replace(/\s*-\s*/, " · ")).filter(Boolean);
  return { calibracion: [...new Set(calibracion)].slice(0, 6), cvn: [...new Set(cvn)].slice(0, 6), computador: [...new Set(computador)].slice(0, 6) };
}
