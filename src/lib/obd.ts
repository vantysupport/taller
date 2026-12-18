/*
 * Traduce lo que la app de Android leyó del auto con el ELM327 (respuestas OBD2 y UDS en texto)
 * a códigos, datos en vivo y la lista de módulos de la red.
 * Solo interpreta respuestas: los comandos son una lista fija de lectura dentro de la app.
 */
import { normalizar } from "@/lib/texto";
import { anioDeVin, marcaDeVin } from "@/lib/vin";
import { leerIdentificacion, leerModo06, leerMonitores, type Identificacion, type Monitores, type Prueba06 } from "@/lib/obd06";
import { leerFotos, leerRendimiento, proporcion, type FotoModulo, type Rendimiento } from "./obdMas";
import { MAX_PARAMETROS } from "@/lib/escaner";
import type { CodigoLeido, EstadoCodigo, LecturaEscaner, ParametroLeido } from "@/lib/escaner";

export interface ModuloLeido {
  /** Dirección en la red, por ejemplo «7E0». */
  direccion: string;
  nombre: string;
  /** El nombre salió de una tabla por marca, no del propio módulo. */
  probable: boolean;
  /** Número de pieza o versión, si el módulo lo dice. */
  pieza: string;
  fallas: number;
  /** El módulo no dejó leer sus fallas (contestó, pero no a esa pregunta). */
  sinLectura: boolean;
  /** Versión de software y número de serie, si el módulo los dice. */
  software?: string;
  serie?: string;
  /** El cuadro congelado que guardó este módulo con cada falla (UDS 19 04). */
  fotos?: FotoModulo[];
}

export interface RedLeida {
  protocolo: string;
  nombreRed: string;
  bateria: string;
  adaptador: string;
  /** Se buscaron todos los módulos (solo en redes CAN de 11 bits). */
  buscoModulos: boolean;
  /** La red es CAN de 29 bits (camiones y algunas marcas). */
  redExtendida?: boolean;
  /** La búsqueda de módulos empezó pero el ELM327 se desconectó a mitad. */
  busquedaCortada?: boolean;
  /** Con qué app se leyó y si el ELM327 se cortó (queda guardado para revisar el escaneo después). */
  app?: string;
  corte?: string;
  modulos: ModuloLeido[];
  /** Si se pidió borrar los códigos del motor: si el auto lo aceptó y qué códigos había antes. */
  borrado?: { aceptado: boolean; antes: string[]; volvieron: string[] };
  /** Cuántos datos en vivo dice tener el computador del motor (según sus mapas 0100, 0120…). */
  ofrece?: number;
  /** Los monitores de emisiones (listos o no para la revisión técnica). */
  monitores?: Monitores;
  /** Modo 06: las pruebas que hizo el computador, con sus límites. */
  pruebas?: Prueba06[];
  identificacion?: Identificacion;
  /** Modo 09: cuántas veces terminó cada monitor frente a cuántas pudo. */
  rendimiento?: Rendimiento;
}

/** Un dato grabado en vivo: los segundos y el valor en cada momento. */
export interface SerieVivo { pid: number; nombre: string; unidad: string; t: number[]; v: (number | null)[] }

export interface LecturaObd {
  lectura: LecturaEscaner;
  red: RedLeida;
  /** El auto no contestó (contacto apagado, adaptador mal enchufado…). */
  sinRespuesta: boolean;
  /** La grabación de datos en vivo, si se hizo. */
  vivo?: SerieVivo[];
  /** La versión de la app de Android que leyó; vacía en las versiones antiguas (antes de la 1.3). */
  app: string;
  /** Si el ELM327 se desconectó a mitad: en qué parte («datos», «congelado», «modulos» o «pruebas»). Lo anterior sí se leyó. */
  corte: "" | "datos" | "congelado" | "modulos" | "pruebas";
  /** La app de Android sigue mostrando los datos en vivo después de enviar. */
  vivoSigue?: boolean;
}

interface Par { c: string; r: string }
interface ModuloCrudo { fotos?: unknown; software?: unknown; serie?: unknown; id: string; presente?: string; nombre?: string; pieza?: string; dtc?: string; dtc_kwp?: string }
interface CrudoVivo { pids?: unknown; t?: unknown; m?: unknown }
interface Crudo { vivo_sigue?: boolean; corte?: string; app?: string; vivo?: CrudoVivo; v?: number; elm?: string; bateria?: string; protocolo?: string; obd?: Par[]; sin_respuesta?: boolean; modulos?: ModuloCrudo[]; borrado?: boolean; despues?: Par[] }

export const PROTOCOLOS: Record<string, string> = {
  "1": "SAE J1850 PWM",
  "2": "SAE J1850 VPW",
  "3": "ISO 9141-2 (línea K)",
  "4": "ISO 14230 KWP2000 (línea K)",
  "5": "ISO 14230 KWP2000 rápido (línea K)",
  "6": "CAN 11 bits, 500 kbps",
  "7": "CAN 29 bits, 500 kbps",
  "8": "CAN 11 bits, 250 kbps",
  "9": "CAN 29 bits, 250 kbps",
};

/** «A6» (automático, protocolo 6) → «6». */
export function numeroProtocolo(t: string): string {
  const s = t.trim().toUpperCase().replace(/[^0-9A-C]/g, "");
  return s.length === 2 && s[0] === "A" ? s[1] : s.slice(-1);
}
export const esCan = (p: string) => ["6", "7", "8", "9"].includes(p);

export interface Trama { ecu: string; datos: number[] }

