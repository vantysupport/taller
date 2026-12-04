import type { Contexto } from "./acciones";
import { direccionSegura, limpiarPregunta, MAX_FUENTES, MAX_PREGUNTA, type Fuente } from "./fuentes";
import { ESTADOS, ESTADOS_TRABAJO, TIPOS_VEHICULO, type EstadoOrden, type EstadoTrabajo, type TipoVehiculo } from "./tipos";

/*
 * Lo que el navegador y el servidor se envían sobre la IA.
 * Ninguno confía en el otro ni en la IA: todo se valida al recibirlo.
 */

export const MAX_TEXTO = 2000;
export const MAX_AUDIO = 4 * 1024 * 1024;
export const MAX_FOTO = 3 * 1024 * 1024;
export const MAX_TRABAJOS = 30;

/** Formatos que graban los navegadores y la extensión con que se envían a Groq. */
export const AUDIOS: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav" };

export type ErrorIA = "sin_clave" | "no_disponible" | "origen" | "sesion" | "limite" | "tamano" | "entrada" | "clave" | "tiempo" | "servicio";

/** Lo que se puede preguntar sobre los datos del taller. La IA solo elige el tema: la respuesta la escribe la app. */
export const TEMAS = [
  "ultimo_recibido", "ultimo_terminado", "recibidos", "terminados", "en_taller", "cobros", "ultimo_cobro", "deudas", "cuenta", "gastos", "ultimo_gasto", "ganancia",
  "trabajos", "notas", "historial", "cliente", "clientes", "vehiculo", "tiempo", "etapa", "resumen", "otro",
] as const;
export type Tema = (typeof TEMAS)[number];

/** No incluye clientes, teléfonos, patentes, montos, la etapa ni otras órdenes. */
export interface ContextoIA {
  pantalla: Contexto["pantalla"];
  orden: { vehiculo: string; motivo: string; trabajos: { n: number; titulo: string; estado: EstadoTrabajo }[] } | null;
}

export interface PeticionIA {
  texto: string;
  contexto: ContextoIA;
}

export const CAMPOS_FICHA = ["nombre", "telefono", "marca", "modelo", "anio", "placa", "vin", "color", "km", "combustible", "transmision", "motor", "motivo"] as const;
export type CampoFicha = (typeof CAMPOS_FICHA)[number];

/** Todo campo vacío significa «no se dijo». No hay forma de pedir que se guarde, borre o cancele una orden. */
export interface SalidaIA {
  respuesta: string;
  /** Qué dato del taller se pregunta y, si se nombró, sobre quién. */
  consulta: { tema: Tema | ""; sobre: string };
  ficha: Record<CampoFicha, string> & { tipo: TipoVehiculo | "" };
  trabajos: { titulo: string; detalle: string; urgente: boolean }[];
  hechos: number[];
  en_proceso: number[];
  estado_orden: Exclude<EstadoOrden, "cancelado"> | "";
  diagnostico: string;
  nota: string;
  buscar: string;
  /** Lo que se pregunta sobre algo que no está en los datos del taller. */
  internet: string;
}

/** No incluye datos del taller. */
export interface PeticionPregunta {
  pregunta: string;
  /** false: se responde sin buscar. */
  internet: boolean;
}

export interface RespuestaPregunta {
  respuesta: string;
  /** Solo las páginas que se abrieron. Vacío si no se buscó. */
  fuentes: Fuente[];
}

/** Lo que se ve en una foto. Todo campo vacío significa «no se ve con claridad». `marca` y `modelo` son solo lo que se lee en el vehículo. */
export interface LecturaFoto {
  placa: string;
  vin: string;
  marca: string;
  modelo: string;
  color: string;
  km: string;
  /** La carrocería que se ve. */
  tipo: TipoVehiculo | "";
  /** A qué vehículos se parece por su forma, del más al menos probable. Siempre se pregunta antes de usarlos. */
  probables: { marca: string; modelo: string; tipo: TipoVehiculo | "" }[];
  danos: string[];
}

export interface VisitaResumen {
  fecha: string;
  diagnostico: string;
  terminados: string[];
  notas: string[];
}

/** Solo lo que ya ocurrió. No incluye lo pendiente, el motivo ni los datos del cliente. */
export interface PeticionResumen {
  actual: VisitaResumen | null;
  anteriores: VisitaResumen[];
}

export interface TextoResumen {
  actual: string;
  anteriores: string;
}

type Objeto = Record<string, unknown>;
const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
const unoDe = <T extends string>(x: unknown, lista: readonly T[]): T | "" => (lista.includes(x as T) ? (x as T) : "");

export function contextoParaIA(c: Contexto): ContextoIA {
  return {
    pantalla: c.pantalla,
    orden: c.orden && {
      vehiculo: c.orden.vehiculo,
      motivo: (c.orden.motivo ?? "").slice(0, 300),
      trabajos: c.orden.trabajos.slice(0, MAX_TRABAJOS).map((t, i) => ({ n: i + 1, titulo: t.titulo.slice(0, 120), estado: t.estado })),
    },
  };
}

export function leerPeticion(x: unknown): PeticionIA | null {
  if (!esObjeto(x) || typeof x.texto !== "string" || x.texto.length > MAX_TEXTO || !x.texto.trim() || !esObjeto(x.contexto)) return null;
  const pantalla = unoDe(x.contexto.pantalla, ["ficha", "orden", "otra"] as const);
  if (!pantalla) return null;
  const o = x.contexto.orden;
  if (o !== null && (!esObjeto(o) || !Array.isArray(o.trabajos) || o.trabajos.length > MAX_TRABAJOS)) return null;
  return {
    texto: x.texto.trim(),
    contexto: {
      pantalla,
      orden: o && {
        vehiculo: texto(o.vehiculo, 120),
        motivo: texto(o.motivo, 300),
        trabajos: (o.trabajos as unknown[]).filter(esObjeto).map((t, i) => ({
          n: i + 1,
          titulo: texto(t.titulo, 120),
          estado: unoDe(t.estado, ESTADOS_TRABAJO) || "pendiente",
        })),
      },
    },
  };
}

