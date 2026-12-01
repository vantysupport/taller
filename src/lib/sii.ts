import type { TipoVehiculo } from "./tipos";
import { normalizar } from "./texto";

/** Catálogo generado por scripts/importar-sii.mjs. Se descarga por marca, solo cuando hace falta. */
type FilaVersion = [
  codigo: string, version: string, tipo: TipoVehiculo, anios: [number, number][], puertas: number | null, cc: number | null,
  hp: number | null, combustible: string | null, transmision: string | null, marchas: number | null, traccion: string | null, pais: string | null,
];

export interface VersionSII {
  codigo: string;
  version: string;
  tipo: TipoVehiculo;
  anios: [number, number][];
  puertas: number | null;
  cc: number | null;
  hp: number | null;
  combustible: string | null;
  transmision: string | null;
  marchas: number | null;
  traccion: string | null;
  pais: string | null;
}

export interface ModeloSII {
  nombre: string;
  versiones: VersionSII[];
}

export interface IndiceSII {
  anioMaximo: number;
  versiones: number;
  modelos: number;
  marcas: [nombre: string, archivo: string, modelos: number][];
}

const pedidos = new Map<string, Promise<unknown>>();

function pedir<T>(archivo: string): Promise<T> {
  let pedido = pedidos.get(archivo);
  if (!pedido) {
    pedido = fetch(`/catalogo/${archivo}.json`).then((r) => {
      if (!r.ok) throw new Error(`No se pudo leer el catálogo (${r.status})`);
      return r.json();
    });
    // Si falla por conexión, el próximo intento vuelve a pedirlo.
    pedido.catch(() => pedidos.delete(archivo));
    pedidos.set(archivo, pedido);
  }
  return pedido as Promise<T>;
}

export const cargarIndice = () => pedir<IndiceSII>("indice");

const clave = (t: string) => normalizar(t).replace(/[^a-z0-9]/g, "");

export async function cargarMarca(marca: string): Promise<ModeloSII[]> {
  const indice = await cargarIndice();
  const hallada = indice.marcas.find(([nombre]) => clave(nombre) === clave(marca));
  if (!hallada) return [];
  const filas = await pedir<[string, FilaVersion[]][]>(hallada[1]);
  return filas.map(([nombre, versiones]) => ({
    nombre,
    versiones: versiones.map(([codigo, version, tipo, anios, puertas, cc, hp, combustible, transmision, marchas, traccion, pais]) => ({
      codigo, version, tipo, anios, puertas, cc, hp, combustible, transmision, marchas, traccion, pais,
    })),
  }));
}

export function mismoNombre(a: string, b: string): boolean {
  return clave(a) === clave(b);
}

export function fabricadaEn(v: VersionSII, anio: number): boolean {
  return v.anios.some(([desde, hasta]) => anio >= desde && anio <= hasta);
}

export function describirVersion(v: VersionSII): string {
  return [
    v.version || "Sin versión",
    v.cc ? `${v.cc} cc` : null,
    v.hp ? `${v.hp} HP` : null,
    v.combustible,
    v.transmision,
    v.traccion,
    v.puertas ? `${v.puertas} puertas` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