/** Separa la respuesta del ELM327 (con encabezados, ATH1) en mensajes por módulo, juntando los de varias tramas (ISO-TP). */
export function tramas(respuesta: string, protocolo: string): Trama[] {
  const salida: Trama[] = [];
  const largos = new Map<string, { datos: number[]; largo: number }>();
  const can = esCan(protocolo);
  const ext = protocolo === "7" || protocolo === "9";
  for (const linea of respuesta.toUpperCase().split(/[\r\n]+/)) {
    const t = linea.trim().split(/\s+/).filter(Boolean);
    if (t.length < 2 || !t.every((x) => /^[0-9A-F]{2,3}$/.test(x))) continue;
    if (can) {
      let ecu: string;
      let resto: string[];
      if (t[0].length === 3) [ecu, resto] = [t[0], t.slice(1)];
      else if (ext && t.length > 4) [ecu, resto] = [t.slice(0, 4).join(""), t.slice(4)];
      else continue;
      const b = resto.map((x) => parseInt(x, 16));
      if (!b.length) continue;
      const tipo = b[0] >> 4;
      if (tipo === 0) salida.push({ ecu, datos: b.slice(1, 1 + (b[0] & 0xf)) });
      else if (tipo === 1 && b.length > 1) largos.set(ecu, { datos: b.slice(2), largo: ((b[0] & 0xf) << 8) | b[1] });
      else if (tipo === 2) {
        const p = largos.get(ecu);
        if (!p) continue;
        p.datos.push(...b.slice(1));
        if (p.datos.length >= p.largo) {
          salida.push({ ecu, datos: p.datos.slice(0, p.largo) });
          largos.delete(ecu);
        }
      }
    } else {
      if (t.length < 5) continue;
      const b = t.map((x) => parseInt(x, 16));
      salida.push({ ecu: t[2], datos: b.slice(3, -1) });
    }
  }
  // Si el mensaje largo quedó cortado, igual se usa lo que llegó.
  for (const [ecu, p] of largos) salida.push({ ecu, datos: p.datos });
  return salida;
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

/** Dos bytes de un código de falla → «P0137». */
export function codigoDe(a: number, b: number): string {
  return `${"PCBU"[a >> 6]}${(a >> 4) & 3}${(a & 0xf).toString(16).toUpperCase()}${hex2(b)}`;
}

/** Códigos del modo 03, 07 o 0A. */
export function codigosObd(respuesta: string, protocolo: string, servicio: number): { codigo: string; ecu: string }[] {
  const salida: { codigo: string; ecu: string }[] = [];
  for (const t of tramas(respuesta, protocolo)) {
    if (t.datos[0] !== servicio + 0x40) continue;
    const d = t.datos.slice(esCan(protocolo) ? 2 : 1);
    for (let i = 0; i + 1 < d.length; i += 2) if (d[i] || d[i + 1]) salida.push({ codigo: codigoDe(d[i], d[i + 1]), ecu: t.ecu });
  }
  return salida;
}

/** Códigos de un módulo leídos con UDS (19 02) o KWP2000 (18). */
export function codigosModulo(dtc: string, kwp: string, protocolo: string): { codigo: string; estado: EstadoCodigo }[] {
  const salida: { codigo: string; estado: EstadoCodigo }[] = [];
  for (const t of tramas(dtc, protocolo)) {
    if (t.datos[0] !== 0x59 || t.datos[1] !== 0x02) continue;
    for (let i = 3; i + 3 < t.datos.length; i += 4) {
      const [a, b, sub, st] = t.datos.slice(i, i + 4);
      if (!(st & 0x2d) || (!a && !b)) continue;
      const estado: EstadoCodigo = st & 0x01 ? "actual" : st & 0x04 ? "pendiente" : "historial";
      salida.push({ codigo: codigoDe(a, b) + (sub ? `-${hex2(sub)}` : ""), estado });
    }
  }
  for (const t of tramas(kwp, protocolo)) {
    if (t.datos[0] !== 0x58) continue;
    for (let i = 2; i + 2 < t.datos.length; i += 3) {
      const [a, b, st] = t.datos.slice(i, i + 3);
      if (!a && !b) continue;
      salida.push({ codigo: codigoDe(a, b), estado: (st & 0x60) === 0x60 ? "actual" : "historial" });
    }
  }
  return salida;
}

/** Texto ASCII de una respuesta «62 F1 97 …» (leer dato por identificador). */
export function textoUds(respuesta: string, protocolo: string, did: number): string {
  for (const t of tramas(respuesta, protocolo)) {
    if (t.datos[0] === 0x62 && t.datos[1] === did >> 8 && t.datos[2] === (did & 0xff)) {
      return String.fromCharCode(...t.datos.slice(3).filter((c) => c >= 0x20 && c < 0x7f)).trim();
    }
  }
  return "";
}

/** Las fórmulas del estándar OBD2 (SAE J1979): A, B, C y D son los bytes que siguen al PID. */
type Formula = (a: number, b: number, c: number, d: number) => number | string;
type Pid = { nombre: string; unidad: string; f: Formula; decimales?: number };
const pct = (a: number) => (a * 100) / 255;
const ab = (a: number, b: number) => a * 256 + b;
const lambda = (a: number, b: number) => (ab(a, b) * 2) / 65536;
const SISTEMA: Record<number, string> = { 1: "Lazo abierto (motor frío)", 2: "Lazo cerrado (usa la sonda)", 4: "Lazo abierto por carga o corte", 8: "Lazo abierto por falla", 16: "Lazo cerrado con falla en una sonda" };
const COMBUSTIBLE: Record<number, string> = { 1: "Gasolina", 2: "Metanol", 3: "Etanol", 4: "Diésel", 5: "GLP", 6: "GNC", 7: "Propano", 8: "Eléctrico", 9: "Gasolina y GLP/GNC", 17: "Híbrido gasolina", 19: "Híbrido diésel", 20: "Híbrido eléctrico", 21: "Híbrido mixto" };
const NORMA: Record<number, string> = { 1: "OBD-II (California)", 2: "OBD (EPA)", 3: "OBD y OBD-II", 4: "OBD-I", 5: "Sin OBD", 6: "EOBD (Europa)", 7: "EOBD y OBD-II", 8: "EOBD y OBD", 9: "EOBD, OBD y OBD-II", 10: "JOBD (Japón)", 13: "JOBD y EOBD", 17: "EMD", 33: "Euro IV B1", 34: "Euro V B2", 35: "Euro EEV" };
const SENSORES_O2 = ["B1S1", "B1S2", "B1S3", "B1S4", "B2S1", "B2S2", "B2S3", "B2S4"];

const PIDS: Record<number, Pid> = {
  0x03: { nombre: "Estado del sistema de combustible", unidad: "", f: (a) => SISTEMA[a] ?? (a ? `Código ${a}` : "Sin dato") },
  0x04: { nombre: "Carga calculada del motor", unidad: "%", f: pct },
  0x05: { nombre: "Temperatura del refrigerante", unidad: "°C", f: (a) => a - 40 },
  0x06: { nombre: "Ajuste de combustible a corto plazo banco 1", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x07: { nombre: "Ajuste de combustible a largo plazo banco 1", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x08: { nombre: "Ajuste de combustible a corto plazo banco 2", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x09: { nombre: "Ajuste de combustible a largo plazo banco 2", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x0a: { nombre: "Presión de combustible", unidad: "kPa", f: (a) => a * 3 },
  0x0b: { nombre: "Presión absoluta del múltiple (MAP)", unidad: "kPa", f: (a) => a },
  0x0c: { nombre: "RPM del motor", unidad: "rpm", f: (a, b) => ab(a, b) / 4 },
  0x0d: { nombre: "Velocidad del vehículo", unidad: "km/h", f: (a) => a },
  0x0e: { nombre: "Avance del encendido", unidad: "°", f: (a) => a / 2 - 64, decimales: 1 },
  0x0f: { nombre: "Temperatura del aire de admisión", unidad: "°C", f: (a) => a - 40 },
  0x10: { nombre: "Flujo de aire (MAF)", unidad: "g/s", f: (a, b) => ab(a, b) / 100, decimales: 2 },
  0x11: { nombre: "Posición de la mariposa", unidad: "%", f: pct },
  ...Object.fromEntries(SENSORES_O2.map((s, i) => [0x14 + i, { nombre: `Voltaje sensor O2 ${s}`, unidad: "V", f: (a: number) => a / 200, decimales: 3 }])),
  0x1c: { nombre: "Norma OBD del vehículo", unidad: "", f: (a) => NORMA[a] ?? `Tipo ${a}` },
  0x1f: { nombre: "Tiempo desde el arranque", unidad: "s", f: ab },
  0x21: { nombre: "Distancia con la luz de falla encendida", unidad: "km", f: ab },
  0x22: { nombre: "Presión del riel de combustible (relativa al vacío)", unidad: "kPa", f: (a, b) => ab(a, b) * 0.079, decimales: 1 },
  0x23: { nombre: "Presión del riel de combustible", unidad: "kPa", f: (a, b) => ab(a, b) * 10 },
  ...Object.fromEntries(SENSORES_O2.map((s, i) => [0x24 + i, { nombre: `Sonda de banda ancha ${s}: lambda`, unidad: "λ", f: lambda, decimales: 3 }])),
  0x2c: { nombre: "EGR ordenada", unidad: "%", f: pct },
  0x2d: { nombre: "Error de la EGR", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x2e: { nombre: "Purga del canister ordenada", unidad: "%", f: pct },
  0x2f: { nombre: "Nivel de combustible", unidad: "%", f: pct },
  0x30: { nombre: "Calentamientos desde que se borraron los códigos", unidad: "", f: (a) => a },
  0x31: { nombre: "Distancia desde que se borraron los códigos", unidad: "km", f: ab },
  0x32: { nombre: "Presión de vapor del sistema EVAP", unidad: "Pa", f: (a, b) => ((ab(a, b) << 16) >> 16) / 4, decimales: 1 },
  0x33: { nombre: "Presión barométrica", unidad: "kPa", f: (a) => a },
  ...Object.fromEntries(SENSORES_O2.map((s, i) => [0x34 + i, { nombre: `Sonda de banda ancha ${s}: corriente`, unidad: "mA", f: (_a: number, _b: number, c: number, d: number) => ab(c, d) / 256 - 128, decimales: 2 }])),
  0x3c: { nombre: "Temperatura del catalizador B1S1", unidad: "°C", f: (a, b) => ab(a, b) / 10 - 40 },
  0x3d: { nombre: "Temperatura del catalizador B2S1", unidad: "°C", f: (a, b) => ab(a, b) / 10 - 40 },
  0x3e: { nombre: "Temperatura del catalizador B1S2", unidad: "°C", f: (a, b) => ab(a, b) / 10 - 40 },
  0x3f: { nombre: "Temperatura del catalizador B2S2", unidad: "°C", f: (a, b) => ab(a, b) / 10 - 40 },
  0x42: { nombre: "Voltaje del módulo de control", unidad: "V", f: (a, b) => ab(a, b) / 1000, decimales: 2 },
  0x43: { nombre: "Carga absoluta del motor", unidad: "%", f: (a, b) => pct(ab(a, b)) },
  0x44: { nombre: "Lambda ordenada (mezcla pedida)", unidad: "λ", f: lambda, decimales: 3 },
  0x45: { nombre: "Posición relativa de la mariposa", unidad: "%", f: pct },
  0x46: { nombre: "Temperatura ambiente", unidad: "°C", f: (a) => a - 40 },
  0x47: { nombre: "Posición absoluta de la mariposa B", unidad: "%", f: pct },
  0x48: { nombre: "Posición absoluta de la mariposa C", unidad: "%", f: pct },
  0x49: { nombre: "Pedal del acelerador D", unidad: "%", f: pct },
  0x4a: { nombre: "Pedal del acelerador E", unidad: "%", f: pct },
  0x4b: { nombre: "Pedal del acelerador F", unidad: "%", f: pct },
  0x4c: { nombre: "Mariposa ordenada (actuador)", unidad: "%", f: pct },
  0x4d: { nombre: "Tiempo con la luz de falla encendida", unidad: "min", f: ab },
  0x4e: { nombre: "Tiempo desde que se borraron los códigos", unidad: "min", f: ab },
  0x51: { nombre: "Tipo de combustible", unidad: "", f: (a) => COMBUSTIBLE[a] ?? `Tipo ${a}` },
  0x52: { nombre: "Porcentaje de etanol", unidad: "%", f: pct },
  0x53: { nombre: "Presión absoluta de vapor EVAP", unidad: "kPa", f: (a, b) => ab(a, b) / 200, decimales: 2 },
  0x59: { nombre: "Presión absoluta del riel de combustible", unidad: "kPa", f: (a, b) => ab(a, b) * 10 },
  0x5a: { nombre: "Posición relativa del pedal", unidad: "%", f: pct },
  0x5b: { nombre: "Carga restante de la batería híbrida", unidad: "%", f: pct },
  0x5c: { nombre: "Temperatura del aceite", unidad: "°C", f: (a) => a - 40 },
  0x5d: { nombre: "Avance de la inyección", unidad: "°", f: (a, b) => ab(a, b) / 128 - 210, decimales: 1 },
  0x5e: { nombre: "Consumo de combustible", unidad: "L/h", f: (a, b) => ab(a, b) / 20, decimales: 2 },
  0x61: { nombre: "Torque pedido por el conductor", unidad: "%", f: (a) => a - 125 },
  0x62: { nombre: "Torque real del motor", unidad: "%", f: (a) => a - 125 },
  0x63: { nombre: "Torque de referencia del motor", unidad: "Nm", f: ab },
  0xa6: { nombre: "Odómetro (según el auto)", unidad: "km", f: (a, b, c, d) => (a * 2 ** 24 + b * 2 ** 16 + c * 2 ** 8 + d) / 10, decimales: 1 },
};

/*
 * Datos de varios valores (sobre todo diésel: DPF, turbo, escape, AdBlue). El primer byte dice qué sensores tiene
 * el auto; solo se muestran esos. Las fórmulas son las del estándar SAE J1979.
 */
type Salida = { nombre: string; unidad: string; valor: number | string; decimales?: number };
const s16 = (a: number, b: number) => ((ab(a, b) << 16) >> 16);
const conBit = (a: number, bit: number) => (a & (1 << bit)) !== 0;
const temp10 = (x: number, y: number) => ab(x, y) / 10 - 40;
const MULTI: Record<number, { nombre: string; f: (d: number[]) => Salida[] }> = {
  0x64: { nombre: "Torque del motor por punto", f: (d) => [0, 1, 2, 3, 4].filter((i) => d[i] !== undefined).map((i) => ({ nombre: i ? `Torque del motor, punto ${i}` : "Torque del motor en ralentí", unidad: "%", valor: d[i] - 125 })) },
  0x66: { nombre: "Sensor de flujo de aire", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Flujo de aire (MAF) A", unidad: "g/s", valor: ab(d[1], d[2]) / 32, decimales: 2 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Flujo de aire (MAF) B", unidad: "g/s", valor: ab(d[3], d[4]) / 32, decimales: 2 }] : []) ] },
  0x67: { nombre: "Temperatura del refrigerante (2 sensores)", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Temperatura del refrigerante sensor 1", unidad: "°C", valor: d[1] - 40 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Temperatura del refrigerante sensor 2", unidad: "°C", valor: d[2] - 40 }] : []) ] },
  0x68: { nombre: "Temperatura del aire de admisión (varios sensores)", f: (d) => [1, 2, 3, 4, 5, 6].filter((i) => conBit(d[0], i - 1)).map((i) => ({ nombre: `Temperatura del aire de admisión banco ${i <= 3 ? 1 : 2} sensor ${((i - 1) % 3) + 1}`, unidad: "°C", valor: d[i] - 40 })) },
  0x69: { nombre: "EGR ordenada y real", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "EGR A ordenada", unidad: "%", valor: pct(d[1]), decimales: 1 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "EGR A real", unidad: "%", valor: pct(d[2]), decimales: 1 }] : []),
    ...(conBit(d[0], 2) ? [{ nombre: "Error de la EGR A", unidad: "%", valor: ((d[3] - 128) * 100) / 128, decimales: 1 }] : []) ] },
  0x6a: { nombre: "Mariposa de admisión diésel", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Mariposa de admisión diésel A ordenada", unidad: "%", valor: pct(d[1]), decimales: 1 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Mariposa de admisión diésel A real", unidad: "%", valor: pct(d[2]), decimales: 1 }] : []) ] },
  0x6d: { nombre: "Presión del riel (ordenada y real)", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Presión del riel ordenada", unidad: "kPa", valor: ab(d[1], d[2]) * 10 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Presión del riel real", unidad: "kPa", valor: ab(d[3], d[4]) * 10 }] : []),
    ...(conBit(d[0], 2) ? [{ nombre: "Temperatura del combustible en el riel", unidad: "°C", valor: d[5] - 40 }] : []) ] },
  0x70: { nombre: "Presión del turbo", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Presión del turbo ordenada", unidad: "kPa", valor: ab(d[1], d[2]) * 0.03125, decimales: 1 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Presión del turbo real", unidad: "kPa", valor: ab(d[3], d[4]) * 0.03125, decimales: 1 }] : []) ] },
  0x71: { nombre: "Turbo de geometría variable (VGT)", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Turbo VGT ordenado", unidad: "%", valor: pct(d[1]), decimales: 1 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Turbo VGT real", unidad: "%", valor: pct(d[2]), decimales: 1 }] : []) ] },
  0x72: { nombre: "Wastegate", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Wastegate ordenada", unidad: "%", valor: pct(d[1]), decimales: 1 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Wastegate real", unidad: "%", valor: pct(d[2]), decimales: 1 }] : []) ] },
  0x73: { nombre: "Presión de escape", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Presión de escape banco 1", unidad: "kPa", valor: ab(d[1], d[2]) * 0.01, decimales: 2 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Presión de escape banco 2", unidad: "kPa", valor: ab(d[3], d[4]) * 0.01, decimales: 2 }] : []) ] },
  0x74: { nombre: "RPM del turbo", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "RPM del turbo A", unidad: "rpm", valor: ab(d[1], d[2]) * 10 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "RPM del turbo B", unidad: "rpm", valor: ab(d[3], d[4]) * 10 }] : []) ] },
  0x77: { nombre: "Temperatura del intercooler", f: (d) => [1, 2, 3, 4].filter((i) => conBit(d[0], i - 1)).map((i) => ({ nombre: `Temperatura del intercooler banco ${i <= 2 ? 1 : 2} sensor ${((i - 1) % 2) + 1}`, unidad: "°C", valor: d[i] - 40 })) },
  0x78: { nombre: "Temperatura de escape banco 1", f: (d) => [1, 2, 3, 4].filter((i) => conBit(d[0], i - 1)).map((i) => ({ nombre: `Temperatura de escape banco 1 sensor ${i}`, unidad: "°C", valor: temp10(d[i * 2 - 1], d[i * 2]), decimales: 1 })) },
  0x79: { nombre: "Temperatura de escape banco 2", f: (d) => [1, 2, 3, 4].filter((i) => conBit(d[0], i - 1)).map((i) => ({ nombre: `Temperatura de escape banco 2 sensor ${i}`, unidad: "°C", valor: temp10(d[i * 2 - 1], d[i * 2]), decimales: 1 })) },
  0x7a: { nombre: "Filtro de partículas (DPF) banco 1", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "DPF: presión diferencial (banco 1)", unidad: "kPa", valor: s16(d[1], d[2]) / 100, decimales: 2 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "DPF: presión de entrada (banco 1)", unidad: "kPa", valor: ab(d[3], d[4]) / 100, decimales: 2 }] : []),
    ...(conBit(d[0], 2) ? [{ nombre: "DPF: presión de salida (banco 1)", unidad: "kPa", valor: ab(d[5], d[6]) / 100, decimales: 2 }] : []) ] },
  0x7b: { nombre: "Filtro de partículas (DPF) banco 2", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "DPF: presión diferencial (banco 2)", unidad: "kPa", valor: s16(d[1], d[2]) / 100, decimales: 2 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "DPF: presión de entrada (banco 2)", unidad: "kPa", valor: ab(d[3], d[4]) / 100, decimales: 2 }] : []),
    ...(conBit(d[0], 2) ? [{ nombre: "DPF: presión de salida (banco 2)", unidad: "kPa", valor: ab(d[5], d[6]) / 100, decimales: 2 }] : []) ] },
  0x7c: { nombre: "Temperatura del filtro de partículas (DPF)", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "DPF: temperatura de entrada (banco 1)", unidad: "°C", valor: temp10(d[1], d[2]), decimales: 1 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "DPF: temperatura de salida (banco 1)", unidad: "°C", valor: temp10(d[3], d[4]), decimales: 1 }] : []),
    ...(conBit(d[0], 2) ? [{ nombre: "DPF: temperatura de entrada (banco 2)", unidad: "°C", valor: temp10(d[5], d[6]), decimales: 1 }] : []),
    ...(conBit(d[0], 3) ? [{ nombre: "DPF: temperatura de salida (banco 2)", unidad: "°C", valor: temp10(d[7], d[8]), decimales: 1 }] : []) ] },
  0x7f: { nombre: "Tiempo de funcionamiento del motor", f: (d) => (conBit(d[0], 0) && d.length >= 5 ? [{ nombre: "Horas de funcionamiento del motor", unidad: "h", valor: (d[1] * 2 ** 24 + d[2] * 2 ** 16 + d[3] * 2 ** 8 + d[4]) / 3600, decimales: 1 }] : []) },
  0x83: { nombre: "Sensor de NOx", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "NOx banco 1 sensor 1", unidad: "ppm", valor: ab(d[1], d[2]) }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "NOx banco 2 sensor 1", unidad: "ppm", valor: ab(d[3], d[4]) }] : []) ] },
  0x84: { nombre: "Temperatura de la superficie del múltiple", f: (d) => [{ nombre: "Temperatura de la superficie del múltiple", unidad: "°C", valor: d[0] - 40 }] },
  0x85: { nombre: "Sistema de AdBlue (urea)", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "AdBlue: dosificación real", unidad: "L/h", valor: ab(d[1], d[2]) * 0.005, decimales: 3 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "AdBlue: dosificación pedida", unidad: "L/h", valor: ab(d[3], d[4]) * 0.005, decimales: 3 }] : []),
    ...(conBit(d[0], 2) ? [{ nombre: "AdBlue: nivel del estanque", unidad: "%", valor: pct(d[5]), decimales: 0 }] : []) ] },
  0x86: { nombre: "Sensor de material particulado", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Material particulado banco 1", unidad: "mg/m³", valor: ab(d[1], d[2]) * 0.0125, decimales: 2 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Material particulado banco 2", unidad: "mg/m³", valor: ab(d[3], d[4]) * 0.0125, decimales: 2 }] : []) ] },
  0x87: { nombre: "Presión absoluta del múltiple (sensores)", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "Presión del múltiple A", unidad: "kPa", valor: ab(d[1], d[2]) / 32, decimales: 1 }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "Presión del múltiple B", unidad: "kPa", valor: ab(d[3], d[4]) / 32, decimales: 1 }] : []) ] },
  0x8b: { nombre: "Postratamiento diésel (regeneración del DPF)", f: (d) => [
    ...(conBit(d[0], 0) ? [{ nombre: "DPF: regenerando ahora", unidad: "", valor: conBit(d[1], 0) ? "Sí" : "No" }] : []),
    ...(conBit(d[0], 1) ? [{ nombre: "DPF: tipo de regeneración", unidad: "", valor: conBit(d[1], 1) ? "Activa (la hace el motor)" : "Pasiva (al andar)" }] : []),
    ...(conBit(d[0], 4) ? [{ nombre: "DPF: carga para regenerar (100 % = regenera)", unidad: "%", valor: pct(d[2]), decimales: 0 }] : []),
    ...(conBit(d[0], 5) ? [{ nombre: "DPF: tiempo promedio entre regeneraciones", unidad: "min", valor: ab(d[3], d[4]) }] : []),
    ...(conBit(d[0], 6) ? [{ nombre: "DPF: distancia promedio entre regeneraciones", unidad: "km", valor: ab(d[5], d[6]) }] : []) ] },
  0x8e: { nombre: "Torque de fricción del motor", f: (d) => [{ nombre: "Torque de fricción del motor", unidad: "%", valor: d[0] - 125 }] },
  0x9e: { nombre: "Flujo de gases de escape", f: (d) => [{ nombre: "Flujo de gases de escape", unidad: "kg/h", valor: ab(d[0], d[1]) / 5, decimales: 1 }] },
  0xa2: { nombre: "Combustible por cilindro", f: (d) => [{ nombre: "Combustible inyectado por cilindro", unidad: "mg/carrera", valor: ab(d[0], d[1]) / 32, decimales: 2 }] },
  0xa4: { nombre: "Marcha de la transmisión", f: (d) => [
    ...(conBit(d[0], 1) ? [{ nombre: "Marcha puesta", unidad: "", valor: d[1] >> 4 ? String(d[1] >> 4) : "Neutro" }] : []),
    ...(conBit(d[0], 0) && d.length >= 4 ? [{ nombre: "Relación de la marcha", unidad: "", valor: ab(d[2], d[3]) / 1000, decimales: 3 }] : []) ] },
  0xa5: { nombre: "Dosificación de AdBlue ordenada", f: (d) => (conBit(d[0], 0) ? [{ nombre: "AdBlue: dosificación ordenada", unidad: "%", valor: d[1] / 2, decimales: 1 }] : []) },
};
/** Los datos de varios valores, ya traducidos (vacío si el auto no tiene esos sensores). */
function salidasMulti(pid: number, datos: number[]): Salida[] {
  const m = MULTI[pid];
  if (!m || !datos.length) return [];
  try {
    return m.f(datos).filter((x) => typeof x.valor === "string" || Number.isFinite(x.valor));
  } catch {
    return [];
  }
}

