import { compararParametros, type CodigoLeido, type ParametroLeido } from "./escaner";
import { estadoVehiculo, type ContextoVivo, type EstadoSistema } from "./estadoVivo";
import { datoVivo, type SerieVivo } from "./obd";

/*
 * Asistente del escáner: conversa sobre el vehículo conectado usando lo que el ELM327 está leyendo
 * en este momento (valor actual, mínimo, máximo, promedio y hacia dónde va cada dato), los códigos
 * y el estado de cada sistema. Solo se mandan datos técnicos: nunca la patente, el VIN ni el cliente.
 */

export const MAX_PREGUNTA_CHAT = 500;
export const MAX_MENSAJE_CHAT = 1500;
export const MAX_HISTORIAL_CHAT = 10;
const MAX_DATOS = 120;
const MAX_CODIGOS = 60;
const MAX_SISTEMAS = 12;
const MAX_RESPUESTA_CHAT = 2500;

export interface MensajeChat {
  rol: "tu" | "asistente";
  texto: string;
}

export type Tendencia = "" | "sube" | "baja" | "estable" | "oscila";

/** Un dato en vivo resumido para la IA. */
export interface DatoResumen {
  nombre: string;
  unidad: string;
  actual: string;
  min: number | null;
  max: number | null;
  prom: number | null;
  tendencia: Tendencia;
  /** Lo normal, en palabras («12,4 a 14,8 V»), si hay referencia. */
  normal: string;
  /** «revisar» si está fuera de lo normal, «bien» si está dentro. */
  estado: "" | "bien" | "revisar";
}

export interface PeticionChatVivo {
  /** «Hyundai Porter 2014 · 2.5 CRDi · Diésel». */
  vehiculo: string;
  combustible: string;
  /** true si los datos llegan ahora mismo del ELM327; false si son de la última lectura. */
  enVivo: boolean;
  /** Segundos de datos que hay en las series. */
  segundos: number;
  codigos: string[];
  sistemas: { sistema: string; estado: string; detalle: string }[];
  datos: DatoResumen[];
  historial: MensajeChat[];
  pregunta: string;
}

const redondeo = (n: number) => Math.round(n * 100) / 100;

/** Hacia dónde va una serie: compara el primer y el último tercio, y cuánto se mueve. */
export function tendenciaDe(serie: number[]): Tendencia {
  if (serie.length < 4) return "";
  const min = Math.min(...serie);
  const max = Math.max(...serie);
  const rango = max - min;
  const escala = Math.max(Math.abs(max), Math.abs(min), 1e-6);
  if (rango / escala < 0.03) return "estable";
  const tercio = Math.max(1, Math.floor(serie.length / 3));
  const prom = (s: number[]) => s.reduce((a, b) => a + b, 0) / s.length;
  const cambio = prom(serie.slice(-tercio)) - prom(serie.slice(0, tercio));
  if (Math.abs(cambio) >= rango * 0.4) return cambio > 0 ? "sube" : "baja";
  // Se mueve harto pero vuelve: sube y baja (por ejemplo, una sonda que conmuta o un acelerón).
  return "oscila";
}

/** Un dato con su serie, como lo muestra la tabla de datos en vivo. */
export interface FilaVivo {
  nombre: string;
  unidad: string;
  valor: string;
  serie: number[];
  hay: boolean;
}

/** Arma el resumen de cada dato con su referencia de lo normal, y el estado por sistema. */
export function resumirDatos(filas: FilaVivo[], combustible = "", contexto?: ContextoVivo): { datos: DatoResumen[]; sistemas: EstadoSistema[] } {
  const conDato = filas.filter((f) => f.hay);
  const revision = new Map(compararParametros(conDato.map((f) => ({ nombre: f.nombre, valor: f.valor, unidad: f.unidad, modulo: "" })), combustible).map((c) => [c.nombre, c]));
  const datos = conDato.slice(0, MAX_DATOS).map((f): DatoResumen => {
    const c = revision.get(f.nombre);
    const s = f.serie.filter(Number.isFinite);
    return {
      nombre: f.nombre, unidad: f.unidad, actual: f.valor,
      min: s.length > 1 ? redondeo(Math.min(...s)) : null,
      max: s.length > 1 ? redondeo(Math.max(...s)) : null,
      prom: s.length > 1 ? redondeo(s.reduce((a, b) => a + b, 0) / s.length) : null,
      tendencia: tendenciaDe(s),
      normal: c?.normal ?? "",
      estado: c?.estado === "revisar" ? "revisar" : c?.estado === "bien" ? "bien" : "",
    };
  });
  const numero = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const sistemas = estadoVehiculo(filas.map((f) => ({ nombre: f.nombre, unidad: f.unidad, valor: f.hay ? numero(f.valor) : null, serie: f.serie })), combustible, contexto);
  return { datos, sistemas };
}