const numeros = (x: unknown) =>
  Array.isArray(x) ? [...new Set(x.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= MAX_TRABAJOS))] : [];

export function leerSalida(x: unknown): SalidaIA | null {
  if (!esObjeto(x) || !esObjeto(x.ficha) || !Array.isArray(x.trabajos)) return null;
  const ficha = x.ficha;
  return {
    respuesta: texto(x.respuesta, 700),
    consulta: esObjeto(x.consulta) ? { tema: unoDe(x.consulta.tema, TEMAS), sobre: texto(x.consulta.sobre, 80) } : { tema: "", sobre: "" },
    ficha: {
      ...(Object.fromEntries(CAMPOS_FICHA.map((c) => [c, texto(ficha[c], c === "motivo" ? 500 : 80)])) as Record<CampoFicha, string>),
      tipo: unoDe(ficha.tipo, TIPOS_VEHICULO),
    },
    trabajos: x.trabajos
      .filter(esObjeto)
      .slice(0, 15)
      .map((t) => ({ titulo: texto(t.titulo, 160), detalle: texto(t.detalle, 300), urgente: t.urgente === true })),
    hechos: numeros(x.hechos),
    en_proceso: numeros(x.en_proceso),
    estado_orden: unoDe(x.estado_orden, ESTADOS),
    diagnostico: texto(x.diagnostico, 800),
    nota: texto(x.nota, 800),
    buscar: texto(x.buscar, 80),
    internet: texto(x.internet, MAX_PREGUNTA),
  };
}

export function leerPeticionPregunta(x: unknown): PeticionPregunta | null {
  if (!esObjeto(x) || typeof x.pregunta !== "string" || x.pregunta.length > MAX_PREGUNTA || typeof x.internet !== "boolean") return null;
  const pregunta = limpiarPregunta(x.pregunta);
  return pregunta.length >= 3 ? { pregunta, internet: x.internet } : null;
}

export function leerRespuestaPregunta(x: unknown): RespuestaPregunta | null {
  if (!esObjeto(x)) return null;
  const respuesta = texto(x.respuesta, 2000);
  const fuentes = (Array.isArray(x.fuentes) ? x.fuentes : []).filter(esObjeto).flatMap((f) => {
    const url = direccionSegura(f.url);
    return url ? [{ titulo: texto(f.titulo, 120) || url, url }] : [];
  });
  return respuesta ? { respuesta, fuentes: fuentes.slice(0, MAX_FUENTES) } : null;
}

export function leerPeticionResumen(x: unknown): PeticionResumen | null {
  if (!esObjeto(x) || !Array.isArray(x.anteriores) || x.anteriores.length > 10 || !x.anteriores.every(esObjeto)) return null;
  if (x.actual !== null && !esObjeto(x.actual)) return null;
  if (!x.actual && !x.anteriores.length) return null;
  const lista = (l: unknown) => (Array.isArray(l) ? l.slice(0, 20).map((t) => texto(t, 450)).filter(Boolean) : []);
  const visita = (v: Objeto): VisitaResumen => ({ fecha: texto(v.fecha, 10), diagnostico: texto(v.diagnostico, 400), terminados: lista(v.terminados), notas: lista(v.notas) });
  return { actual: x.actual && visita(x.actual), anteriores: (x.anteriores as Objeto[]).map(visita) };
}

export function leerTextoResumen(x: unknown): TextoResumen | null {
  if (!esObjeto(x)) return null;
  const t = { actual: texto(x.actual, 900), anteriores: texto(x.anteriores, 900) };
  return t.actual || t.anteriores ? t : null;
}

/** Una foto no siempre muestra qué lado del vehículo es, y la IA se confunde con eso. */
const SIN_LADO = /\s+(?:(?:del?|al)\s+)?(?:lado\s+)?(?:izquierd|derech)[oa]s?\b/gi;

export function leerFoto(x: unknown): LecturaFoto | null {
  if (!esObjeto(x)) return null;
  const leer = (o: Objeto, c: string) => {
    const valor = typeof o[c] === "number" ? String(o[c]) : texto(o[c], 60);
    return /^(?:null|none|n\/a|no (?:se ve|visible|legible|aplica)|desconocid[oa]|-+)$/i.test(valor) ? "" : valor;
  };
  const campo = (c: string) => leer(x, c);
  const probables = (Array.isArray(x.probables) ? x.probables : [])
    .filter(esObjeto)
    .map((p) => ({ marca: leer(p, "marca"), modelo: leer(p, "modelo"), tipo: unoDe(p.tipo, TIPOS_VEHICULO) }))
    .filter((p) => p.marca)
    .slice(0, 3);
  const danos = Array.isArray(x.danos) ? x.danos.map((d) => texto(d, 120).replace(SIN_LADO, "").trim()).filter((d) => d.length > 3) : [];
  return {
    placa: campo("placa"), vin: campo("vin"), marca: campo("marca"), modelo: campo("modelo"), color: campo("color"), km: campo("km"),
    tipo: unoDe(x.tipo, TIPOS_VEHICULO), probables,
    danos: [...new Set(danos)].slice(0, 5),
  };
}