/** Los PID que la tabla sabe traducir (para las pruebas y para decir cuántos se entendieron). */
export const PIDS_CONOCIDOS = [...Object.keys(PIDS), ...Object.keys(MULTI)].map(Number);

const cifra = (n: number | string, decimales = 0) => (typeof n === "string" ? n : String(Number(n.toFixed(decimales))));

/** El mensaje del motor (7E8 primero) que contesta a ese servicio y PID. */
function respuestaPid(trs: Trama[], servicio: number, pid: number): Trama | null {
  const buenas = trs.filter((t) => t.datos[0] === servicio + 0x40 && t.datos[1] === pid);
  return buenas.find((t) => t.ecu === "7E8" || t.ecu.endsWith("10")) ?? buenas[0] ?? null;
}

/** Nombres habituales por dirección CAN cuando el módulo no dice el suyo. Son probables, no seguros. */
const POR_MARCA: { marcas: RegExp; nombres: Record<string, string> }[] = [
  { marcas: /\b(?:ford|lincoln|mercury)\b/, nombres: { "726": "Carrocería (BCM)", "720": "Tablero (IPC)", "760": "Frenos ABS", "737": "Airbag (RCM)", "730": "Dirección asistida (PSCM)", "716": "Gateway (GWM)", "733": "Climatización (HVAC)", "7A7": "Asiento/puerta", "727": "Audio" } },
  { marcas: /\b(?:toyota|lexus)\b/, nombres: { "7B0": "Frenos ABS / VSC", "780": "Airbag", "7C0": "Tablero", "7A1": "Dirección asistida (EPS)", "7C4": "Aire acondicionado", "750": "Carrocería / gateway" } },
  { marcas: /\b(?:hyundai|kia)\b/, nombres: { "7D1": "Frenos ABS / ESC", "7D2": "Airbag", "7A0": "Carrocería (BCM)", "7C6": "Tablero", "7D4": "Dirección asistida (MDPS)", "7B3": "Aire acondicionado", "7A5": "Llave inteligente" } },
  { marcas: /\b(?:volkswagen|vw|audi|seat|skoda)\b/, nombres: { "710": "Gateway", "713": "Frenos ABS", "715": "Airbag", "70E": "Electrónica central (BCM)", "714": "Tablero", "712": "Dirección asistida" } },
];
const GENERALES: Record<string, string> = { "7E0": "Motor (PCM/ECM)", "7E1": "Transmisión (TCM)", "7E2": "Sistema híbrido", "7E8": "Motor (PCM/ECM)", "7E9": "Transmisión (TCM)" };