/** Las filas desde el ELM327 conectado al computador (cada PID puede traer más de un dato). */
export function filasDesdeElm(pids: number[], valores: Map<number, string>, rango: Map<number, string[]>): FilaVivo[] {
  return pids.flatMap((pid) => {
    const actual = datoVivo(pid, valores.get(pid) ?? "");
    const historial = (rango.get(pid) ?? []).slice(-120).map((h) => datoVivo(pid, h));
    return actual.map((d, k) => ({
      nombre: d.nombre, unidad: d.unidad, valor: d.valor,
      serie: historial.map((h) => Number(h[k]?.valor)).filter(Number.isFinite),
      hay: valores.has(pid) && d.valor !== "sin dato",
    }));
  });
}

/** Las filas desde una lectura ya enviada: sus datos y, si la app grabó, la serie de cada uno. */
export function filasDesdeLectura(parametros: ParametroLeido[], grabacion: SerieVivo[] = []): FilaVivo[] {
  const series = new Map(grabacion.map((g) => [`${g.nombre}|${g.unidad}`, g.v.filter((n): n is number => n !== null && Number.isFinite(n))]));
  const filas: FilaVivo[] = parametros
    .filter((p) => p.valor.trim() && !/^cuadro congelado/i.test(p.modulo))
    .map((p) => ({ nombre: p.nombre, unidad: p.unidad, valor: p.valor, serie: series.get(`${p.nombre}|${p.unidad}`) ?? [], hay: true }));
  // Lo grabado que no quedó entre los datos leídos también sirve.
  const ya = new Set(filas.map((f) => `${f.nombre}|${f.unidad}`));
  for (const g of grabacion) {
    const clave = `${g.nombre}|${g.unidad}`;
    const serie = series.get(clave) ?? [];
    if (!ya.has(clave) && serie.length) filas.push({ nombre: g.nombre, unidad: g.unidad, valor: String(serie[serie.length - 1]), serie, hay: true });
  }
  return filas;
}

export const textoCodigo = (c: CodigoLeido) => [c.codigo, c.modulo && `(${c.modulo})`, c.descripcion, c.estado && `[${c.estado}]`].filter(Boolean).join(" ").slice(0, 200);

const texto = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const TENDENCIAS = new Set<Tendencia>(["", "sube", "baja", "estable", "oscila"]);

/** Revisa lo que llega al servidor campo por campo. null si no sirve. */
export function leerPeticionChat(x: unknown): PeticionChatVivo | null {
  if (typeof x !== "object" || x === null) return null;
  const d = x as Record<string, unknown>;
  const pregunta = texto(d.pregunta, MAX_PREGUNTA_CHAT);
  if (pregunta.length < 2) return null;
  const lista = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
  const datos = lista(d.datos, MAX_DATOS).flatMap((v): DatoResumen[] => {
    if (typeof v !== "object" || v === null) return [];
    const o = v as Record<string, unknown>;
    const nombre = texto(o.nombre, 80);
    if (!nombre) return [];
    const tendencia = typeof o.tendencia === "string" && TENDENCIAS.has(o.tendencia as Tendencia) ? (o.tendencia as Tendencia) : "";
    return [{
      nombre, unidad: texto(o.unidad, 16), actual: texto(o.actual, 40), min: num(o.min), max: num(o.max), prom: num(o.prom), tendencia,
      normal: texto(o.normal, 80), estado: o.estado === "bien" || o.estado === "revisar" ? o.estado : "",
    }];
  });
  const sistemas = lista(d.sistemas, MAX_SISTEMAS).flatMap((v) => {
    if (typeof v !== "object" || v === null) return [];
    const o = v as Record<string, unknown>;
    const sistema = texto(o.sistema, 60);
    return sistema ? [{ sistema, estado: texto(o.estado, 20), detalle: texto(o.detalle, 300) }] : [];
  });
  const historial = lista(d.historial, 40).slice(-MAX_HISTORIAL_CHAT).flatMap((v): MensajeChat[] => {
    if (typeof v !== "object" || v === null) return [];
    const o = v as Record<string, unknown>;
    const t = texto(o.texto, MAX_MENSAJE_CHAT);
    return t && (o.rol === "tu" || o.rol === "asistente") ? [{ rol: o.rol, texto: t }] : [];
  });
  const segundos = num(d.segundos);
  return {
    vehiculo: texto(d.vehiculo, 200), combustible: texto(d.combustible, 30), enVivo: d.enVivo === true,
    segundos: segundos !== null ? Math.max(0, Math.min(3600, Math.round(segundos))) : 0,
    codigos: lista(d.codigos, MAX_CODIGOS).map((c) => texto(c, 200)).filter(Boolean),
    sistemas, datos, historial, pregunta,
  };
}

const numeroTexto = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

