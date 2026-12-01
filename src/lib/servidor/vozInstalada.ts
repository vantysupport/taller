import { existsSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import type { OfflineTts } from "sherpa-onnx-node";

/*
 * Voz instalada en la app. Se genera en este servidor: no usa internet ni servicios externos, y no depende del navegador.
 * Modelo: Supertonic 3 (OpenRAIL-M). Se debe indicar que es una voz generada por IA.
 */

const CARPETA = join(/* turbopackIgnore: true */ process.cwd(), "modelos", "voz");
const ruta = (archivo: string) => join(/* turbopackIgnore: true */ CARPETA, archivo);
const ARCHIVOS = {
  durationPredictor: "duration_predictor.int8.onnx",
  textEncoder: "text_encoder.int8.onnx",
  vectorEstimator: "vector_estimator.int8.onnx",
  vocoder: "vocoder.int8.onnx",
  ttsJson: "tts.json",
  unicodeIndexer: "unicode_indexer.bin",
  voiceStyle: "voice.bin",
};
/** Las primeras cinco voces del modelo son femeninas. Las masculinas vienen después. */
const PRIMERA_MASCULINA = 5;
/** Estas voces salen bajas. Con este aumento no se distorsionan, y además se limita el máximo. */
const AUMENTO = 1.8;

/** En las pruebas, usar más núcleos la hizo más lenta. */
const NUCLEOS = Math.min(2, availableParallelism());
/** Con 6 se entendieron las cinco voces y demora menos que con 8. */
const PASOS = 6;
/** Las preguntas del ingreso se repiten: quedan en la memoria hasta reiniciar el servidor. */
const MAX_GUARDADAS = 80;
const guardadas = new Map<string, Uint8Array<ArrayBuffer>>();

export const vozInstalada = () => Object.values(ARCHIVOS).every((a) => existsSync(ruta(a)));

// Se guarda aquí para no cargar otra vez el modelo al cambiar el código durante el desarrollo.
const global = globalThis as typeof globalThis & { __vozRepar?: { modelo: Promise<OfflineTts> | null; turno: Promise<unknown> } };
const estado = (global.__vozRepar ??= { modelo: null, turno: Promise.resolve() });

function cargar(): Promise<OfflineTts> {
  estado.modelo ??= (async () => {
    const { OfflineTts } = (await import("sherpa-onnx-node")).default;
    return OfflineTts.createAsync({
      model: { supertonic: Object.fromEntries(Object.entries(ARCHIVOS).map(([k, a]) => [k, ruta(a)])), debug: false, numThreads: NUCLEOS, provider: "cpu" },
      maxNumSentences: 1,
    });
  })().catch((e: unknown) => {
    // Si falla, se intenta otra vez con la próxima frase.
    estado.modelo = null;
    throw e;
  });
  return estado.modelo;
}

/** Por qué no se puede usar la voz: faltan sus archivos, o su programa no arranca en este servidor. */
export type EstadoVoz = "lista" | "archivos" | "programa";

export async function revisarVoz(): Promise<EstadoVoz> {
  if (!vozInstalada()) return "archivos";
  try {
    await import("sherpa-onnx-node");
    return "lista";
  } catch (e) {
    // No incluye datos de nadie: solo por qué no arrancó.
    console.error("La voz instalada no arrancó:", e instanceof Error ? e.message.slice(0, 500) : "error desconocido");
    return "programa";
  }
}

/** Deja la voz lista antes de la primera pregunta. La primera frase siempre demora más, así que se genera una corta que no suena. */
export async function prepararVoz(): Promise<void> {
  if (estado.modelo) return;
  await generarVoz("Hola.", 1, new AbortController().signal).catch((e: unknown) => {
    console.error("No se pudo preparar la voz:", e instanceof Error ? e.message.slice(0, 500) : "error desconocido");
  });
}

/** Cada frase trae cerca de medio segundo de silencio en cada punta. Deja solo una pausa corta. */
export function recortarSilencio(muestras: Float32Array, frecuencia: number): Float32Array {
  const bloque = Math.max(1, Math.floor(frecuencia * 0.01));
  const suena = (en: number) => {
    let suma = 0;
    const fin = Math.min(en + bloque, muestras.length);
    for (let i = en; i < fin; i++) suma += muestras[i] ** 2;
    return Math.sqrt(suma / Math.max(1, fin - en)) > 0.004;
  };
  let desde = 0;
  while (desde < muestras.length && !suena(desde)) desde += bloque;
  if (desde >= muestras.length) return muestras;
  let hasta = muestras.length;
  while (hasta > desde && !suena(Math.max(0, hasta - bloque))) hasta -= bloque;
  // Conserva un margen, para no cortar las consonantes suaves.
  return muestras.subarray(Math.max(0, desde - Math.floor(frecuencia * 0.08)), Math.min(muestras.length, hasta + Math.floor(frecuencia * 0.22)));
}

/** Sonido sin comprimir, de un canal y 16 bits. */
export function aWav(muestras: Float32Array, frecuencia: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + muestras.length * 2);
  const v = new DataView(bytes.buffer);
  const texto = (en: number, t: string) => [...t].forEach((c, i) => v.setUint8(en + i, c.charCodeAt(0)));
  texto(0, "RIFF");
  v.setUint32(4, 36 + muestras.length * 2, true);
  texto(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, frecuencia, true);
  v.setUint32(28, frecuencia * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  texto(36, "data");
  v.setUint32(40, muestras.length * 2, true);
  for (let i = 0; i < muestras.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, muestras[i] * AUMENTO)) * 32767), true);
  return bytes;
}

/** Genera una frase a la vez, en orden. Devuelve null si ya no hace falta. */
export function generarVoz(texto: string, voz: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer> | null> {
  const clave = `${voz}|${texto}`;
  const lista = guardadas.get(clave);
  if (lista) return Promise.resolve(lista);
  const trabajo = estado.turno.then(async () => {
    if (signal.aborted) return null;
    const modelo = await cargar();
    const { GenerationConfig } = (await import("sherpa-onnx-node")).default;
    const audio = await modelo.generateAsync({
      text: texto, enableExternalBuffer: false,
      generationConfig: new GenerationConfig({ sid: PRIMERA_MASCULINA + voz - 1, speed: 1.05, numSteps: PASOS, extra: { lang: "es" } }),
      onProgress: () => (signal.aborted ? 0 : 1),
    });
    if (signal.aborted || !audio.samples.length) return null;
    const sonido = aWav(recortarSilencio(audio.samples, audio.sampleRate), audio.sampleRate);
    if (guardadas.size >= MAX_GUARDADAS) guardadas.delete(guardadas.keys().next().value!);
    guardadas.set(clave, sonido);
    return sonido;
  });
  estado.turno = trabajo.catch(() => {});
  return trabajo;
}
