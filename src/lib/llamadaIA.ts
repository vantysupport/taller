import { apoyoListo, SinApoyo, transcribirConIA } from "./apoyo";

/*
 * Escucha la llamada con el micrófono de la app, para los navegadores cuyo reconocimiento de voz falla (Edge).
 * Separa las frases cortas por las pausas y solo esas se envían a la IA para ver si dicen «Oye taller».
 * Una conversación larga no se envía.
 */

/** Groq transcribe mejor a 16 kHz, y así el archivo pesa poco. */
const TASA = 16_000;
/** Se guarda un poco antes de que empiece la voz, para no cortar la primera sílaba. */
const ANTES_S = 0.45;
const DESPUES_S = 0.25;
/** Pausa que cierra una frase. */
const PAUSA_S = 0.7;
const MIN_VOZ_S = 0.3;
/** «Oye taller, ¿cuánto cobré hoy?» cabe holgado. Lo más largo es conversación y no se envía. */
const MAX_FRASE_S = 6;
const GUARDA_S = 10;
/** Para no gastar la cuota de la IA, que también usa el asistente: 15 por minuto en el servidor. */
const POR_MINUTO = 5;
const NIVEL_MINIMO = 0.004;
const CONTRASTE = 3;

/** Convierte las muestras a 16 kHz y las empaqueta como WAV de 16 bits. */
export function aWav(muestras: Float32Array, tasa: number): Blob {
  const paso = tasa / TASA;
  const largo = Math.floor(muestras.length / paso);
  const datos = new DataView(new ArrayBuffer(44 + largo * 2));
  const texto = (en: number, t: string) => [...t].forEach((c, i) => datos.setUint8(en + i, c.charCodeAt(0)));
  texto(0, "RIFF");
  datos.setUint32(4, 36 + largo * 2, true);
  texto(8, "WAVE");
  texto(12, "fmt ");
  datos.setUint32(16, 16, true);
  datos.setUint16(20, 1, true);
  datos.setUint16(22, 1, true);
  datos.setUint32(24, TASA, true);
  datos.setUint32(28, TASA * 2, true);
  datos.setUint16(32, 2, true);
  datos.setUint16(34, 16, true);
  texto(36, "data");
  datos.setUint32(40, largo * 2, true);
  for (let i = 0; i < largo; i++) {
    // Promedio de las muestras que caen en cada una nueva: evita chirridos al bajar la tasa.
    const desde = Math.floor(i * paso);
    const hasta = Math.max(desde + 1, Math.floor((i + 1) * paso));
    let suma = 0;
    for (let j = desde; j < hasta; j++) suma += muestras[j] ?? 0;
    const v = Math.max(-1, Math.min(1, suma / (hasta - desde)));
    datos.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([datos.buffer], { type: "audio/wav" });
}

const percentil = (valores: number[], p: number) => [...valores].sort((a, b) => a - b)[Math.floor((valores.length - 1) * p)] ?? 0;

export interface Frase {
  /** En muestras desde que empezó a escuchar. */
  desde: number;
  hasta: number;
}

/**
 * Separa las frases por las pausas. Recibe el volumen de cada trozo de audio y devuelve la frase que terminó, si hay una.
 * Las frases muy largas se descartan.
 */
export class Separador {
  private niveles: number[] = [];
  private seguidos = 0;
  private frase: { desde: number; ultimaVoz: number; larga: boolean } | null = null;
  constructor(private readonly tasa: number) {}

  agregar(volumen: number, fin: number, largo: number): Frase | null {
    this.niveles.push(volumen);
    if (this.niveles.length > (GUARDA_S * this.tasa) / largo) this.niveles.shift();
    const fondo = percentil(this.niveles, 0.1);
    const voz = volumen > Math.max(NIVEL_MINIMO, fondo * CONTRASTE);
    const inicio = fin - largo;
    if (!this.frase) {
      this.seguidos = voz ? this.seguidos + 1 : 0;
      // Dos trozos seguidos: un golpe suelto no es una palabra.
      if (this.seguidos >= 2) this.frase = { desde: inicio - largo, ultimaVoz: fin, larga: false };
      return null;
    }
    if (voz) this.frase.ultimaVoz = fin;
    if (fin - this.frase.desde > MAX_FRASE_S * this.tasa) this.frase.larga = true;
    if (fin - this.frase.ultimaVoz < PAUSA_S * this.tasa) return null;
    const { desde, ultimaVoz, larga } = this.frase;
    this.frase = null;
    this.seguidos = 0;
    if (larga || ultimaVoz - desde < MIN_VOZ_S * this.tasa) return null;
    return { desde: Math.max(0, desde - ANTES_S * this.tasa), hasta: ultimaVoz + DESPUES_S * this.tasa };
  }
}

export interface OpcionesIA {
  /** Lo que se oyó, para mostrarlo. Devuelve true si era la llamada y hay que dejar de escuchar. */
  alOir: (texto: string) => boolean;
  alCambiar: (atenta: boolean) => void;
  alFallar: (mensaje: string) => void;
}

const FALLAS_MICROFONO: Record<string, string> = {
  NotAllowedError: "El micrófono está bloqueado. Permítelo en el candado de la barra de direcciones y vuelve a encender «Oye taller».",
  NotFoundError: "No encontré un micrófono. Conéctalo y vuelve a encender «Oye taller».",
  NotReadableError: "Otra aplicación está usando el micrófono. Ciérrala y vuelve a encender «Oye taller».",
};

export const puedeEscucharConIA = () =>
  typeof window !== "undefined" && typeof AudioContext !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && apoyoListo("voz");

/** Devuelve la función para dejar de escuchar. */
export function vigilarConIA({ alOir, alCambiar, alFallar }: OpcionesIA): () => void {
  let parado = false;
  let soltar = () => {};
  const parar = () => {
    if (parado) return;
    parado = true;
    soltar();
    alCambiar(false);
  };

  void (async () => {
    let microfono: MediaStream;
    try {
      microfono = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      if (parado) return;
      parar();
      alFallar(FALLAS_MICROFONO[e instanceof DOMException ? e.name : ""] ?? "No pude abrir el micrófono. Vuelve a encender «Oye taller».");
      return;
    }
    if (parado) return microfono.getTracks().forEach((t) => t.stop());
    const audio = new AudioContext();
    const control = new AbortController();
    soltar = () => {
      control.abort();
      microfono.getTracks().forEach((t) => t.stop());
      void audio.close().catch(() => {});
    };
    await audio.resume().catch(() => {});
    const tasa = audio.sampleRate;
    const fuente = audio.createMediaStreamSource(microfono);
    // Canal 1: el audio tal cual, para enviarlo. Canal 2: solo la zona de la voz, para medir.
    const juntar = new ChannelMergerNode(audio, { numberOfInputs: 2 });
    fuente.connect(juntar, 0, 0);
    fuente.connect(new BiquadFilterNode(audio, { type: "highpass", frequency: 150 })).connect(new BiquadFilterNode(audio, { type: "lowpass", frequency: 4000 })).connect(juntar, 0, 1);
    const LARGO = 4096;
    const proceso = audio.createScriptProcessor(LARGO, 2, 1);
    // Sin salida conectada, el navegador no entrega el audio. Va en silencio.
    juntar.connect(proceso).connect(new GainNode(audio, { gain: 0 })).connect(audio.destination);

    const separador = new Separador(tasa);
    const guardado: { desde: number; datos: Float32Array }[] = [];
    let total = 0;
    const envios: number[] = [];
    let enviando = false;
    let pausaHasta = 0;

    const recortar = ({ desde, hasta }: Frase) => {
      const salida = new Float32Array(Math.max(0, Math.round(hasta - desde)));
      for (const trozo of guardado) {
        const a = Math.max(desde, trozo.desde);
        const b = Math.min(hasta, trozo.desde + trozo.datos.length);
        if (a < b) salida.set(trozo.datos.subarray(a - trozo.desde, b - trozo.desde), a - desde);
      }
      return salida;
    };
    const revisar = async (frase: Frase) => {
      const ahora = Date.now();
      while (envios.length && ahora - envios[0] > 60_000) envios.shift();
      if (enviando || ahora < pausaHasta || envios.length >= POR_MINUTO || !apoyoListo("voz")) return;
      enviando = true;
      envios.push(ahora);
      try {
        const texto = await transcribirConIA(aWav(recortar(frase), tasa), control.signal);
        if (!parado && texto && alOir(texto)) parar();
      } catch (e) {
        // Si la IA está ocupada o sin internet, se espera un rato y se sigue escuchando.
        if (!parado) pausaHasta = Date.now() + (e instanceof SinApoyo && e.codigo === "limite" ? 60_000 : 10_000);
      } finally {
        enviando = false;
      }
    };

    proceso.onaudioprocess = (e) => {
      if (parado) return;
      const crudo = new Float32Array(e.inputBuffer.getChannelData(0));
      const medido = e.inputBuffer.getChannelData(1);
      guardado.push({ desde: total, datos: crudo });
      total += crudo.length;
      while (guardado.length && total - guardado[0].desde > GUARDA_S * tasa) guardado.shift();
      let suma = 0;
      for (const v of medido) suma += v * v;
      const frase = separador.agregar(Math.sqrt(suma / medido.length), total, crudo.length);
      if (frase) void revisar(frase);
    };
    alCambiar(true);
  })();

  return parar;
}
