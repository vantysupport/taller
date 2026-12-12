import { normalizar } from "./texto";
import { NOMBRE_CATEGORIA_GUIA, NOMBRE_TIPO, type CategoriaGuia, type Guia, type Vehiculo } from "./tipos";

/* Guías de reparación: cómo se escriben los pasos, cómo se buscan y cuáles sirven para cada vehículo. */

export const MAX_PASOS = 20_000;
export const MAX_DATOS = 40;
export const MAX_FOTOS_GUIA = 20;

export interface Paso {
  texto: string;
  /** «Ojo: no abrir la tapa en caliente». Se destaca. */
  aviso: boolean;
  /** Número del paso. Los avisos no se cuentan. */
  numero: number;
}

const AVISO = /^(?:ojo|importante|cuidado|precauci[oó]n|atenci[oó]n|nota)\b\s*[:!,.-]?\s*/i;
/** Lo que la persona ya numeró o marcó: «1.», «2)», «-», «•». */
const MARCA = /^(?:\d{1,3}\s*[.)-]|[-•*·])\s+/;

/** Un paso por línea. Las líneas vacías se ignoran. */
export function pasosDe(texto: string): Paso[] {
  let numero = 0;
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim().replace(MARCA, "").trim())
    .filter(Boolean)
    .map((linea) => {
      const aviso = AVISO.test(linea);
      return { texto: linea, aviso, numero: aviso ? 0 : ++numero };
    });
}

/** «Kia Morning 2011–2020 · 1.0» o «Todos los vehículos». */
export function paraQuien(g: Pick<Guia, "marca" | "modelo" | "anio_desde" | "anio_hasta" | "tipo" | "motor">): string {
  const anios =
    g.anio_desde && g.anio_hasta ? (g.anio_desde === g.anio_hasta ? `${g.anio_desde}` : `${g.anio_desde}–${g.anio_hasta}`) : g.anio_desde ? `desde ${g.anio_desde}` : g.anio_hasta ? `hasta ${g.anio_hasta}` : "";
  const vehiculo = [g.marca, g.modelo, anios].filter(Boolean).join(" ");
  const tipo = g.tipo ? NOMBRE_TIPO[g.tipo] : "";
  const partes = [vehiculo || (tipo ? `Todos los ${tipo.toLowerCase()}` : ""), vehiculo && tipo ? tipo : "", g.motor ? `Motor ${g.motor}` : ""].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Todos los vehículos";
}

export const esGeneral = (g: Pick<Guia, "marca" | "modelo" | "tipo">) => !g.marca && !g.modelo && !g.tipo;

const clave = (t: string | null | undefined) => normalizar(t ?? "").replace(/[^a-z0-9]/g, "");

/** Todo el texto de la guía, para buscar en él. */
function textoDe(g: Guia): string {
  return normalizar(
    [g.titulo, g.marca, g.modelo, g.motor, g.categoria && NOMBRE_CATEGORIA_GUIA[g.categoria], g.tipo && NOMBRE_TIPO[g.tipo], g.pasos, g.repuestos, g.herramientas, ...g.datos.flatMap((d) => [d.nombre, d.valor])]
      .filter(Boolean)
      .join(" "),
  );
}

export interface Filtros {
  texto: string;
  categoria: CategoriaGuia | "";
  /** Una marca, «general» para las que sirven a todos, o vacío para todas. */
  marca: string;
}

/** Las fijadas primero, después las editadas hace menos. Cada palabra buscada debe aparecer, pero no importa el orden. */
export function buscarGuias(guias: Guia[], { texto, categoria, marca }: Filtros): Guia[] {
  const palabras = normalizar(texto).split(/\s+/).filter((p) => p.length > 0);
  return guias
    .filter((g) => !categoria || g.categoria === categoria)
    .filter((g) => !marca || (marca === "general" ? !g.marca : clave(g.marca) === clave(marca)))
    .filter((g) => {
      if (!palabras.length) return true;
      const todo = textoDe(g);
      return palabras.every((p) => todo.includes(p));
    })
    .sort((a, b) => Number(b.fijada) - Number(a.fijada) || Date.parse(b.editado_en ?? b.creado_en) - Date.parse(a.editado_en ?? a.creado_en));
}