/** La dirección con que contesta un módulo: la suya + 8 (11 bits) o 18DAF1xx (29 bits). */
export function respuestaDe(direccion: string): string {
  const d = direccion.toUpperCase();
  const ext = /^18DA([0-9A-F]{2})F1$/.exec(d);
  return ext ? `18DAF1${ext[1]}` : (parseInt(d, 16) + 8).toString(16).toUpperCase();
}

export function nombreModulo(direccion: string, marca: string): { nombre: string; probable: boolean } {
  const d = direccion.toUpperCase();
  // Red de 29 bits: el estándar fija motor (10-17) y transmisión (18-1F); el resto depende de la marca.
  const ext = /^18DA([0-9A-F]{2})F1$/.exec(d);
  if (ext) {
    const n = parseInt(ext[1], 16);
    if (n >= 0x10 && n <= 0x17) return { nombre: "Motor (PCM/ECM)", probable: false };
    if (n >= 0x18 && n <= 0x1f) return { nombre: "Transmisión (TCM)", probable: false };
    return { nombre: `Módulo ${ext[1]}`, probable: false };
  }
  if (GENERALES[d]) return { nombre: GENERALES[d], probable: false };
  const m = normalizar(marca);
  for (const g of POR_MARCA) if (g.marcas.test(m) && g.nombres[d]) return { nombre: g.nombres[d], probable: true };
  return { nombre: `Módulo ${d}`, probable: false };
}

