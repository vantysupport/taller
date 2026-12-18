/*
 * Más lecturas estándar, todas de solo lectura:
 * - el rendimiento en uso de los monitores (modo 09, 0908 en bencina y 090B en diésel, SAE J1979);
 * - el cuadro congelado de cada módulo (UDS 19 04, ISO 14229): cómo estaba el auto cuando ese módulo guardó la falla.
 */
import type { TramaObd } from "./obd06";

export interface RendimientoMonitor {
  nombre: string;
  /** Cuántas veces el computador terminó la prueba. */
  completadas: number;
  /** Cuántas veces se dieron las condiciones para hacerla. */
  condiciones: number;
}
export interface Rendimiento {
  diesel: boolean;
  /** Viajes que cumplieron las condiciones generales de OBD. */
  viajes: number;
  /** Veces que se puso el contacto. */
  encendidos: number;
  lista: RendimientoMonitor[];
}

const BENCINA = ["Catalizador banco 1", "Catalizador banco 2", "Sonda de oxígeno banco 1", "Sonda de oxígeno banco 2", "EGR / distribución variable", "Aire secundario", "Sistema EVAP", "Sonda después del catalizador banco 1", "Sonda después del catalizador banco 2"];
const DIESEL = ["Catalizador NMHC", "Catalizador NOx / SCR (AdBlue)", "Absorbedor de NOx", "Filtro de partículas (DPF)", "Sensor de gases de escape", "Presión del turbo", "Sistema de combustible"];

function juntar(trs: TramaObd[], pid: number): number[] | null {
  let d: number[] | null = null;
  for (const t of trs) {
    if (t.datos[0] !== 0x49 || t.datos[1] !== pid) continue;
    // Solo el primer computador que contesta (el del motor).
    d = [...(d ?? []), ...t.datos.slice(3)];
    break;
  }
  return d;
}

/** El modo 09 0908 (bencina) o 090B (diésel): cuántas veces terminó cada monitor frente a cuántas pudo. */
export function leerRendimiento(t0908: TramaObd[], t090b: TramaObd[]): Rendimiento | null {
  for (const [trs, pid, nombres, diesel] of [[t090b, 0x0b, DIESEL, true], [t0908, 0x08, BENCINA, false]] as const) {
    const d = juntar(trs, pid);
    if (!d || d.length < 4) continue;
    const n = (i: number) => (d[i * 2] ?? 0) * 256 + (d[i * 2 + 1] ?? 0);
    const lista: RendimientoMonitor[] = [];
    for (let i = 0; i < nombres.length && (3 + i * 2) * 2 + 1 < d.length; i++) {
      const completadas = n(2 + i * 2);
      const condiciones = n(3 + i * 2);
      // Un monitor que el auto no tiene viene en cero y cero.
      if (completadas || condiciones) lista.push({ nombre: nombres[i], completadas, condiciones });
    }
    return { diesel, viajes: n(0), encendidos: n(1), lista };
  }
  return null;
}

/** Proporción completadas / condiciones; la norma pide en general al menos 0,1 (Europa) a 0,336 (EE. UU.). */
export function proporcion(m: RendimientoMonitor): number | null {
  return m.condiciones ? m.completadas / m.condiciones : null;
}

