import { fabricadaEn, mismoNombre, type ModeloSII, type VersionSII } from "./sii";
import type { TipoVehiculo } from "./tipos";

/*
 * Orden para elegir un vehículo: marca, año, modelo, versión y carrocería.
 * Cada paso filtra el siguiente. El año es opcional, porque a veces no se conoce.
 */

export interface DatosModelo {
  /** Vacío mientras no se sepa: nunca se supone una carrocería. */
  tipo: TipoVehiculo | "";
  marca: string;
  modelo: string;
  version: string;
  codigo_sii: string | null;
  puertas: number | null;
  anio: string;
  combustible: string;
  transmision: string;
  traccion: string;
  motor: string;
  potencia: string;
}

export function anioValido(texto: string): number | null {
  return /^\d{4}$/.test(texto) ? Number(texto) : null;
}

const aniosDe = (versiones: VersionSII[]): string[] => {
  const lista = new Set<number>();
  for (const v of versiones) for (const [desde, hasta] of v.anios) for (let a = desde; a <= hasta; a++) lista.add(a);
  return [...lista].sort((a, b) => b - a).map(String);
};

export const aniosDeMarca = (modelos: ModeloSII[]) => aniosDe(modelos.flatMap((m) => m.versiones));
export const aniosDeModelo = (modelo: ModeloSII | undefined) => aniosDe(modelo?.versiones ?? []);

/** Modelos de ese año. Sin año, o si la nómina no llega a ese año, se muestran todos. */
export function modelosDelAnio(modelos: ModeloSII[], anio: number | null): ModeloSII[] {
  if (!anio) return modelos;
  const delAnio = modelos.filter((m) => m.versiones.some((v) => fabricadaEn(v, anio)));
  return delAnio.length ? delAnio : modelos;
}

export function versionesDe(modelo: ModeloSII | undefined, anio: number | null): VersionSII[] {
  if (!modelo || !anio) return [];
  return modelo.versiones.filter((v) => fabricadaEn(v, anio)).sort((a, b) => a.version.localeCompare(b.version, "es", { numeric: true }));
}

/** Carrocerías del modelo en ese año, o todas las del modelo si no hay datos del año. */
export function carroceriasDe(modelo: ModeloSII | undefined, anio: number | null): TipoVehiculo[] {
  if (!modelo) return [];
  const delAnio = versionesDe(modelo, anio);
  return [...new Set((delAnio.length ? delAnio : modelo.versiones).map((v) => v.tipo))];
}

/** Los datos que trajo una versión del SII dejan de valer cuando cambia el vehículo. */
export function quitarVersion(d: Pick<DatosModelo, "codigo_sii">): Partial<DatosModelo> {
  return {
    version: "", codigo_sii: null, puertas: null,
    ...(d.codigo_sii ? { combustible: "", transmision: "", traccion: "", motor: "", potencia: "" } : {}),
  };
}

/** Carrocería de un vehículo dictado: la de la nómina si es única, o la que se dijo si es una de sus opciones. */
export function tipoDictado(
  modelos: ModeloSII[], v: { modelo: string; anio: string }, pista: TipoVehiculo | null, dicho: boolean,
): TipoVehiculo | "" {
  const tipos = carroceriasDe(modelos.find((m) => mismoNombre(m.nombre, v.modelo)), anioValido(v.anio));
  if (tipos.length === 1) return tipos[0];
  if (tipos.length > 1) return dicho && pista && tipos.includes(pista) ? pista : "";
  return pista ?? "";
}

export function alElegirMarca(d: DatosModelo, marca: string): Partial<DatosModelo> {
  return { ...quitarVersion(d), marca, modelo: "", tipo: "" };
}

export function alElegirModelo(d: DatosModelo, modelos: ModeloSII[], nombre: string): Partial<DatosModelo> {
  const modelo = modelos.find((m) => mismoNombre(m.nombre, nombre));
  const tipos = carroceriasDe(modelo, anioValido(d.anio));
  // Si el modelo se vende con varias carrocerías, se pregunta en vez de adivinar.
  return { ...quitarVersion(d), modelo: nombre, tipo: tipos.length === 1 ? tipos[0] : "" };
}

export function alElegirAnio(d: DatosModelo, modelos: ModeloSII[], texto: string): Partial<DatosModelo> {
  const anio = texto.replace(/\D/g, "");
  const modelo = modelos.find((m) => mismoNombre(m.nombre, d.modelo));
  const tipos = carroceriasDe(modelo, anioValido(anio));
  const tipo = tipos.length === 1 ? tipos[0] : tipos.length && d.tipo && !tipos.includes(d.tipo) ? "" : d.tipo;
  return { ...quitarVersion(d), anio, tipo };
}

export function alElegirVersion(d: DatosModelo, v: VersionSII | undefined): Partial<DatosModelo> {
  if (!v) return quitarVersion(d);
  return {
    // Primero se quita lo de la versión anterior: la nueva puede no informar todos los datos.
    ...quitarVersion(d),
    version: v.version, codigo_sii: v.codigo, puertas: v.puertas, tipo: v.tipo,
    ...(v.combustible ? { combustible: v.combustible } : {}),
    ...(v.transmision ? { transmision: v.transmision } : {}),
    ...(v.traccion ? { traccion: v.traccion } : {}),
    ...(v.cc ? { motor: `${v.cc} cc` } : {}),
    ...(v.hp ? { potencia: `${v.hp} HP` } : {}),
  };
}