function leerVin(trs: Trama[]): string {
  const partes = trs.filter((t) => t.datos[0] === 0x49 && t.datos[1] === 0x02);
  if (!partes.length) return "";
  const texto = partes.length === 1
    ? String.fromCharCode(...partes[0].datos.slice(3))
    : partes.sort((x, y) => x.datos[2] - y.datos[2]).map((t) => String.fromCharCode(...t.datos.slice(3))).join("");
  const vin = texto.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
  return vin.length >= 17 ? vin.slice(-17) : "";
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, max = 4000) => (typeof x === "string" ? x.slice(0, max) : "");

/** Lee el resultado que manda la app (#obd=… en base64url). null si no se entiende. */
export function leerResultadoElm(base64: string, marca = ""): LecturaObd | null {
  let crudo: Crudo;
  try {
    const b = base64.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(b + "=".repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0));
    const x: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!esObjeto(x)) return null;
    crudo = x as Crudo;
  } catch {
    return null;
  }
  const protocolo = numeroProtocolo(texto(crudo.protocolo, 20));
  const pares = (Array.isArray(crudo.obd) ? crudo.obd : []).filter(esObjeto).map((p) => ({ c: texto(p.c, 10).toUpperCase(), r: texto(p.r) }));
  const de0 = (c: string) => pares.find((p) => p.c === c)?.r ?? "";
  // Si el auto da su VIN, de ahí sale la marca (sirve para nombrar los módulos y para el dibujo en 3D).
  const vin = leerVin(tramas(de0("0902"), protocolo));
  const marcaVin = vin ? marcaDeVin(vin) : "";
  const anioVin = vin ? anioDeVin(vin) : null;
  marca = marca || marcaVin;
  // Si se borraron los códigos, lo que vale es la lectura de después.
  const despues = (Array.isArray(crudo.despues) ? crudo.despues : []).filter(esObjeto).map((p) => ({ c: texto(p.c, 10).toUpperCase(), r: texto(p.r) }));
  const seBorro = typeof crudo.borrado === "boolean";
  const de = (c: string) => (seBorro && despues.some((p) => p.c === c) ? despues.find((p) => p.c === c)!.r : de0(c));
  const antes = seBorro ? [...new Set([...codigosObd(de0("03"), protocolo, 0x03), ...codigosObd(de0("07"), protocolo, 0x07)].map((c) => c.codigo))] : [];
  const codigos: CodigoLeido[] = [];
  const parametros: ParametroLeido[] = [];
  const base = (c: string) => c.slice(0, 5);
  const agregar = (codigo: string, estado: EstadoCodigo, modulo: string) => {
    const igual = codigos.find((c) => base(c.codigo) === base(codigo) && c.modulo === modulo);
    if (!igual) codigos.push({ codigo, descripcion: "", modulo, estado });
    // El mismo código leído por OBD2 y por el módulo: se queda el que trae el subtipo y el estado más grave.
    else {
      if (codigo.length > igual.codigo.length) igual.codigo = codigo;
      if (estado === "actual") igual.estado = "actual";
    }
  };

  // Los módulos encontrados, con su nombre.
  const crudos = (Array.isArray(crudo.modulos) ? crudo.modulos : []).filter(esObjeto).slice(0, 256)
    .map((m) => ({ m, direccion: texto(m.id, 8).toUpperCase() }))
    .filter(({ direccion }) => /^[0-9A-F]{3}$/.test(direccion) || /^18DA[0-9A-F]{2}F1$/.test(direccion))
    // Solo vale si contestó con su propia dirección de respuesta (la suya + 8). Algunos ELM327 dejan pasar al
    // motor contestando por otro, y eso inventaba módulos (por ejemplo, «Módulo 700» con las fallas del motor).
    .filter(({ m, direccion }) => {
      const presente = texto(m.presente);
      if (!presente) return true;
      const esperado = respuestaDe(direccion);
      return tramas(presente, protocolo).some((t) => t.ecu === esperado);
    })
    .map(({ m, direccion }) => {
      const propio = textoUds(texto(m.nombre), protocolo, 0xf197);
      return { m, direccion, ...(propio ? { nombre: propio, probable: false } : nombreModulo(direccion, marca)) };
    });

  // Motor por OBD2: códigos guardados, pendientes y permanentes. Es el mismo computador que el módulo 7E0 (o 7E1).
  const nombreEcu = (ecu: string) => {
    const transmision = ecu === "7E9" || ecu.endsWith("18");
    const propia = crudos.find((x) => respuestaDe(x.direccion) === ecu) ?? crudos.find((x) => x.direccion === (transmision ? "7E1" : "7E0"));
    return propia?.nombre ?? (transmision ? "Transmisión (OBD2)" : "Motor (OBD2)");
  };
  for (const { codigo, ecu } of codigosObd(de("03"), protocolo, 0x03)) agregar(codigo, "actual", nombreEcu(ecu));
  for (const { codigo, ecu } of codigosObd(de("07"), protocolo, 0x07)) agregar(codigo, "pendiente", nombreEcu(ecu));
  for (const { codigo, ecu } of codigosObd(de("0A"), protocolo, 0x0a)) agregar(codigo, "historial", nombreEcu(ecu));

  const trs = [...despues.filter((p) => p.c === "0101"), ...pares.filter((p) => p.c.startsWith("01"))].flatMap((p) => tramas(p.r, protocolo));
  const estado = respuestaPid(trs, 0x01, 0x01);
  if (estado && estado.datos.length > 2) {
    const a = estado.datos[2];
    parametros.push({ nombre: "Luz de falla (MIL)", valor: a & 0x80 ? "Encendida" : "Apagada", unidad: "", modulo: "Motor (OBD2)" });
    parametros.push({ nombre: "Códigos que informa el motor", valor: String(a & 0x7f), unidad: "", modulo: "Motor (OBD2)" });
  }
  for (const [pid, p] of Object.entries(PIDS)) {
    const t = respuestaPid(trs, 0x01, Number(pid));
    if (!t || t.datos.length < 3) continue;
    const [a, b = 0, c = 0, d = 0] = t.datos.slice(2);
    parametros.push({ nombre: p.nombre, valor: cifra(p.f(a, b, c, d), p.decimales), unidad: p.unidad, modulo: "Motor (OBD2)" });
  }
  for (const pid of Object.keys(MULTI).map(Number)) {
    const t = respuestaPid(trs, 0x01, pid);
    if (!t || t.datos.length < 3) continue;
    for (const x of salidasMulti(pid, t.datos.slice(2))) parametros.push({ nombre: x.nombre, valor: cifra(x.valor, x.decimales), unidad: x.unidad, modulo: "Motor (OBD2)" });
  }
  // Lo que el auto entregó y la app no sabe traducir se muestra igual, con sus bytes, para no esconder nada.
  const traducidos = new Set([0x01, 0x02, 0x12, 0x13, 0x1d, 0x1e, 0x41, ...PIDS_CONOCIDOS]);
  const sinTraducir = new Set<number>();
  for (const t of trs) {
    const pid = t.datos[1];
    if (t.datos[0] !== 0x41 || pid === undefined || pid % 0x20 === 0 || traducidos.has(pid) || sinTraducir.has(pid) || t.datos.length < 3) continue;
    sinTraducir.add(pid);
    parametros.push({ nombre: `Dato OBD2 ${pid.toString(16).toUpperCase().padStart(2, "0")} (sin traducir)`, valor: t.datos.slice(2).map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join(" "), unidad: "", modulo: "Motor (OBD2)" });
  }
  const bateria = texto(crudo.bateria, 20).match(/\d+(?:\.\d+)?/)?.[0] ?? "";
  if (bateria) parametros.push({ nombre: "Voltaje de batería (en el conector)", valor: bateria, unidad: "V", modulo: "Adaptador" });

  // Cuadro congelado: cómo estaba el motor cuando se guardó la falla.
  const congelado = pares.filter((p) => p.c.startsWith("02")).flatMap((p) => tramas(p.r, protocolo));
  const causante = respuestaPid(congelado, 0x02, 0x02);
  if (causante && causante.datos.length > 4 && (causante.datos[3] || causante.datos[4])) {
    parametros.push({ nombre: "Cuadro congelado: código que lo guardó", valor: codigoDe(causante.datos[3], causante.datos[4]), unidad: "", modulo: "Cuadro congelado" });
  }
  for (const [pid, p] of Object.entries(PIDS)) {
    const t = respuestaPid(congelado, 0x02, Number(pid));
    if (!t || t.datos.length < 4) continue;
    const [a, b = 0, c = 0, d = 0] = t.datos.slice(3);
    parametros.push({ nombre: `Cuadro congelado: ${p.nombre}`, valor: cifra(p.f(a, b, c, d), p.decimales), unidad: p.unidad, modulo: "Cuadro congelado" });
  }

  for (const pid of Object.keys(MULTI).map(Number)) {
    const t = respuestaPid(congelado, 0x02, pid);
    if (!t || t.datos.length < 4) continue;
    for (const x of salidasMulti(pid, t.datos.slice(3))) parametros.push({ nombre: `Cuadro congelado: ${x.nombre}`, valor: cifra(x.valor, x.decimales), unidad: x.unidad, modulo: "Cuadro congelado" });
  }

  // Red: los módulos que contestaron.
  const modulos: ModuloLeido[] = [];
  for (const { m, direccion, nombre, probable } of crudos) {
    const fallas = codigosModulo(texto(m.dtc), texto(m.dtc_kwp), protocolo);
    const sinLectura = !tramas(texto(m.dtc), protocolo).some((t) => t.datos[0] === 0x59) && !tramas(texto(m.dtc_kwp), protocolo).some((t) => t.datos[0] === 0x58);
    for (const f of fallas) agregar(f.codigo, f.estado, nombre);
    const fotos = leerFotos((Array.isArray(m.fotos) ? m.fotos : []).slice(0, 20).flatMap((r) => tramas(texto(r), protocolo)), datoVivo);
    for (const f of fotos) {
      for (const x of f.datos) parametros.push({ nombre: `Cuadro congelado de ${nombre} (${f.codigo}): ${x.nombre}`, valor: x.valor, unidad: x.unidad, modulo: `Cuadro congelado: ${nombre}` });
    }
    modulos.push({
      direccion, nombre, probable, pieza: textoUds(texto(m.pieza), protocolo, 0xf187), fallas: 0, sinLectura,
      software: textoUds(texto(m.software), protocolo, 0xf189), serie: textoUds(texto(m.serie), protocolo, 0xf18c),
      ...(fotos.length && { fotos }),
    });
  }
  for (const m of modulos) m.fallas = codigos.filter((c) => c.modulo === m.nombre).length;
  // Los computadores que contestaron por OBD2 (motor, transmisión) siempre van en el árbol.
  const ecus = [...new Set(tramas(de("0100"), protocolo).filter((t) => t.datos[0] === 0x41).map((t) => t.ecu))];
  const porObd: ModuloLeido[] = [];
  for (const ecu of ecus) {
    const nombre = nombreEcu(ecu);
    if (modulos.some((m) => m.nombre === nombre) || porObd.some((m) => m.nombre === nombre)) continue;
    const direccion = /^7E[89A-F]$/.test(ecu) ? (parseInt(ecu, 16) - 8).toString(16).toUpperCase() : /^18DAF1[0-9A-F]{2}$/.test(ecu) ? `18DA${ecu.slice(6)}F1` : ecu;
    porObd.push({ direccion, nombre, probable: false, pieza: "", software: "", serie: "", fallas: codigos.filter((c) => c.modulo === nombre).length, sinLectura: false });
  }
  modulos.unshift(...porObd.sort((x, y) => x.direccion.localeCompare(y.direccion)));

  // Monitores, pruebas del modo 06 e identificación del computador.
  const monitores = leerMonitores(estado);
  if (monitores?.lista.length) {
    const listos = monitores.lista.filter((m) => m.estado === "listo").length;
    parametros.push({ nombre: "Monitores de emisiones listos", valor: `${listos} de ${monitores.lista.length}`, unidad: "", modulo: "Motor (OBD2)" });
    const faltan = monitores.lista.filter((m) => m.estado === "no_listo").map((m) => m.nombre);
    if (faltan.length) parametros.push({ nombre: "Monitores no listos", valor: faltan.join(", "), unidad: "", modulo: "Motor (OBD2)" });
  }
  const pruebas = leerModo06(pares.filter((p) => p.c.startsWith("06")).flatMap((p) => tramas(p.r, protocolo)));
  for (const p of pruebas.filter((x) => !x.pasa || (x.mid >= 0xa2 && x.mid <= 0xad && x.valor > 0)).slice(0, 15)) {
    parametros.push({ nombre: `Prueba del computador: ${p.nombre}`, valor: `${p.valor}${p.pasa ? "" : " (NO PASA)"}`, unidad: p.unidad, modulo: "Pruebas (modo 06)" });
  }
  const rendimiento = leerRendimiento(tramas(de0("0908"), protocolo), tramas(de0("090B"), protocolo));
  if (rendimiento) {
    for (const x of rendimiento.lista) {
      const p = proporcion(x);
      parametros.push({ nombre: `Rendimiento del monitor: ${x.nombre}`, valor: `${x.completadas} de ${x.condiciones}${p !== null ? ` (${p.toFixed(2)})` : ""}`, unidad: "", modulo: "Rendimiento de monitores (modo 09)" });
    }
  }
  const identificacion = leerIdentificacion(tramas(de0("0904"), protocolo), tramas(de0("0906"), protocolo), tramas(de0("090A"), protocolo));
  // Cuántos datos en vivo dice tener el auto: los bits de los mapas 0100, 0120, 0140…
  const ofrecidos = new Set<number>();
  for (const p of pares.filter((x) => /^01[02468ACE]0$/.test(x.c))) {
    const base = parseInt(p.c.slice(2), 16);
    for (const t of tramas(p.r, protocolo)) {
      if (t.datos[0] !== 0x41 || t.datos[1] !== base || t.datos.length < 6) continue;
      for (let i = 0; i < 32; i++) if (t.datos[2 + (i >> 3)] & (0x80 >> (i & 7)) && (base + i + 1) % 0x20) ofrecidos.add(base + i + 1);
    }
  }
  const hayId = identificacion.calibracion.length + identificacion.cvn.length + identificacion.computador.length > 0;
  const vivo = leerVivo(crudo.vivo);
  for (const sv of vivo) {
    const nums = sv.v.filter((x): x is number => x !== null);
    if (!nums.length) continue;
    const p = PIDS[sv.pid];
    parametros.push({ nombre: `${sv.nombre} (en vivo: mínimo y máximo)`, valor: `${cifra(Math.min(...nums), p?.decimales)} – ${cifra(Math.max(...nums), p?.decimales)}`, unidad: sv.unidad, modulo: "Grabación en vivo" });
  }

  return {
    ...(vivo.length && { vivo }),
    lectura: { vehiculo: { marca: marcaVin, modelo: "", anio: anioVin ? String(anioVin) : "", vin, km: "" }, codigos: codigos.slice(0, 200), parametros: parametros.slice(0, MAX_PARAMETROS) },
    red: {
      protocolo,
      nombreRed: PROTOCOLOS[protocolo] ?? "Desconocida",
      bateria,
      adaptador: texto(crudo.elm, 60).replace(/[\r\n>]+/g, " ").trim(),
      buscoModulos: Array.isArray(crudo.modulos) && crudo.corte !== "modulos",
      ...(Array.isArray(crudo.modulos) && esCan(protocolo) && { redExtendida: protocolo === "7" || protocolo === "9" }),
      ...(crudo.corte === "modulos" && { busquedaCortada: true }),
      ...(texto(crudo.app, 12) && { app: texto(crudo.app, 12) }),
      ...(["datos", "congelado", "modulos", "pruebas"].includes(texto(crudo.corte, 12)) && { corte: texto(crudo.corte, 12) }),
      modulos,
      ...(ofrecidos.size && { ofrece: ofrecidos.size }),
      ...(monitores?.lista.length && { monitores }),
      ...(pruebas.length && { pruebas }),
      ...(hayId && { identificacion }),
      ...(rendimiento && { rendimiento }),
      ...(seBorro && { borrado: { aceptado: crudo.borrado === true, antes, volvieron: [...new Set([...codigosObd(de("03"), protocolo, 0x03), ...codigosObd(de("07"), protocolo, 0x07)].map((c) => c.codigo))] } }),
    },
    sinRespuesta: crudo.sin_respuesta === true,
    app: texto(crudo.app, 12),
    corte: (["datos", "congelado", "modulos", "pruebas"] as const).find((x) => x === crudo.corte) ?? "",
    ...(crudo.vivo_sigue === true && { vivoSigue: true }),
  };
}

