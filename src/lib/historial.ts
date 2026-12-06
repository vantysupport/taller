import { resumenPiezas } from "./piezas";
import { fechaCorta, fechaHora, miles, normalizar, placaBonita } from "./texto";
import { NOMBRE_ESTADO, NOMBRE_ESTADO_TRABAJO, NOMBRE_METODO, NOMBRE_TIPO, NOMBRE_TIPO_CLIENTE, type Evento, type Fila, type Orden, type Tabla, type TipoEvento, type Trabajo } from "./tipos";

/*
 * Convierte cada cambio en un registro del historial.
 * Se usa desde el guardado (store.ts), así que da igual si el cambio se hizo a mano, por voz o con una foto.
 */

export const MAX_EVENTO = 2000;
/** Los registros automáticos son cortos. Las notas pueden ser largas. */
const MAX_CAMBIO = 500;
const VACIO = "sin dato";

type Mostrar = (valor: never) => string;
type Campos = Record<string, string | [etiqueta: string, mostrar: Mostrar]>;

const NIVELES = ["Vacío", "1/4", "1/2", "3/4", "Lleno"];
const monto = (n: number | string) => miles(Number(n));

const CAMPOS: Partial<Record<Tabla, Campos>> = {
  ordenes: {
    estado: ["Estado", (e: keyof typeof NOMBRE_ESTADO) => NOMBRE_ESTADO[e]],
    motivo: "Motivo", diagnostico: "Diagnóstico", notas: "Notas",
    km_ingreso: ["Kilometraje de ingreso", miles],
    nivel_combustible: ["Nivel de combustible", (n: number) => NIVELES[n] ?? String(n)],
    fecha_prometida: ["Entrega prometida", fechaCorta],
    valor: ["Valor acordado", monto],
    iniciado_en: ["Inicio del trabajo", fechaCorta],
    terminado_en: ["Término del trabajo", fechaCorta],
    entregado_en: ["Fecha de entrega", fechaHora],
    creado_en: ["Fecha de ingreso", fechaHora],
  },
  trabajos: {
    titulo: "Nombre", detalle: "Detalle",
    estado: ["Estado", (e: keyof typeof NOMBRE_ESTADO_TRABAJO) => NOMBRE_ESTADO_TRABAJO[e]],
    piezas: ["Pieza señalada", resumenPiezas],
    urgente: ["Urgente", (u: boolean) => (u ? "Sí" : "No")],
    mano_obra: ["Mano de obra", monto], repuestos: ["Repuestos", monto],
    creado_en: ["Fecha", fechaHora], iniciado_en: ["Inicio", fechaCorta], hecho_en: ["Terminado", fechaCorta],
  },
  vehiculos: {
    tipo: ["Carrocería", (t: keyof typeof NOMBRE_TIPO) => NOMBRE_TIPO[t]],
    marca: "Marca", modelo: "Modelo", version: "Versión", anio: "Año", placa: ["Patente", placaBonita], vin: "VIN", color: "Color",
    km: ["Kilometraje", miles], puertas: "Puertas", combustible: "Combustible", transmision: "Transmisión", traccion: "Tracción",
    motor: "Motor", cilindros: "Cilindros", potencia: "Potencia", aceite: "Aceite", refrigerante: "Refrigerante",
    neumaticos: "Neumáticos", bateria: "Batería", notas: "Notas",
  },
  clientes: { tipo: ["Tipo", (t: keyof typeof NOMBRE_TIPO_CLIENTE) => NOMBRE_TIPO_CLIENTE[t]], nombre: "Nombre", telefono: "Teléfono", correo: "Correo", documento: "RUT o documento", notas: "Notas" },
  pagos: { monto: ["Monto", monto], metodo: ["Medio", (m: keyof typeof NOMBRE_METODO) => NOMBRE_METODO[m]], nota: "Nota", creado_en: ["Fecha", fechaHora] },
  fotos: { descripcion: "Descripción", creado_en: ["Fecha", fechaHora] },
};

