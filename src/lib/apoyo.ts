import { create } from "zustand";
import type { PeticionChatVivo } from "./asistenteVivo";
import { leerInfoVin, type InfoVin } from "@/lib/vin";
import { leerProcedimiento, type PeticionFuncion, type ProcedimientoFuncion } from "./funciones";
import type { Contexto } from "./acciones";
import { contextoParaIA, leerFoto, leerRespuestaPregunta, leerSalida, leerTextoResumen, MAX_AUDIO, MAX_FOTO, MAX_TEXTO, type ErrorIA, type LecturaFoto, type PeticionResumen, type RespuestaPregunta, type SalidaIA, type TextoResumen } from "./protocolo";
import { leerAnalisis, leerLectura, MAX_TEXTO_INFORME, type AnalisisEscaner, type LecturaEscaner, type PeticionAnalisis } from "./escaner";
import { supabase } from "./repo";

/* IA de apoyo, del lado del navegador. Aquí nunca hay claves: todo pasa por el servidor de la app. */

const PREFERENCIA = "repar-mecanic-ia";
const PREFERENCIA_INTERNET = "repar-mecanic-internet";

interface Apoyo {
  /** null mientras se consulta al servidor. */
  disponible: boolean | null;
  activa: boolean;
  /** Si puede buscar en internet. */
  internet: boolean;
}

export const useApoyo = create<Apoyo>(() => ({ disponible: null, activa: true, internet: true }));

export async function consultarApoyo() {
  let activa = true;
  let internet = true;
  try {
    activa = localStorage.getItem(PREFERENCIA) !== "no";
    internet = localStorage.getItem(PREFERENCIA_INTERNET) !== "no";
  } catch {
    // Sin almacenamiento se usa el valor inicial.
  }
  useApoyo.setState({ activa, internet });
  try {
    const r = await fetch("/api/ia", { cache: "no-store" });
    const datos = r.ok ? ((await r.json()) as { disponible?: unknown }) : null;
    useApoyo.setState({ disponible: datos?.disponible === true });
  } catch {
    useApoyo.setState({ disponible: false });
  }
}

export function activarApoyo(activa: boolean) {
  useApoyo.setState({ activa });
  try {
    localStorage.setItem(PREFERENCIA, activa ? "si" : "no");
  } catch {
    // Solo se mantiene hasta cerrar la página.
  }
}

export function permitirInternet(internet: boolean) {
  useApoyo.setState({ internet });
  try {
    localStorage.setItem(PREFERENCIA_INTERNET, internet ? "si" : "no");
  } catch {
    // Solo se mantiene hasta cerrar la página.
  }
}

// Cada uso tiene su propio límite en Groq, así que cada uno se pausa por su cuenta.
type Servicio = "ia" | "voz" | "foto" | "resumen" | "pregunta" | "escaner" | "vin";
const pausas: Record<Servicio, number> = { ia: 0, voz: 0, foto: 0, resumen: 0, pregunta: 0, escaner: 0, vin: 0 };

export function apoyoListo(servicio: Servicio): boolean {
  const { disponible, activa } = useApoyo.getState();
  return disponible === true && activa && Date.now() >= pausas[servicio];
}

export class SinApoyo extends Error {
  constructor(readonly codigo: ErrorIA | "red" | "cancelado") {
    super(codigo);
  }
}

const MOTIVOS: Partial<Record<SinApoyo["codigo"], string>> = {
  limite: "La IA llegó a su límite de uso por ahora.",
  clave: "Groq no aceptó la clave. Revísala en el servidor.",
  sesion: "Vuelve a iniciar sesión para usar la IA.",
  tiempo: "La IA tardó demasiado.",
  tamano: "El archivo es muy grande.",
  red: "No hay conexión con la IA.",
};
export const motivoSinApoyo = (e: unknown) => (e instanceof SinApoyo && MOTIVOS[e.codigo]) || "La IA no respondió.";