/** La grabación en vivo: por cada dato, el valor en cada momento (con las mismas fórmulas de arriba). */
function leerVivo(x: CrudoVivo | undefined): SerieVivo[] {
  if (!esObjeto(x) || !Array.isArray(x.pids) || !Array.isArray(x.t) || !esObjeto(x.m)) return [];
  const t = x.t.slice(0, 400).map((n) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n / 100) / 10 : 0));
  const m = x.m as Record<string, unknown>;
  const series: SerieVivo[] = [];
  for (const h of x.pids.slice(0, 20)) {
    if (typeof h !== "string" || !/^[0-9A-F]{2}$/i.test(h)) continue;
    const pid = parseInt(h, 16);
    const p = PIDS[pid];
    const crudos = m[h.toUpperCase()];
    if (!Array.isArray(crudos)) continue;
    if (!p && MULTI[pid]) {
      // Un dato de varios valores da una serie por cada sensor que tenga el auto.
      const filas = t.map((_, i) => {
        const hex = typeof crudos[i] === "string" ? (crudos[i] as string) : "";
        return /^(?:[0-9A-F]{2}){1,12}$/i.test(hex) ? salidasMulti(pid, hex.match(/../g)!.map((y) => parseInt(y, 16))) : [];
      });
      const nombres = [...new Set(filas.flat().filter((x) => typeof x.valor === "number").map((x) => x.nombre))];
      nombres.forEach((n, k) => {
        const unidad = filas.flat().find((x) => x.nombre === n)?.unidad ?? "";
        const v = filas.map((f) => {
          const x = f.find((y) => y.nombre === n);
          return x && typeof x.valor === "number" ? Number(x.valor.toFixed(x.decimales ?? 1)) : null;
        });
        series.push({ pid: pid * 16 + k, nombre: n, unidad, t, v });
      });
      continue;
    }
    if (!p) continue;
    const v = t.map((_, i) => {
      const hex = typeof crudos[i] === "string" ? (crudos[i] as string) : "";
      if (!/^(?:[0-9A-F]{2}){1,12}$/i.test(hex)) return null;
      const [a, b = 0, c = 0, d = 0] = hex.match(/../g)!.map((y) => parseInt(y, 16));
      const n = p.f(a, b, c, d);
      return typeof n === "number" && Number.isFinite(n) ? Number(n.toFixed(p.decimales ?? 1)) : null;
    });
    series.push({ pid, nombre: p.nombre, unidad: p.unidad, t, v });
  }
  return series;
}

