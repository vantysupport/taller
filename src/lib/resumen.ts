import { ordenesDe } from "./busqueda";
import { diaDe, esTextoDeAdjuntos } from "./historial";
import { leerTextoResumen, type PeticionResumen, type TextoResumen, type VisitaResumen } from "./protocolo";
import { fechaCorta, normalizar } from "./texto";
import { NOMBRE_ESTADO, type Datos, type Orden } from "./tipos";

/*
 * Resumen de lo que se hizo en un vehículo, en dos partes:
 * - Los datos exactos (hecho, en proceso y pendiente) los escribe la app y siempre están al día.
 * - La IA solo redacta lo terminado, los diagnósticos y las notas. No recibe lo pendiente ni el motivo,
 *   así que no puede contarlos como si ya se hubieran hecho o solucionado.
 */

type DatosResumen = Pick<Datos, "vehiculos" | "ordenes" | "trabajos" | "eventos">;

const MAX_VISITAS = 8;
const MAX_LISTA = 15;
const MAX_NOTAS = 12;
const corto = (t: string | null, max: number) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const visitasDe = (vehiculoId: string, d: DatosResumen) => ordenesDe(vehiculoId, d.ordenes).filter((o) => o.estado !== "cancelado");
const trabajosDe = (o: Orden, d: DatosResumen, estado: string) => d.trabajos.filter((t) => t.orden_id === o.id && t.estado === estado);

/** Lo que se envía a la IA, o null si no hay nada que redactar. No incluye cliente, patente, VIN ni montos, salvo que estén escritos en estos textos. */
export function datosParaResumen(vehiculoId: string, d: DatosResumen): PeticionResumen | null {
  const visita = (o: Orden): VisitaResumen => ({
    fecha: diaDe(o.creado_en),
    diagnostico: corto(o.diagnostico, 400),
    terminados: trabajosDe(o, d, "hecho").slice(0, MAX_LISTA).map((t) => corto([t.titulo, t.detalle].filter(Boolean).join(": "), 200)),
    notas: d.eventos
      .filter((e) => e.orden_id === o.id && e.tipo === "nota" && !esTextoDeAdjuntos(e.texto))
      .sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en))
      .slice(-MAX_NOTAS)
      .map((e) => `${diaDe(e.creado_en)}: ${corto(e.texto, 400)}`),
  });
  const [ultima, ...otras] = visitasDe(vehiculoId, d).slice(0, MAX_VISITAS).map(visita);
  const hayDatos = (v: VisitaResumen | undefined): v is VisitaResumen => Boolean(v && (v.diagnostico || v.terminados.length || v.notas.length));
  const actual = hayDatos(ultima) ? ultima : null;
  const anteriores = otras.filter(hayDatos);
  return actual || anteriores.length ? { actual, anteriores } : null;
}

/** Cambia cuando cambia algo de lo que redacta la IA. No es para seguridad. */
export function claveResumen(p: PeticionResumen): string {
  const texto = JSON.stringify(p);
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < texto.length; i++) {
    a = Math.imul(a ^ texto.charCodeAt(i), 0x01000193);
    b = Math.imul(b + texto.charCodeAt(i), 0x5bd1e995) ^ (b >>> 13);
  }
  return `v2-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** Los datos exactos, tal como están registrados. */
export function resumenExacto(vehiculoId: string, d: DatosResumen): [titulo: string, texto: string][] {
  const [actual, ...antes] = visitasDe(vehiculoId, d);
  if (!actual) return [];
  const titulos = (o: Orden, estado: string) => trabajosDe(o, d, estado).map((t) => t.titulo).join("; ");
  const nota = d.eventos
    .filter((e) => e.orden_id === actual.id && e.tipo === "nota")
    .reduce<{ texto: string; creado_en: string } | null>((u, e) => (!u || Date.parse(e.creado_en) >= Date.parse(u.creado_en) ? e : u), null);
  const hechosAntes = [...new Set(antes.flatMap((o) => trabajosDe(o, d, "hecho").map((t) => t.titulo)))];
  const filas: [string, string][] = [
    ["Última visita", `${fechaCorta(actual.creado_en)}, ${NOMBRE_ESTADO[actual.estado].toLowerCase()}`],
    ["Motivo", actual.motivo ?? ""],
    ["Diagnóstico", actual.diagnostico ?? ""],
    ["Hecho", titulos(actual, "hecho")],
    ["En proceso", titulos(actual, "en_proceso")],
    ["Pendiente", titulos(actual, "pendiente")],
    ["Última nota", nota ? `${fechaCorta(nota.creado_en)}: ${corto(nota.texto, 300)}` : ""],
    ["Hecho en visitas anteriores", hechosAntes.slice(0, 10).join("; ") + (hechosAntes.length > 10 ? ` y ${hechosAntes.length - 10} más` : "")],
  ];
  return filas.filter(([, texto]) => texto.trim());
}

const numeros = (t: string) => (normalizar(t).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", "."));

/** Palabras para unir frases. No agregan información, así que no tienen que estar en los registros. */
const COMUNES = new Set(
  ("vehiculo auto camioneta visita visitas trabajo trabajos realizo realizaron realizado realizados hizo hicieron tambien ademas luego despues ultimo ultima durante " +
    "anterior anteriores registro registra registraron indica indico senala observo observaron encontro encontraron detecto detectaron quedo quedaron segun nota notas " +
    "diagnostico diagnosticos mismo misma junto sobre desde hasta donde cuando mientras termino terminaron terminado fueron estaba estaban tiene mediante taller " +
    "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre").split(" "),
);
const palabras = (t: string) => normalizar(t).split(/[^a-z0-9]+/).filter(Boolean);
const raiz = (p: string) => p.slice(0, p.length > 5 ? 4 : 3);

/** Cada frase debe salir de los registros, y todos sus números también. */
function fiel(texto: string, fuente: unknown): boolean {
  if (!texto) return true;
  const origen = JSON.stringify(fuente);
  const permitidos = new Set(numeros(origen).map(Number));
  if (!numeros(texto).every((n) => permitidos.has(Number(n)))) return false;
  const raices = new Set(palabras(origen).filter((p) => p.length > 2).map(raiz));
  return texto.split(/(?<=[.!?;])\s+/).every((frase) => {
    const propias = palabras(frase).filter((p) => p.length > 4 && !/^\d/.test(p) && !COMUNES.has(p));
    return propias.filter((p) => raices.has(raiz(p))).length >= propias.length * 0.6;
  });
}

/** Deja solo las partes que se pueden comprobar. Devuelve null si no queda ninguna. */
export function comprobarResumen(t: TextoResumen, p: PeticionResumen): TextoResumen | null {
  const limpiar = (texto: string, fuente: unknown) => (texto.length >= 12 && texto.length <= 900 && fiel(texto, fuente) ? texto : "");
  // Sin datos de una parte, la IA no puede decir nada de ella. Tampoco puede hablar de otras visitas en la actual.
  const actual = p.actual && !/\b(?:visitas? anterior|visita previa|anteriormente|otra visita)/.test(normalizar(t.actual)) ? limpiar(t.actual, p.actual) : "";
  const anteriores = p.anteriores.length ? limpiar(t.anteriores, p.anteriores) : "";
  return actual || anteriores ? { actual, anteriores } : null;
}

/** Lee el resumen guardado. Se guarda como JSON para no mezclar las dos partes. */
export function leerResumen(guardado: string | null): TextoResumen | null {
  try {
    return guardado ? leerTextoResumen(JSON.parse(guardado)) : null;
  } catch {
    return null;
  }
}