/** Las marcas que tienen guías, en orden alfabético. Si se escribió de dos formas, queda la primera. */
export function marcasDeGuias(guias: Guia[]): string[] {
  const unicas = new Map<string, string>();
  for (const g of guias) if (g.marca && !unicas.has(clave(g.marca))) unicas.set(clave(g.marca), g.marca);
  return [...unicas.values()].sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * Las guías que sirven para este vehículo, de la más a la menos específica.
 * Las generales no se muestran aquí: aparecerían en todos los vehículos.
 */
export function guiasPara(v: Pick<Vehiculo, "marca" | "modelo" | "anio" | "tipo">, guias: Guia[]): Guia[] {
  const puntaje = (g: Guia): number => {
    if (esGeneral(g)) return 0;
    if (g.marca && clave(g.marca) !== clave(v.marca)) return 0;
    if (g.modelo) {
      const a = clave(g.modelo);
      const b = clave(v.modelo);
      // «Hilux» sirve para «Hilux Revo», y al revés.
      if (!a || !b || !(a.startsWith(b) || b.startsWith(a))) return 0;
    }
    if (g.tipo && g.tipo !== v.tipo) return 0;
    if (v.anio && ((g.anio_desde && v.anio < g.anio_desde) || (g.anio_hasta && v.anio > g.anio_hasta))) return 0;
    return (g.marca ? 4 : 0) + (g.modelo ? 4 : 0) + (g.anio_desde || g.anio_hasta ? 2 : 0) + (g.tipo ? 1 : 0);
  };
  return guias
    .map((g) => ({ g, p: puntaje(g) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || Number(b.g.fijada) - Number(a.g.fijada) || a.g.titulo.localeCompare(b.g.titulo, "es"))
    .map((x) => x.g);
}

/** «45 min» o «1 h 30 min». */
export function textoTiempo(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/** Lee un año escrito. null si está vacío o no es válido. */
export function leerAnio(texto: string): number | null {
  const n = Number(texto.replace(/\D/g, ""));
  return n >= 1950 && n <= 2100 ? n : null;
}

/** Lo dictado queda con una oración por paso, para no tener que separarlo a mano. */
export function pasosDictados(texto: string): string {
  return texto
    .split(/(?<=[.!?])\s+/)
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => o.charAt(0).toUpperCase() + o.slice(1))
    .join("\n");
}

/** Agrega los pasos nuevos al final, cada uno en su línea. */
export const agregarPasos = (actuales: string, nuevos: string) => [actuales.trimEnd(), nuevos.trim()].filter(Boolean).join("\n");

/** Texto simple para enviar o leer en voz alta. */
export function textoDeGuia(g: Guia, conTitulo = true): string {
  const pasos = pasosDe(g.pasos).map((p) => (p.aviso ? `⚠️ ${p.texto}` : `${p.numero}. ${p.texto}`));
  return [
    conTitulo ? `*${g.titulo}*` : "",
    paraQuien(g),
    g.datos.length ? g.datos.map((d) => `${d.nombre}: ${d.valor}`).join("\n") : "",
    g.repuestos ? `Repuestos: ${g.repuestos}` : "",
    g.herramientas ? `Herramientas: ${g.herramientas}` : "",
    g.tiempo_min ? `Tiempo aproximado: ${textoTiempo(g.tiempo_min)}` : "",
    pasos.join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Para escuchar los pasos mientras se trabaja. */
export function lecturaDeGuia(g: Guia): string {
  const pasos = pasosDe(g.pasos).map((p) => (p.aviso ? `Atención: ${p.texto.replace(/^(?:ojo|importante|cuidado|precauci[oó]n|atenci[oó]n|nota)\b\s*[:!,.-]?\s*/i, "")}` : `Paso ${p.numero}. ${p.texto}`));
  const datos = g.datos.map((d) => `${d.nombre}: ${d.valor}.`);
  return [`${g.titulo}.`, ...datos, ...pasos].join(" ");
}
