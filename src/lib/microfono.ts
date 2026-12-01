import { create } from "zustand";
import { AUDIOS } from "./protocolo";

/* Graba una frase y se detiene solo cuando la persona deja de hablar, aunque haya ruido. El audio no se guarda. */

const CADA_MS = 100;
const SIN_VOZ_MS = 8_000;
/** Con ruido fuerte puede costar distinguir la voz: se da más tiempo. */
const CON_RUIDO_MS = 12_000;
const MUDO_MS = 4_000;
/** Si nadie responde el permiso o el micrófono no contesta, no se espera para siempre. */
const ABRIR_MS = 20_000;

/** Para un dictado corto. El límite es el último recurso: normalmente termina al dejar de hablar. */
const DICTADO_CORTO = { maxMs: 30_000, silencioMs: 1_600 };
/** Para dictar una nota larga, con pausas para pensar. */
export const DICTADO_LARGO = { maxMs: 120_000, silencioMs: 4_000 };
export type Pausas = typeof DICTADO_LARGO;

/** Un micrófono silenciado entrega ceros, o casi. Uno que funciona siempre capta algo, aunque nadie hable. */
const NIVEL_MUDO = 0.0002;
/** Menos que esto es silencio, aunque el micrófono sea muy sensible. */
const NIVEL_MINIMO = 0.004;
/** Una voz supera al fondo por lo menos tres veces. Un motor parejo no. */
const CONTRASTE = 3;

const ordenados = (valores: number[]) => [...valores].sort((a, b) => a - b);
const percentil = (valores: number[], p: number) => ordenados(valores)[Math.floor((valores.length - 1) * p)] ?? 0;

export type EstadoVoz = "esperando" | "hablando" | "pausa" | "mudo";

/**
 * Detecta cuándo alguien empieza y termina de hablar. Recibe el volumen cada 100 ms.
 * Compara la voz con el ruido de fondo del momento, y descarta los golpes cortos: no duran lo que dura una palabra.
 */
export class DetectorDeVoz {
  private readonly crudo: number[] = [];
  /** Sin los ruidos de hasta 200 ms. Llega con ese mismo retraso. */
  private readonly suave: number[] = [];
  private voz = false;
  /** Tiempo seguido en que no hay nada que se distinga del fondo. */
  private parejo = 0;
  private pausa = 0;

  constructor(private readonly pausas: Pausas = DICTADO_CORTO) {}

  /** Recibe el volumen (de 0 a 1) e indica si hay que detener la grabación. */
  agregar(volumen: number): boolean {
    this.crudo.push(volumen);
    if (this.crudo.length >= 5) this.suave.push(percentil(this.crudo.slice(-5), 0.5));

    // Al hablar siempre hay pausas mínimas entre palabras: lo más bajo de los últimos 10 s es el fondo.
    const fondo = percentil(this.crudo.slice(-100), 0.1);
    const reciente = this.suave.slice(-60);
    const fuerte = Math.max(0, ...reciente);
    if (fuerte >= NIVEL_MINIMO * 1.5 && fuerte >= fondo * CONTRASTE) {
      // Entre el fondo y la voz, sin quedar tan alto que una voz más baja parezca silencio.
      const umbral = Math.max(NIVEL_MINIMO, fuerte * 0.12, Math.min(Math.sqrt(fondo * fuerte), fondo * 4));
      if (reciente.filter((v) => v > umbral).length >= 2) this.voz = true;
      // Se cuenta hacia atrás con el umbral de ahora: al comenzar todavía no se conocía el fondo.
      const ultima = reciente.findLastIndex((v) => v > umbral);
      this.pausa = (reciente.length - 1 - ultima) * CADA_MS;
      this.parejo = 0;
    } else {
      this.parejo += CADA_MS;
    }

    const ms = this.crudo.length * CADA_MS;
    if (ms >= this.pausas.maxMs) return true;
    if (this.voz) return this.pausa >= this.pausas.silencioMs || this.parejo >= Math.max(this.pausas.silencioMs, 3_000);
    if (this.mudo()) return ms >= MUDO_MS;
    return ms >= (this.conRuido() ? CON_RUIDO_MS : SIN_VOZ_MS);
  }

  hayVoz(): boolean {
    return this.voz;
  }

  /** Si la persona tocó para terminar, basta con que haya llegado sonido. Groq decide si son palabras. */
  hayVozAMano(): boolean {
    return this.voz || (this.crudo.length >= 5 && Math.max(...this.crudo) >= NIVEL_MINIMO);
  }

  /** No llega nada de sonido, ni siquiera el del ambiente. */
  mudo(): boolean {
    return this.crudo.length > 0 && Math.max(...this.crudo) < NIVEL_MUDO;
  }

  /** Llega bastante sonido, pero no se distingue una voz. */
  conRuido(): boolean {
    return !this.voz && percentil(this.crudo.slice(-50), 0.5) >= 0.02;
  }

  estado(): EstadoVoz {
    if (this.mudo() && this.crudo.length * CADA_MS >= 1_500) return "mudo";
    if (!this.voz) return "esperando";
    return this.pausa >= 600 || this.parejo >= 600 ? "pausa" : "hablando";
  }
}

// --- Lo que se ve mientras se escucha ---

interface Medidor {
  /** De 0 a 1, para la barra. */
  nivel: number;
  estado: EstadoVoz;
  /** false con el dictado del navegador, que no informa el volumen. */
  activo: boolean;
}
const APAGADO: Medidor = { nivel: 0, estado: "esperando", activo: false };
export const useMedidor = create<Medidor>(() => APAGADO);