const recortar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);
const vacio = (x: unknown) => x === null || x === undefined || x === "" || (Array.isArray(x) && x.length === 0);
/** Los montos de Supabase pueden llegar como texto y las fechas con otro formato. */
function iguales(a: unknown, b: unknown): boolean {
  if (vacio(a) && vacio(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.join("|") === b.join("|");
  if (typeof b === "number" && !vacio(a)) return Number(a) === b;
  if (typeof a === "string" && typeof b === "string" && /^\d{4}-\d\d-\d\dT/.test(a) && /^\d{4}-\d\d-\d\dT/.test(b)) return Date.parse(a) === Date.parse(b);
  return a === b;
}

/** Devuelve null si nada visible cambió. */
export function describirCambio<T extends Tabla>(tabla: T, antes: Fila<T>, cambios: Partial<Fila<T>>): string | null {
  const campos = CAMPOS[tabla];
  if (!campos) return null;
  const previo = antes as unknown as Record<string, unknown>;
  const nuevo = cambios as unknown as Record<string, unknown>;
  const partes: string[] = [];
  for (const [clave, campo] of Object.entries(campos)) {
    if (!(clave in nuevo) || iguales(previo[clave], nuevo[clave])) continue;
    // Estas fechas se ponen solas al cambiar el estado: repetirlas solo agrega ruido.
    if ((clave === "hecho_en" || (tabla === "trabajos" && clave === "iniciado_en")) && "estado" in nuevo) continue;
    const [etiqueta, mostrar] = typeof campo === "string" ? [campo, String as Mostrar] : campo;
    const texto = (x: unknown) => (vacio(x) ? VACIO : mostrar(x as never).replace(/\s+/g, " ").trim());
    const a = texto(previo[clave]);
    const b = texto(nuevo[clave]);
    // Cambió solo la hora, que no se muestra.
    if (a === b) continue;
    // Si solo se agregó algo al final de un texto largo, se muestra lo nuevo.
    if (a !== VACIO && a.length > 20 && b.startsWith(a)) partes.push(`${etiqueta}, agregado: ${recortar(b.slice(a.length).trim(), 200)}`);
    else partes.push(`${etiqueta}: ${recortar(a, 110)} → ${recortar(b, 200)}`);
  }
  if (!partes.length) return null;
  const sujeto = tabla === "trabajos" ? `Trabajo «${recortar(String(previo.titulo), 100)}». ` : tabla === "vehiculos" ? "Vehículo. " : tabla === "clientes" ? "Cliente. " : tabla === "fotos" ? "Foto. " : tabla === "pagos" ? "Cobro corregido. " : "";
  return recortar(sujeto + partes.join("; "), MAX_CAMBIO);
}

const textoPago = (p: Fila<"pagos">) => `$${monto(p.monto)}, ${NOMBRE_METODO[p.metodo].toLowerCase()}${p.nota ? ` (${p.nota})` : ""}`;

/**
 * Ya se está trabajando en el vehículo: hay un trabajo empezado o hecho, o el mecánico anotó algo («se desarmó la admisión»).
 * No cuentan los cobros ni lo que anota la app sola, como «Vehículo recibido».
 */
export const reparacionEmpezada = (trabajos: Pick<Trabajo, "estado">[], eventos: Pick<Evento, "tipo">[]) =>
  trabajos.some((t) => t.estado !== "pendiente") || eventos.some((e) => e.tipo === "nota" || e.tipo === "voz");

export const tipoDeTabla = (tabla: Tabla): TipoEvento => (tabla === "trabajos" ? "trabajo" : tabla === "pagos" ? "cobro" : "cambio");

export function describirAlta<T extends Tabla>(tabla: T, filas: Fila<T>[]): string | null {
  if (tabla === "trabajos") {
    const titulos = (filas as Fila<"trabajos">[]).map((t) => t.titulo).join("; ");
    const hechos = (filas as Fila<"trabajos">[]).every((t) => t.estado === "hecho") ? (filas.length === 1 ? " como hecho" : " como hechos") : "";
    return recortar(`${filas.length === 1 ? "Trabajo agregado" : "Trabajos agregados"}${hechos}: ${titulos}`, MAX_CAMBIO);
  }
  if (tabla === "pagos") return (filas as Fila<"pagos">[]).map((p) => recortar(`Cobro de ${textoPago(p)}`, MAX_CAMBIO)).join("; ");
  // Las fotos y los videos de una nota ya se ven en ella.
  if (tabla === "fotos") return (filas as Fila<"fotos">[]).some((f) => f.evento_id) ? null : filas.length === 1 ? "Foto agregada" : `${filas.length} fotos agregadas`;
  return null;
}

export function describirBaja<T extends Tabla>(tabla: T, fila: Fila<T>): string | null {
  if (tabla === "trabajos") return recortar(`Trabajo eliminado: ${(fila as Fila<"trabajos">).titulo}`, MAX_CAMBIO);
  if (tabla === "pagos") return recortar(`Cobro eliminado: ${textoPago(fila as Fila<"pagos">)}`, MAX_CAMBIO);
  if (tabla === "fotos") return (fila as Fila<"fotos">).tipo === "video" ? "Video eliminado" : "Foto eliminada";
  return null;
}

/** Los cambios del cliente o del vehículo quedan en su orden más reciente. */
export function ordenDe<T extends Tabla>(tabla: T, fila: Fila<T>, ordenes: Orden[]): string | null {
  if (tabla === "ordenes") return fila.id;
  if (tabla === "trabajos" || tabla === "fotos" || tabla === "pagos") return (fila as Fila<"trabajos">).orden_id;
  const clave = tabla === "vehiculos" ? "vehiculo_id" : tabla === "clientes" ? "cliente_id" : null;
  if (!clave) return null;
  return ordenes.filter((o) => o[clave] === fila.id).sort((a, b) => b.numero - a.numero)[0]?.id ?? null;
}

/** Notas, trabajos, cobros, ingresos y cambios de estado. Lo demás son detalles, como corregir un dato. */
export function esImportante(e: Pick<Evento, "tipo" | "texto">): boolean {
  return e.tipo === "nota" || e.tipo === "trabajo" || e.tipo === "cobro" || (e.tipo === "cambio" && /^(?:Orden creada|Vehículo recibido|Estado: |Inicio del trabajo|Término del trabajo)/.test(e.texto));
}

/** El día en la hora de este equipo, como «2026-12-01». */
export function diaDe(iso: string | number): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function nombreDia(dia: string): string {
  const titulo = new Date(`${dia}T12:00:00`).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return titulo[0].toUpperCase() + titulo.slice(1);
}

export interface Dia {
  clave: string;
  titulo: string;
  eventos: Evento[];
}

/** Agrupa por día. Si dos registros tienen la misma hora, se respeta el orden en que se guardaron. */
export function porDia(eventos: Evento[], recientesPrimero: boolean): Dia[] {
  const orden = eventos.map((e, i) => [e, Date.parse(e.creado_en), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]);
  if (recientesPrimero) orden.reverse();
  const dias: Dia[] = [];
  for (const [evento, momento] of orden) {
    const clave = diaDe(momento);
    if (dias.at(-1)?.clave !== clave) dias.push({ clave, titulo: nombreDia(clave), eventos: [] });
    dias.at(-1)!.eventos.push(evento);
  }
  return dias;
}

/** Lo que dice una nota sin texto: «2 fotos y 1 video». */
export function textoDeAdjuntos(adjuntos: { tipo?: "foto" | "video" }[]): string {
  const videos = adjuntos.filter((a) => a.tipo === "video").length;
  const fotos = adjuntos.length - videos;
  const partes = [fotos && `${fotos} ${fotos === 1 ? "foto" : "fotos"}`, videos && `${videos} ${videos === 1 ? "video" : "videos"}`].filter(Boolean);
  return partes.join(" y ") || "Precio adicional";
}
/** Ese texto lo puso la app: no cuenta nada de lo que se hizo. */
export const esTextoDeAdjuntos = (texto: string) => /^(?:Precio adicional|\d+ fotos?(?: y \d+ videos?)?|\d+ videos?)$/.test(texto);

/** Los comentarios van dentro de su registro. Si este no está en la lista, se muestran solos. */
export function sinAnidados(eventos: Evento[]): Evento[] {
  const ids = new Set(eventos.map((e) => e.id));
  return eventos.filter((e) => !e.padre_id || !ids.has(e.padre_id));
}

export function coincide(texto: string, consulta: string): boolean {
  const norma = normalizar(texto);
  return normalizar(consulta).split(/\s+/).filter(Boolean).every((p) => norma.includes(p));
}
