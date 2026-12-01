import type { DatosFicha } from "./acciones";
import { buscarModelo, COLORES, MARCAS } from "./catalogo";
import type { LecturaFoto } from "./protocolo";
import { capitalizar, normalizar, placaBonita, placaLimpia, soloDigitos } from "./texto";
import type { TrabajoNuevo } from "./tipos";

/*
 * Convierte lo que la IA vio en una foto en sugerencias.
 * Nada se aplica hasta que el mecánico lo confirma, y nunca se reemplaza un dato que ya estaba escrito.
 */

export const AVISO_FOTO = "Visto por la IA en una foto. Falta confirmarlo en el vehículo.";

const CAMPOS = [["placa", "Patente"], ["marca", "Marca"], ["modelo", "Modelo"], ["color", "Color"], ["km", "Kilometraje"], ["vin", "VIN"]] as const;
type CampoFoto = (typeof CAMPOS)[number][0];
/** Lo que ya se sabe del vehículo. */
export type Conocidos = Partial<Record<CampoFoto, string | null>>;

export interface Sugerencia {
  id: string;
  etiqueta: string;
  valor: string;
  campo?: CampoFoto;
  trabajo?: TrabajoNuevo;
}

export interface Propuesta {
  sugerencias: Sugerencia[];
  /** Datos de la foto que no coinciden con los escritos. Solo se avisan. */
  diferencias: string[];
}

export const DATOS_VACIOS: DatosFicha = {
  nombre: null, telefono: null, tipo: null, marca: null, modelo: null, anio: null, placa: null,
  vin: null, color: null, km: null, combustible: null, transmision: null, motor: null, motivo: null,
};

const clave = (t: string) => normalizar(t).replace(/[^a-z0-9]/g, "");

function limpiar(l: LecturaFoto): Record<CampoFoto, string> {
  const placa = placaLimpia(l.placa);
  const vin = placaLimpia(l.vin);
  const km = soloDigitos(l.km);
  const marca = MARCAS.find((m) => clave(m) === clave(l.marca)) ?? capitalizar(l.marca.toLowerCase());
  // Sin marca, un modelo suelto no basta para saber qué vehículo es.
  const modelo = l.marca && l.modelo ? (buscarModelo(marca, l.modelo)?.modelo ?? capitalizar(l.modelo.toLowerCase())) : "";
  const color = normalizar(l.color).replace(/a$/, "o");
  return {
    placa: /^(?:[A-Z]{4}\d{2}|[A-Z]{2}\d{4})$/.test(placa) ? placa : "",
    vin: /^(?=.*\d)[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : "",
    km: km && Number(km) > 0 && Number(km) < 5_000_000 ? String(Number(km)) : "",
    marca: l.marca ? marca : "",
    modelo,
    color: Object.keys(COLORES).find((c) => [color, normalizar(l.color)].includes(normalizar(c))) ?? "",
  };
}

const VERBO_INICIAL = /^(?:revisar|reparar|cambiar)\s+/i;

/**
 * La marca y el modelo se preguntan aparte (reconocer.ts): aquí solo se avisa si lo que se lee no coincide con lo escrito.
 * `conDatos` es false dentro de una orden: ahí solo se sugieren trabajos.
 */
export function proponer(lectura: LecturaFoto, conocidos: Conocidos, trabajos: string[], conDatos = true): Propuesta {
  const visto = limpiar(lectura);
  const sugerencias: Sugerencia[] = [];
  const diferencias: string[] = [];

  for (const [campo, etiqueta] of CAMPOS) {
    const valor = visto[campo];
    if (!valor) continue;
    const mostrar = (v: string) => (campo === "placa" ? placaBonita(placaLimpia(v)) : v);
    const escrito = conocidos[campo]?.trim();
    if (escrito) {
      // El color cambia mucho con la luz: no vale la pena avisar.
      if (clave(escrito) !== clave(valor) && campo !== "color" && campo !== "km") diferencias.push(`${etiqueta}: en la foto dice ${mostrar(valor)} y en la app, ${mostrar(escrito)}`);
    } else if (conDatos && campo !== "marca" && campo !== "modelo") {
      sugerencias.push({ id: campo, etiqueta, valor: mostrar(valor), campo });
    }
  }

  const vistos = new Set(trabajos.map(normalizar));
  for (const dano of lectura.danos) {
    const texto = dano.replace(VERBO_INICIAL, "").replace(/[.\s]+$/, "");
    if (texto.length < 4) continue;
    const titulo = `Revisar ${texto[0].toLowerCase()}${texto.slice(1)}`;
    if (vistos.has(normalizar(titulo))) continue;
    vistos.add(normalizar(titulo));
    // Una foto no basta para señalar la pieza exacta: eso lo marca el mecánico.
    sugerencias.push({ id: `dano-${sugerencias.length}`, etiqueta: "Posible daño", valor: titulo, trabajo: { titulo, detalle: AVISO_FOTO, piezas: [], urgente: false } });
  }
  return { sugerencias, diferencias };
}

export function aplicarSugerencias(elegidas: Sugerencia[]): { datos: DatosFicha; trabajos: TrabajoNuevo[] } {
  const datos: DatosFicha = { ...DATOS_VACIOS };
  const trabajos: TrabajoNuevo[] = [];
  for (const s of elegidas) {
    if (s.campo) datos[s.campo] = s.campo === "placa" ? placaLimpia(s.valor) : s.valor;
    if (s.trabajo) trabajos.push(s.trabajo);
  }
  return { datos, trabajos };
}

/** Frase corta para leer en voz alta. */
export function describirPropuesta({ sugerencias, diferencias }: Propuesta): string {
  const datos = sugerencias.filter((s) => s.campo).map((s) => `${s.etiqueta.toLowerCase()} ${s.valor}`);
  const danos = sugerencias.filter((s) => s.trabajo).map((s) => s.valor.replace(/^Revisar /, ""));
  const frases: string[] = [];
  if (datos.length) frases.push(`En la foto leo: ${datos.join("; ")}.`);
  if (danos.length) frases.push(`${danos.length === 1 ? "Posible daño" : "Posibles daños"}: ${danos.join("; ")}.`);
  if (diferencias.length) frases.push(`Ojo. ${diferencias.join(". ")}. No lo cambié.`);
  if (sugerencias.length) frases.push(datos.length ? "¿Está bien?" : sugerencias.length === 1 ? "¿Lo agrego?" : "¿Los agrego?");
  else if (!diferencias.length) frases.push("No vi datos nuevos ni daños claros en la foto. Eso no significa que no haya fallas.");
  return frases.join(" ");
}
