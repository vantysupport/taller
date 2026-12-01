import { normalizar } from "./texto";
import type { Datos, Vehiculo } from "./tipos";

/*
 * Precios que el taller ya cobró, por operación, marca y modelo.
 * Salen de los trabajos terminados: no hay que anotarlos dos veces, y si se corrige un precio, la referencia también cambia.
 */

export interface Referencia {
  trabajoId: string;
  ordenId: string;
  titulo: string;
  /** Igual para el mismo trabajo, aunque se haya escrito distinto. */
  clave: string;
  marca: string;
  modelo: string;
  anio: number | null;
  fecha: string;
  total: number;
  /** null si solo se sabe el total de la visita. */
  desglose: { mano_obra: number; repuestos: number } | null;
}

/** «Cambio de», «cambié» y «reemplazar» son la misma operación. */
const OPERACIONES: [RegExp, string][] = [
  [/^(?:cambi(?:ar|o|e|en|aron|arle|ado|ada|ados|adas)|reemplaz\w*)$/, "cambiar"],
  [/^(?:repar(?:ar|o|e|acion|aron|ado|ada)|arregl\w*)$/, "reparar"],
  [/^revis(?:ar|o|e|ion|aron|ado|ada)$/, "revisar"],
  [/^limpi(?:ar|o|e|eza|aron|ado|ada)$/, "limpiar"],
  [/^instal(?:ar|o|e|acion|aron|ado|ada)$/, "instalar"],
  [/^rectific\w*$/, "rectificar"],
  [/^aline(?:ar|o|e|acion|amiento|ado)$/, "alinear"],
  [/^balance(?:ar|o|e|ado)$/, "balancear"],
  [/^(?:mantencion|mantenimiento)$/, "mantencion"],
  [/^afina(?:r|miento)$/, "afinar"],
  [/^(?:escane(?:ar|o|e)|scanner|escaner)$/, "escanear"],
];
const operacion = (palabra: string) => OPERACIONES.find(([regla]) => regla.test(palabra))?.[1] ?? palabra;

/** No cambian el trabajo. El lado tampoco cambia el precio, pero adelante, atrás y la cantidad sí. */
const SIN_VALOR = new Set(
  ("de del la las el los un una unos unas y e con en al a para por su sus se le les ya hay que hacer nuevo nueva nuevos nuevas lado " +
    "izquierdo izquierda izquierdos izquierdas derecho derecha derechos derechas piloto copiloto auto vehiculo camioneta").split(" "),
);
/** Distintas formas de nombrar lo mismo. Solo las que no dejan dudas. */
const IGUALES: [RegExp, string][] = [
  [/\bpastillas? de frenos?\b/g, "pastillas"], [/\bdiscos? de frenos?\b/g, "discos"], [/\baceite (?:de|del) motor\b/g, "aceite"],
  [/\bfiltro (?:de|del) aceite\b/g, "filtro-aceite"], [/\bfiltro (?:de|del) aire\b/g, "filtro-aire"],
  [/\b(?:de adelante|adelante)\b/g, "delantero"], [/\b(?:de atras|atras)\b/g, "trasero"],
  [/\bdelanter[oa]s?\b/g, "delantero"], [/\btraser[oa]s?\b/g, "trasero"],
];

function palabrasDe(texto: string): string[] {
  let norma = normalizar(texto);
  for (const [regla, igual] of IGUALES) norma = norma.replace(regla, igual);
  return norma.replace(/(?<=\d)[.,](?=\d{3}\b)/g, "").split(/[^a-z0-9-]+/).filter((p) => p && !SIN_VALOR.has(p)).map(operacion);
}

/**
 * Identifica la operación. Es exigente a propósito: si falta o sobra una palabra importante, es otro trabajo.
 * Es mejor no mostrar una referencia que mostrar el precio de otra cosa.
 */
export function claveTrabajo(titulo: string): string {
  return [...new Set(palabrasDe(titulo))].sort().join(" ");
}

const mismo = (a: string, b: string) => normalizar(a).replace(/[^a-z0-9]/g, "") === normalizar(b).replace(/[^a-z0-9]/g, "");