/** Bytes de cada dato OBD2 (modo 01, SAE J1979): sirven para separar los datos del cuadro congelado de un módulo. */
const LARGO_PID: Record<number, number> = {
  0x01: 4, 0x02: 2, 0x03: 2, 0x04: 1, 0x05: 1, 0x06: 1, 0x07: 1, 0x08: 1, 0x09: 1, 0x0a: 1, 0x0b: 1, 0x0c: 2, 0x0d: 1, 0x0e: 1, 0x0f: 1,
  0x10: 2, 0x11: 1, 0x12: 1, 0x13: 1, 0x14: 2, 0x15: 2, 0x16: 2, 0x17: 2, 0x18: 2, 0x19: 2, 0x1a: 2, 0x1b: 2, 0x1c: 1, 0x1d: 1, 0x1e: 1, 0x1f: 2,
  0x21: 2, 0x22: 2, 0x23: 2, 0x24: 4, 0x25: 4, 0x26: 4, 0x27: 4, 0x28: 4, 0x29: 4, 0x2a: 4, 0x2b: 4, 0x2c: 1, 0x2d: 1, 0x2e: 1, 0x2f: 1,
  0x30: 1, 0x31: 2, 0x32: 2, 0x33: 1, 0x34: 4, 0x35: 4, 0x36: 4, 0x37: 4, 0x38: 4, 0x39: 4, 0x3a: 4, 0x3b: 4, 0x3c: 2, 0x3d: 2, 0x3e: 2, 0x3f: 2,
  0x41: 4, 0x42: 2, 0x43: 2, 0x44: 2, 0x45: 1, 0x46: 1, 0x47: 1, 0x48: 1, 0x49: 1, 0x4a: 1, 0x4b: 1, 0x4c: 1, 0x4d: 2, 0x4e: 2, 0x4f: 4,
  0x50: 4, 0x51: 1, 0x52: 1, 0x53: 2, 0x54: 2, 0x55: 2, 0x56: 2, 0x57: 2, 0x58: 2, 0x59: 2, 0x5a: 1, 0x5b: 1, 0x5c: 1, 0x5d: 2, 0x5e: 2, 0x5f: 1,
  0x61: 1, 0x62: 1, 0x63: 2, 0x64: 5,
};

export interface DatoFoto { nombre: string; valor: string; unidad: string }
export interface FotoModulo {
  /** El código de falla de esta foto, por ejemplo «C0035-1C». */
  codigo: string;
  datos: DatoFoto[];
  /** Datos propios del fabricante que no se pueden traducir sin su manual (se muestran sus bytes). */
  propios: string[];
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
const letra = (a: number, b: number, c: number) => `${"PCBU"[a >> 6]}${(a >> 4) & 3}${(a & 0xf).toString(16).toUpperCase()}${hex2(b)}${c ? `-${hex2(c)}` : ""}`;

/** Lee las respuestas «59 04 …» de un módulo: por cada falla, los datos que guardó en ese momento. */
export function leerFotos(trs: TramaObd[], traducir: (pid: number, hex: string) => DatoFoto[]): FotoModulo[] {
  const fotos: FotoModulo[] = [];
  for (const t of trs) {
    const d = t.datos;
    if (d[0] !== 0x59 || d[1] !== 0x04 || d.length < 8) continue;
    const foto: FotoModulo = { codigo: letra(d[2], d[3], d[4]), datos: [], propios: [] };
    let i = 6;
    // Cada registro: su número, cuántos datos trae y, por cada uno, su identificador (2 bytes) y su valor.
    while (i + 1 < d.length) {
      const cuantos = d[i + 1];
      i += 2;
      let perdido = false;
      for (let k = 0; k < cuantos && i + 1 < d.length; k++) {
        const did = d[i] * 256 + d[i + 1];
        i += 2;
        const pid = did - 0xf400;
        const largo = did >= 0xf400 && did <= 0xf4ff ? LARGO_PID[pid] : undefined;
        if (largo === undefined) {
          // Dato del fabricante: no se sabe cuánto mide, así que lo que queda va junto, con sus bytes.
          foto.propios.push(`${hex2(did >> 8)}${hex2(did & 0xff)}: ${d.slice(i, i + 24).map(hex2).join(" ")}${d.length - i > 24 ? " …" : ""}`);
          perdido = true;
          break;
        }
        const hex = d.slice(i, i + largo).map(hex2).join("");
        i += largo;
        const salida = traducir(pid, hex);
        if (salida.length) foto.datos.push(...salida);
        else foto.propios.push(`Dato OBD2 ${hex2(pid)}: ${hex}`);
      }
      if (perdido) break;
    }
    if (foto.datos.length || foto.propios.length) fotos.push(foto);
  }
  return fotos;
}

/** Los códigos de una respuesta «59 02 …» (UDS) para pedir su cuadro congelado: «1904» + código + «FF». */
export function pedidosFoto(datos: number[]): string[] {
  const salida: string[] = [];
  if (datos[0] !== 0x59 || datos[1] !== 0x02) return salida;
  for (let i = 3; i + 3 < datos.length && salida.length < 20; i += 4) {
    const [a, b, c, st] = datos.slice(i, i + 4);
    if ((!a && !b) || !(st & 0x2d)) continue;
    salida.push(`1904${hex2(a)}${hex2(b)}${hex2(c)}FF`);
  }
  return salida;
}