/** Las voces bajas también deben verse, así que la escala no es pareja: 0,004 se ve poco y 0,25 llena la barra. */
export const paraBarra = (volumen: number) => Math.min(1, Math.max(0, Math.log10(Math.max(volumen, 0.001) / 0.001) / 2.4));

// --- Grabación ---

function formatoDeAudio(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof AudioContext === "undefined" || !navigator.mediaDevices) return null;
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => t.split(";")[0] in AUDIOS && MediaRecorder.isTypeSupported(t)) ?? null;
}
export const puedeGrabar = () => formatoDeAudio() !== null;

export type FinGrabacion =
  | { audio: Blob }
  /** «nombre» es el micrófono que se usó, para poder revisarlo. */
  | { audio: null; motivo: "cancelada" | "sin_voz" | "ruido" | "mudo"; nombre: string };

export interface Grabacion {
  detener(): void;
  resultado: Promise<FinGrabacion>;
}

/** El micrófono no respondió a tiempo. */
export class MicrofonoLento extends Error {}

/** Si llega tarde, se suelta: no puede quedar encendido sin que nadie lo use. */
function abrirMicrofono(signal: AbortSignal): Promise<MediaStream | null> {
  return new Promise((resolver, rechazar) => {
    let vigente = true;
    const cerrar = () => {
      vigente = false;
      clearTimeout(reloj);
      signal.removeEventListener("abort", cancelar);
    };
    const cancelar = () => {
      cerrar();
      resolver(null);
    };
    const reloj = setTimeout(() => {
      cerrar();
      rechazar(new MicrofonoLento());
    }, ABRIR_MS);
    signal.addEventListener("abort", cancelar);
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(
      (microfono) => {
        if (!vigente) return microfono.getTracks().forEach((t) => t.stop());
        cerrar();
        resolver(microfono);
      },
      (e: unknown) => {
        if (!vigente) return;
        cerrar();
        rechazar(e);
      },
    );
  });
}

/** Devuelve null si se canceló. Puede fallar con NotAllowedError, NotFoundError, NotReadableError o MicrofonoLento. */
export async function grabar(signal: AbortSignal, pausas?: Pausas): Promise<Grabacion | null> {
  const formato = formatoDeAudio();
  if (!formato || signal.aborted) return null;
  const microfono = await abrirMicrofono(signal);
  if (!microfono) return null;
  const pista = microfono.getAudioTracks()[0];
  const soltar = () => microfono.getTracks().forEach((t) => t.stop());

  let audio: AudioContext | null = null;
  try {
    audio = new AudioContext();
    // A veces nunca contesta. Detenido solo entrega ceros, y parecería un micrófono silenciado.
    await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 2_000))]);
    if (signal.aborted) {
      soltar();
      void audio.close().catch(() => {});
      return null;
    }
    if (audio.state !== "running") throw new MicrofonoLento();

    // Solo para medir: deja la zona de la voz y quita retumbes y chirridos. El audio grabado no cambia.
    const graves = new BiquadFilterNode(audio, { type: "highpass", frequency: 150 });
    const agudos = new BiquadFilterNode(audio, { type: "lowpass", frequency: 4000 });
    const analizador = new AnalyserNode(audio, { fftSize: 2048 });
    audio.createMediaStreamSource(microfono).connect(graves).connect(agudos).connect(analizador);
    const onda = new Float32Array(analizador.fftSize);
    const detector = new DetectorDeVoz(pausas);
    const grabadora = new MediaRecorder(microfono, { mimeType: formato, audioBitsPerSecond: 32_000 });
    const partes: Blob[] = [];
    let aMano = false;
    let cancelada = false;

    const detener = () => {
      if (grabadora.state !== "inactive") grabadora.stop();
    };
    const cancelar = () => {
      cancelada = true;
      detener();
    };
    const resultado = new Promise<FinGrabacion>((resolver, rechazar) => {
      const reloj = setInterval(() => {
        analizador.getFloatTimeDomainData(onda);
        const volumen = Math.sqrt(onda.reduce((s, v) => s + v * v, 0) / onda.length);
        const terminar = detector.agregar(volumen);
        useMedidor.setState({ nivel: paraBarra(volumen), estado: detector.estado(), activo: true });
        if (terminar) detener();
      }, CADA_MS);
      const cerrar = () => {
        clearInterval(reloj);
        signal.removeEventListener("abort", cancelar);
        useMedidor.setState(APAGADO);
        soltar();
        void audio?.close().catch(() => {});
      };
      grabadora.ondataavailable = (e) => {
        if (e.data.size) partes.push(e.data);
      };
      grabadora.onerror = () => {
        cerrar();
        rechazar(new Error("No se pudo grabar."));
      };
      grabadora.onstop = () => {
        cerrar();
        const nombre = pista?.label ?? "";
        if (cancelada) return resolver({ audio: null, motivo: "cancelada", nombre });
        if ((aMano ? detector.hayVozAMano() : detector.hayVoz()) && partes.length) return resolver({ audio: new Blob(partes, { type: formato.split(";")[0] }) });
        resolver({ audio: null, motivo: detector.mudo() ? "mudo" : detector.conRuido() ? "ruido" : "sin_voz", nombre });
      };
    });
    signal.addEventListener("abort", cancelar);
    // Si se desconecta el micrófono, se usa lo que alcanzó a grabarse.
    pista?.addEventListener("ended", detener);
    grabadora.start();
    if (signal.aborted) cancelar();
    return {
      resultado,
      detener: () => {
        aMano = true;
        detener();
      },
    };
  } catch (e) {
    soltar();
    void audio?.close().catch(() => {});
    throw e;
  }
}
