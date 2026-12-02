import { existsSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import type { OfflineTts } from "sherpa-onnx-node";
import { agruparFrases } from "../vozApp";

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
const guardadas = new Map<string, { frecuencia: number; datos: Uint8Array<ArrayBuffer> }>();
/** Pausa entre partes generadas por separado: parecida a la que hace la voz entre frases. */
const PAUSA_ANTES = 0.05;
const PAUSA_DESPUES = 0.15;
/** La voz deja casi medio segundo después de cada punto y se oye cortado. Los silencios más largos que esto se acortan. */
const PAUSA_MAXIMA = 0.2;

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
export function recortarSilencio(muestras: Float32Array, frecuencia: number, antes = 0.08, despues = 0.22): Float32Array {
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
  return muestras.subarray(Math.max(0, desde - Math.floor(frecuencia * antes)), Math.min(muestras.length, hasta + Math.floor(frecuencia * despues)));
}

/** Acorta los silencios largos dentro del sonido. Deja los cortos, como los de las comas, y la mitad del máximo a cada lado. */
export function acortarPausas(muestras: Float32Array, frecuencia: number, maximo = PAUSA_MAXIMA): Float32Array {
  const bloque = Math.max(1, Math.floor(frecuencia * 0.01));
  const mitad = Math.floor((frecuencia * maximo) / 2);
  const tramos: [number, number][] = [];
  let desde = -1;
  for (let i = 0; i < muestras.length; i += bloque) {
    let suma = 0;
    const fin = Math.min(i + bloque, muestras.length);
    for (let k = i; k < fin; k++) suma += muestras[k] ** 2;
    const calla = Math.sqrt(suma / (fin - i)) <= 0.004;
    if (calla && desde < 0) desde = i;
    if (!calla && desde >= 0) {
      if (i - desde > mitad * 2) tramos.push([desde + mitad, i - mitad]);
      desde = -1;
    }
  }
  // Las puntas las maneja recortarSilencio.
  if (!tramos.length) return muestras;
  const quitado = tramos.reduce((n, [a, b]) => n + (b - a), 0);
  const salida = new Float32Array(muestras.length - quitado);
  let leido = 0;
  let escrito = 0;
  for (const [a, b] of tramos) {
    salida.set(muestras.subarray(leido, a), escrito);
    escrito += a - leido;
    leido = b;
  }
  salida.set(muestras.subarray(leido), escrito);
  return salida;
}

/** Sonido sin comprimir, de un canal y 16 bits, con el volumen ya ajustado. */
export function aPcm(muestras: Float32Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(muestras.length * 2);
  const v = new DataView(bytes.buffer);
  for (let i = 0; i < muestras.length; i++) v.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, muestras[i] * AUMENTO)) * 32767), true);
  return bytes;
}

/** Genera una parte. Se hace una a la vez, en orden. Devuelve null si ya no hace falta. */
function generarParte(texto: string, voz: number, signal: AbortSignal): Promise<{ muestras: Float32Array; frecuencia: number } | null> {
  const trabajo = estado.turno.then(async () => {
    if (signal.aborted) return null;
    const modelo = await cargar();
    const { GenerationConfig } = (await import("sherpa-onnx-node")).default;
    const audio = await modelo.generateAsync({
      text: texto, enableExternalBuffer: false,
      generationConfig: new GenerationConfig({ sid: PRIMERA_MASCULINA + voz - 1, speed: 1.05, numSteps: PASOS, extra: { lang: "es" } }),
      onProgress: () => (signal.aborted ? 0 : 1),
    });
    return signal.aborted || !audio.samples.length ? null : { muestras: audio.samples, frecuencia: audio.sampleRate };
  });
  estado.turno = trabajo.catch(() => {});
  return trabajo;
}

export interface VozGenerada {
  frecuencia: number;
  /** El sonido, a medida que está listo. */
  flujo: ReadableStream<Uint8Array>;
}

/**
 * Responde apenas está lista la primera parte y envía las demás por la misma conexión.
 * Así toda la respuesta la genera el mismo servidor, sin cargar la voz otra vez.
 * Devuelve null si ya no hace falta.
 */
export async function generarVoz(texto: string, voz: number, signal: AbortSignal): Promise<VozGenerada | null> {
  const clave = `${voz}|${texto}`;
  const lista = guardadas.get(clave);
  if (lista) return { frecuencia: lista.frecuencia, flujo: new Blob([lista.datos]).stream() };
  const partes = agruparFrases(texto);
  if (!partes.length) return null;
  const preparar = (r: { muestras: Float32Array; frecuencia: number }, i: number) =>
    aPcm(recortarSilencio(acortarPausas(r.muestras, r.frecuencia), r.frecuencia, i === 0 ? 0.04 : PAUSA_ANTES, i === partes.length - 1 ? 0.08 : PAUSA_DESPUES));
  // La primera se espera aquí: si falla, se responde con un error y no con un sonido vacío.
  const primera = await generarParte(partes[0], voz, signal);
  if (!primera) return null;
  const enviadas = [preparar(primera, 0)];
  return {
    frecuencia: primera.frecuencia,
    flujo: new ReadableStream<Uint8Array>({
      async start(control) {
        control.enqueue(enviadas[0]);
        try {
          for (let i = 1; i < partes.length; i++) {
            const parte = await generarParte(partes[i], voz, signal);
            if (!parte) return control.close();
            const pcm = preparar(parte, i);
            enviadas.push(pcm);
            control.enqueue(pcm);
          }
          const datos = new Uint8Array(enviadas.reduce((n, p) => n + p.length, 0));
          let en = 0;
          for (const p of enviadas) {
            datos.set(p, en);
            en += p.length;
          }
          if (guardadas.size >= MAX_GUARDADAS) guardadas.delete(guardadas.keys().next().value!);
          guardadas.set(clave, { frecuencia: primera.frecuencia, datos });
          control.close();
        } catch (e) {
          control.error(e);
        }
      },
    }),
  };
}