/** Solo lo terminado y con precio, en órdenes sin cancelar. De lo más reciente a lo más antiguo. */
export function referencias(d: Pick<Datos, "ordenes" | "trabajos" | "vehiculos">): Referencia[] {
  const vehiculos = new Map(d.vehiculos.map((v) => [v.id, v]));
  const ordenes = new Map(d.ordenes.filter((o) => o.estado !== "cancelado").map((o) => [o.id, o]));
  const cuantos = new Map<string, number>();
  for (const t of d.trabajos) cuantos.set(t.orden_id, (cuantos.get(t.orden_id) ?? 0) + 1);

  return d.trabajos
    .flatMap((t): Referencia[] => {
      const orden = ordenes.get(t.orden_id);
      const v = orden && vehiculos.get(orden.vehiculo_id);
      const clave = claveTrabajo(t.titulo);
      if (!orden || !v || !clave || t.estado !== "hecho") return [];
      const mano_obra = Number(t.mano_obra);
      const repuestos = Number(t.repuestos);
      const propio = mano_obra + repuestos;
      // El precio acordado es de toda la visita: solo se sabe de qué trabajo es si hubo uno solo.
      const total = propio > 0 ? propio : cuantos.get(orden.id) === 1 ? Number(orden.valor ?? 0) : 0;
      if (!(total > 0)) return [];
      return [{
        trabajoId: t.id, ordenId: orden.id, titulo: t.titulo, clave, marca: v.marca, modelo: v.modelo, anio: v.anio,
        fecha: t.hecho_en ?? t.creado_en, total, desglose: propio > 0 ? { mano_obra, repuestos } : null,
      }];
    })
    .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
}

export interface Rango {
  ultimo: Referencia;
  minimo: number;
  maximo: number;
  veces: number;
}

/** La lista viene ordenada, así que la primera es la más reciente. */
export function rango(lista: [Referencia, ...Referencia[]]): Rango {
  const totales = lista.map((r) => r.total);
  return { ultimo: lista[0], minimo: Math.min(...totales), maximo: Math.max(...totales), veces: lista.length };
}

const hay = (lista: Referencia[]): lista is [Referencia, ...Referencia[]] => lista.length > 0;

export interface Sugerencia extends Rango {
  /** Qué tan parecido es el vehículo. Siempre se muestra, para saber cuánto confiar. */
  nivel: "modelo" | "marca" | "otras";
}

/** El mismo trabajo en el mismo modelo o, si no hay, en la marca, o en otras. No mezcla niveles. */
export function sugerir(titulo: string, v: Pick<Vehiculo, "marca" | "modelo">, refs: Referencia[], sinTrabajo?: string): Sugerencia | null {
  const clave = claveTrabajo(titulo);
  if (!clave) return null;
  const iguales = refs.filter((r) => r.clave === clave && r.trabajoId !== sinTrabajo);
  const marca = iguales.filter((r) => mismo(r.marca, v.marca));
  const modelo = marca.filter((r) => mismo(r.modelo, v.modelo));
  if (hay(modelo)) return { nivel: "modelo", ...rango(modelo) };
  if (hay(marca)) return { nivel: "marca", ...rango(marca) };
  return hay(iguales) ? { nivel: "otras", ...rango(iguales) } : null;
}

export interface GrupoPrecios extends Rango {
  id: string;
  titulo: string;
  marca: string;
  lista: Referencia[];
}

/** Junta los precios de la misma operación y marca. Primero lo cobrado más recientemente. */
export function agruparPrecios(refs: Referencia[]): GrupoPrecios[] {
  const grupos = new Map<string, [Referencia, ...Referencia[]]>();
  for (const r of refs) {
    const id = `${r.clave}|${normalizar(r.marca)}`;
    const grupo = grupos.get(id);
    if (grupo) grupo.push(r);
    else grupos.set(id, [r]);
  }
  return [...grupos].map(([id, lista]) => ({ id, titulo: lista[0].titulo, marca: lista[0].marca, lista, ...rango(lista) }));
}

/** Busca «pastillas Toyota» o «cambio de aceite Hilux». Cada palabra debe aparecer. */
export function buscarPrecios(consulta: string, refs: Referencia[]): Referencia[] {
  const pedidas = palabrasDe(consulta).flatMap((p) => p.split("-"));
  if (!pedidas.length) return refs;
  return refs.filter((r) => {
    const texto = [...palabrasDe(r.titulo).flatMap((p) => p.split("-")), ...normalizar(`${r.titulo} ${r.marca} ${r.modelo} ${r.anio ?? ""}`).split(/[^a-z0-9]+/)];
    return pedidas.every((p) => texto.some((t) => t.startsWith(p)));
  });
}