async function pedir(servicio: Servicio, tipo: string, body: BodyInit, signal: AbortSignal): Promise<unknown> {
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  const limite = AbortSignal.any([signal, AbortSignal.timeout(servicio === "escaner" ? 65_000 : servicio === "pregunta" ? 38_000 : 25_000)]);
  const cancelado = () => new SinApoyo(signal.aborted ? "cancelado" : limite.aborted ? "tiempo" : "red");
  let r: Response;
  try {
    r = await fetch(`/api/${servicio}`, {
      method: "POST", body, signal: limite, cache: "no-store",
      headers: { "Content-Type": tipo, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    const falla = cancelado();
    if (falla.codigo !== "cancelado") pausas[servicio] = Date.now() + 30_000;
    throw falla;
  }
  const datos = (await r.json().catch(() => null)) as { error?: ErrorIA } | null;
  if (signal.aborted) throw new SinApoyo("cancelado");
  if (r.ok && datos) return datos;

  const codigo = datos?.error ?? "servicio";
  // Un error del propio dictado (por ejemplo, muy largo) no obliga a pausar la IA.
  if (codigo !== "tamano" && codigo !== "entrada") {
    const espera = Number(r.headers.get("retry-after"));
    const segundos = espera > 0 ? Math.min(espera, 3600) : codigo === "clave" || codigo === "sesion" ? 300 : 30;
    pausas[servicio] = Date.now() + segundos * 1000;
  }
  throw new SinApoyo(codigo);
}

export async function entenderConIA(texto: string, contexto: Contexto, signal: AbortSignal): Promise<SalidaIA> {
  if (texto.length > MAX_TEXTO) throw new SinApoyo("entrada");
  const salida = leerSalida(await pedir("ia", "application/json", JSON.stringify({ texto, contexto: contextoParaIA(contexto) }), signal));
  if (!salida) throw new SinApoyo("servicio");
  return salida;
}

/** La pregunta ya viene sin los datos personales que se reconocen. */
export async function preguntarConIA(pregunta: string, signal: AbortSignal): Promise<RespuestaPregunta> {
  const r = leerRespuestaPregunta(await pedir("pregunta", "application/json", JSON.stringify({ pregunta, internet: useApoyo.getState().internet }), signal));
  if (!r) throw new SinApoyo("servicio");
  return r;
}

/** Devuelve un texto vacío si no se entendió nada. */
export async function transcribirConIA(audio: Blob, signal: AbortSignal): Promise<string> {
  if (audio.size > MAX_AUDIO) throw new SinApoyo("tamano");
  const datos = (await pedir("voz", audio.type.split(";")[0], audio, signal)) as { texto?: unknown };
  return typeof datos.texto === "string" ? datos.texto : "";
}

/** La foto ya viene reducida y sin los datos ocultos del archivo. */
export async function mirarFotoConIA(jpg: Blob, signal: AbortSignal): Promise<LecturaFoto> {
  if (jpg.size > MAX_FOTO) throw new SinApoyo("tamano");
  const lectura = leerFoto(await pedir("foto", "image/jpeg", jpg, signal));
  if (!lectura) throw new SinApoyo("servicio");
  return lectura;
}

/** Una captura o foto de la pantalla del escáner, ya reducida. */
export async function leerCapturaConIA(jpg: Blob, signal: AbortSignal): Promise<LecturaEscaner> {
  if (jpg.size > MAX_FOTO) throw new SinApoyo("tamano");
  const lectura = leerLectura(await pedir("escaner", "image/jpeg", jpg, signal));
  if (!lectura) throw new SinApoyo("servicio");
  return lectura;
}

/** El texto de un informe en PDF. */
export async function leerInformeConIA(texto: string, signal: AbortSignal): Promise<LecturaEscaner> {
  if (texto.length > MAX_TEXTO_INFORME) throw new SinApoyo("tamano");
  const lectura = leerLectura(await pedir("escaner", "application/json", JSON.stringify({ texto }), signal));
  if (!lectura) throw new SinApoyo("servicio");
  return lectura;
}

export async function analizarConIA(peticion: Omit<PeticionAnalisis, "internet">, signal: AbortSignal): Promise<AnalisisEscaner> {
  const analisis = leerAnalisis(await pedir("escaner", "application/json", JSON.stringify({ analizar: { ...peticion, internet: useApoyo.getState().internet } }), signal));
  if (!analisis) throw new SinApoyo("servicio");
  return analisis;
}

/** El modelo por el VIN (base NHTSA). No usa la IA. */
export async function buscarVin(vin: string, signal: AbortSignal): Promise<InfoVin> {
  return leerInfoVin(await pedir("vin", "application/json", JSON.stringify({ vin }), signal));
}

/** Una pregunta al asistente del escáner con los datos del momento. */
export async function conversarConIA(peticion: PeticionChatVivo, signal: AbortSignal): Promise<{ respuesta: string; chatgpt: boolean }> {
  const datos = (await pedir("escaner", "application/json", JSON.stringify({ conversar: peticion }), signal)) as { respuesta?: unknown; motor?: unknown };
  if (typeof datos.respuesta !== "string" || !datos.respuesta.trim()) throw new SinApoyo("servicio");
  return { respuesta: datos.respuesta, chatgpt: datos.motor === "chatgpt" };
}

export async function funcionConIA(peticion: PeticionFuncion, signal: AbortSignal): Promise<ProcedimientoFuncion> {
  const p = leerProcedimiento(await pedir("escaner", "application/json", JSON.stringify({ funcion: peticion }), signal));
  if (!p) throw new SinApoyo("servicio");
  return p;
}

export async function resumirConIA(peticion: PeticionResumen, signal: AbortSignal): Promise<TextoResumen> {
  const texto = leerTextoResumen(await pedir("resumen", "application/json", JSON.stringify(peticion), signal));
  if (!texto) throw new SinApoyo("servicio");
  return texto;
}