/** Un dato en vivo para mostrarlo mientras se lee (hex = los bytes después de «41 pid»). */
export function datoVivo(pid: number, hex: string): { nombre: string; unidad: string; valor: string }[] {
  const p = PIDS[pid];
  const ok = /^(?:[0-9A-F]{2}){1,12}$/i.test(hex);
  if (!p && MULTI[pid]) {
    if (!ok) return [{ nombre: MULTI[pid].nombre, unidad: "", valor: "sin dato" }];
    return salidasMulti(pid, hex.match(/../g)!.map((y) => parseInt(y, 16))).map((x) => ({ nombre: x.nombre, unidad: x.unidad, valor: cifra(x.valor, x.decimales) }));
  }
  if (!p) return [];
  if (!ok) return [{ nombre: p.nombre, unidad: p.unidad, valor: "sin dato" }];
  const [x, b = 0, c = 0, d = 0] = hex.match(/../g)!.map((y) => parseInt(y, 16));
  const n = p.f(x, b, c, d);
  return [{ nombre: p.nombre, unidad: p.unidad, valor: typeof n === "number" ? String(Number(n.toFixed(p.decimales ?? 1))) : n }];
}

/** Los datos en vivo que más sirven, en orden, para mirarlos y grabarlos (los mismos que la app de Android). */
export const PRIORIDAD_VIVO = [
  0x0c, 0x0d, 0x05, 0x04,
  // Diésel: DPF, turbo, escape y riel (solo aparecen si el auto los tiene).
  0x8b, 0x7a, 0x7c, 0x70, 0x6d, 0x78, 0x73, 0x87, 0x66, 0x69, 0x85, 0x0b, 0x10, 0x11, 0x0e, 0x06, 0x07, 0x08, 0x09, 0x0f, 0x14, 0x15, 0x18, 0x19, 0x42, 0x5c,
  0x23, 0x59, 0x22, 0x0a, 0x2c, 0x44, 0x24, 0x3c, 0x2f, 0x49, 0x5e, 0x62, 0x46, 0x43, 0x45, 0x4c, 0x5a, 0x33,
];

/** Lo mismo, desde la dirección: «#obd=…». */
export function resultadoEnDireccion(hash: string): string | null {
  const m = /^#obd=([A-Za-z0-9_-]{4,400000})$/.exec(hash);
  return m ? m[1] : null;
}