/** Los datos del momento en texto compacto para la IA. */
export function datosParaIA(p: PeticionChatVivo): string {
  const lineas = [
    `Vehículo: ${p.vehiculo || "no indicado"}${p.combustible ? ` · ${p.combustible}` : ""}`,
    p.enVivo ? `Datos EN VIVO desde el ELM327 (últimos ${p.segundos || "pocos"} segundos).` : "Datos de la última lectura (el auto ya no está transmitiendo).",
    "",
    `Códigos de falla (${p.codigos.length}): ${p.codigos.length ? "" : "ninguno"}`,
    ...p.codigos.map((c) => `- ${c}`),
    "",
    "Estado por sistema (reglas generales con el motor caliente):",
    ...(p.sistemas.length ? p.sistemas.map((s) => `- ${s.sistema}: ${s.estado}. ${s.detalle}`) : ["- sin datos suficientes"]),
    "",
    "Datos (nombre: actual unidad | mín–máx | promedio | tendencia | normal | estado):",
    ...(p.datos.length
      ? p.datos.map((d) => [
          `- ${d.nombre}: ${d.actual} ${d.unidad}`.trimEnd(),
          d.min !== null && d.max !== null ? `${numeroTexto(d.min)}–${numeroTexto(d.max)}` : "",
          d.prom !== null ? `prom ${numeroTexto(d.prom)}` : "",
          d.tendencia,
          d.normal && `normal ${d.normal}`,
          d.estado === "revisar" ? "FUERA DE LO NORMAL" : d.estado === "bien" ? "ok" : "",
        ].filter(Boolean).join(" | "))
      : ["- no hay datos en vivo"]),
  ];
  return lineas.join("\n");
}

/** Limpia la respuesta: sin enlaces ni marcas, con viñetas simples y saltos de línea. */
export function limpiarRespuestaChat(t: string): string {
  return t
    .replace(/【[^】]*】/g, "")
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/<[^>]{0,200}>/g, " ")
    .replace(/\*\*|__|`/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/^[ \t]*[-*•][ \t]+/gm, "• ")
    .replace(/\|/g, " ")
    .replace(/[ \t]+/g, " ")
    .split("\n").map((l) => l.trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_RESPUESTA_CHAT);
}

/** Preguntas rápidas según el combustible. */
export function preguntasRapidas(combustible: string, hayCodigos: boolean): string[] {
  const diesel = /di[eé]sel|petr[oó]leo/i.test(combustible);
  return [
    "¿Cómo está el vehículo ahora?",
    "¿Qué dato está fuera de lo normal y por qué?",
    ...(hayCodigos ? ["¿Qué causa estos códigos y qué reviso primero?"] : []),
    diesel ? "¿Cómo están el turbo y la presión de riel?" : "¿Cómo está la mezcla (ajustes de combustible)?",
    "¿Qué prueba hago ahora con el motor?",
  ];
}

/* Historial de conversaciones: se guarda en este equipo, una por vehículo, y se puede borrar. */
const CLAVE_CHATS = "repar-asistente-chats";
const MAX_CHATS = 15;
const MAX_GUARDADOS = 40;

interface Chats { [vehiculo: string]: { mensajes: MensajeChat[]; hora: number } }

function leerChats(): Chats {
  try {
    const crudo = JSON.parse(localStorage.getItem(CLAVE_CHATS) ?? "{}") as unknown;
    return typeof crudo === "object" && crudo !== null && !Array.isArray(crudo) ? (crudo as Chats) : {};
  } catch {
    return {};
  }
}

function escribirChats(chats: Chats) {
  try {
    // Quedan solo las más recientes.
    const recientes = Object.entries(chats).sort((a, b) => (b[1]?.hora ?? 0) - (a[1]?.hora ?? 0)).slice(0, MAX_CHATS);
    localStorage.setItem(CLAVE_CHATS, JSON.stringify(Object.fromEntries(recientes)));
  } catch {
    // Sin espacio o sin permiso: la conversación queda solo mientras la página esté abierta.
  }
}

/** La conversación guardada de este vehículo (ya revisada). */
export function conversacionGuardada(vehiculo: string): MensajeChat[] {
  const c = leerChats()[vehiculo];
  if (!c || !Array.isArray(c.mensajes)) return [];
  return c.mensajes.flatMap((m): MensajeChat[] => {
    const t = typeof m?.texto === "string" ? m.texto.slice(0, MAX_RESPUESTA_CHAT) : "";
    return t && (m.rol === "tu" || m.rol === "asistente") ? [{ rol: m.rol, texto: t }] : [];
  }).slice(-MAX_GUARDADOS);
}

export function guardarConversacion(vehiculo: string, mensajes: MensajeChat[]) {
  const chats = leerChats();
  if (mensajes.length) chats[vehiculo] = { mensajes: mensajes.slice(-MAX_GUARDADOS), hora: Date.now() };
  else delete chats[vehiculo];
  escribirChats(chats);
}

export function borrarConversacion(vehiculo: string) {
  guardarConversacion(vehiculo, []);
}
