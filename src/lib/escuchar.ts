import { create } from "zustand";
import { apoyoListo, motivoSinApoyo, SinApoyo, transcribirConIA } from "./apoyo";
import { DICTADO_LARGO, grabar, MicrofonoLento, puedeGrabar, type FinGrabacion } from "./microfono";

/* Escucha una frase y la devuelve como texto, con la IA o con el reconocimiento del navegador. */

// El reconocimiento de voz aún no está en los tipos estándar de TypeScript.
export interface Reconocedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
export type Fabrica = new () => Reconocedor;

export function fabricaDeVoz(): Fabrica | null {
  const w = window as unknown as { SpeechRecognition?: Fabrica; webkitSpeechRecognition?: Fabrica };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const puedeEscuchar = (conIA: boolean) => fabricaDeVoz() !== null || (conIA && puedeGrabar());

const ERRORES: Record<string, string> = {
  "not-allowed": "El micrófono está bloqueado. Permítelo en el candado de la barra de direcciones.",
  "service-not-allowed": "Este navegador no permite dictar aquí. Usa Chrome o Edge, o escribe abajo.",
  "audio-capture": "No encontré un micrófono. Conéctalo o revisa la configuración de sonido.",
  ocupado: "Otra aplicación puede estar usando el micrófono. Ciérrala e inténtalo otra vez.",
  lento: "El micrófono no respondió. Si el navegador pregunta, toca «Permitir». Después inténtalo otra vez.",
  network: "El dictado necesita conexión a internet. Puedes escribir abajo.",
};
export const SIN_VOZ = "No te escuché bien. Acércate al micrófono e inténtalo otra vez.";

const SIN_AUDIO = {
  ruido: () => "Hay mucho ruido y no distingo tu voz. Acércate al micrófono. También puedes tocar el botón al terminar de hablar.",
  mudo: (nombre: string) => `No llega sonido del micrófono${nombre ? ` «${nombre}»` : ""}. Revisa que no esté silenciado y que sea el elegido en el sonido de tu equipo y en el navegador.`,
};

/** El mensaje se puede mostrar tal cual. */
export class FallaEscucha extends Error {}

export type FaseEscucha = "abriendo" | "escuchando" | "transcribiendo";
interface Opciones {
  signal: AbortSignal;
  alCambiar: (fase: FaseEscucha) => void;
  alParcial: (texto: string) => void;
  /** Entrega la función para terminar de escuchar antes de que haya silencio. */
  alEmpezar: (detener: () => void) => void;
  /** Permite pausas y frases más largas. */
  largo?: boolean;
}

async function escucharConIA({ signal, alCambiar, alEmpezar, largo: dictadoLargo }: Opciones): Promise<string> {
  let fin: FinGrabacion;
  alCambiar("abriendo");
  try {
    const grabacion = await grabar(signal, dictadoLargo ? DICTADO_LARGO : undefined);
    if (!grabacion) return "";
    alEmpezar(grabacion.detener);
    alCambiar("escuchando");
    fin = await grabacion.resultado;
  } catch (e) {
    if (signal.aborted) return "";
    const nombre = e instanceof DOMException ? e.name : "";
    const clave = e instanceof MicrofonoLento ? "lento" : nombre === "NotAllowedError" ? "not-allowed" : nombre === "NotFoundError" ? "audio-capture" : nombre === "NotReadableError" ? "ocupado" : "";
    throw new FallaEscucha(ERRORES[clave] ?? "No pude abrir el micrófono. Inténtalo otra vez.");
  }
  if (signal.aborted) return "";
  if (!fin.audio) {
    if (fin.motivo === "mudo" || fin.motivo === "ruido") throw new FallaEscucha(SIN_AUDIO[fin.motivo](fin.nombre));
    return "";
  }
  alCambiar("transcribiendo");
  try {
    return (await transcribirConIA(fin.audio, signal)).trim();
  } catch (e) {
    if (signal.aborted) return "";
    const largo = e instanceof SinApoyo && e.codigo === "tamano";
    const seguir = fabricaDeVoz() ? "Toca el micrófono y repítelo: usaré el dictado del navegador." : "Escríbelo abajo.";
    throw new FallaEscucha(`${motivoSinApoyo(e)} ${largo ? "Dicta una frase más corta." : seguir}`);
  }
}

/** El reconocimiento del navegador a veces no avisa que terminó. */
const BASICO = { sinVozMs: 10_000, cierreMs: 2_500 };

function escucharBasico({ signal, alCambiar, alParcial, alEmpezar, largo }: Opciones): Promise<string> {
  const Fabrica = fabricaDeVoz();
  if (!Fabrica) return Promise.reject(new FallaEscucha("La IA no está disponible ahora y este navegador no permite dictar. Escribe abajo."));
  return new Promise((resolver, rechazar) => {
    const r = new Fabrica();
    r.lang = "es-CL";
    r.continuous = largo === true;
    r.interimResults = true;
    let final = "";
    let falla: FallaEscucha | null = null;
    let listo = false;
    let parcial = "";
    const pausas = largo ? { silencioMs: 4_500, maxMs: 120_000 } : { silencioMs: 2_500, maxMs: 30_000 };
    let reloj: ReturnType<typeof setTimeout>;
    let cierre: ReturnType<typeof setTimeout> | undefined;
    const terminar = () => {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      clearTimeout(limite);
      clearTimeout(cierre);
      signal.removeEventListener("abort", cancelar);
      if (!signal.aborted) alParcial("");
      // Al cancelar, lo dictado a medias no se usa.
      if (falla && !signal.aborted) rechazar(falla);
      else resolver(signal.aborted ? "" : (final + parcial).trim());
    };
    const detener = () => {
      if (listo || cierre) return;
      // Si no confirma que se detuvo, se apaga igual con lo que se alcanzó a entender.
      cierre = setTimeout(() => {
        terminar();
        r.abort();
      }, BASICO.cierreMs);
      r.stop();
    };
    const cancelar = () => {
      r.abort();
      terminar();
    };
    const esperar = (ms: number) => {
      clearTimeout(reloj);
      reloj = setTimeout(detener, ms);
    };
    const limite = setTimeout(detener, pausas.maxMs);
    r.onresult = (e) => {
      let provisional = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const tramo = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += `${tramo} `;
        else provisional += tramo;
      }
      if (listo || signal.aborted) return;
      parcial = provisional;
      alParcial(final + provisional);
      esperar(pausas.silencioMs);
    };
    r.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") falla = new FallaEscucha(ERRORES[e.error] ?? "No pude escuchar. Inténtalo otra vez.");
    };
    r.onend = terminar;
    signal.addEventListener("abort", cancelar);
    try {
      r.start();
      alEmpezar(detener);
      esperar(BASICO.sinVozMs);
      alCambiar("escuchando");
    } catch {
      falla = new FallaEscucha("No pude abrir el micrófono. Inténtalo otra vez.");
      terminar();
    }
  });
}

/** Cuántas escuchas hay en curso. Mientras haya una, no se espera la palabra para llamar al asistente. */
export const useMicrofono = create<{ enUso: number }>(() => ({ enUso: 0 }));

/** Devuelve un texto vacío si no se oyó nada o se canceló. Puede fallar con FallaEscucha. */
export function escuchar(opciones: Opciones): Promise<string> {
  if (opciones.signal.aborted) return Promise.resolve("");
  useMicrofono.setState((s) => ({ enUso: s.enUso + 1 }));
  const escucha = apoyoListo("voz") && puedeGrabar() ? escucharConIA(opciones) : escucharBasico(opciones);
  return escucha.finally(() => useMicrofono.setState((s) => ({ enUso: s.enUso - 1 })));
}
