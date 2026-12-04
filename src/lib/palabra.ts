import { create } from "zustand";
import { fabricaDeVoz, type Reconocedor } from "./escuchar";

/*
 * Llamar al asistente con la voz, sin tocar nada: «Oye taller» o «Oye taller, ¿cuánto cobré hoy?».
 * Usa el reconocimiento de voz del navegador. Solo funciona con la app abierta en la pantalla.
 */

export const PALABRA = "Oye taller";

/** El reconocimiento a veces escribe «hoy taller» u «oiga taller». «Taller» solo no basta: se dice todo el día. */
const LLAMADA = /(?:^|[^\p{L}\d])(?:oye|oie|olle|hoye|hoy|oiga|oigan|hey|ey|ei|hola|ok|okey|okay)[\s,.;:!¡¿?-]+taller(?![\p{L}\d])/giu;

/** Lo que se pidió después de la última llamada. null si no se llamó al asistente. */
export function buscarLlamada(texto: string): string | null {
  let fin = -1;
  for (const m of texto.matchAll(LLAMADA)) fin = (m.index ?? 0) + m[0].length;
  if (fin < 0) return null;
  const resto = texto.slice(fin).replace(/^[\s,.;:!?¡-]+/, "").trim();
  return resto && resto.charAt(0).toUpperCase() + resto.slice(1);
}

// --- Ajuste guardado en este navegador ---

const CLAVE = "palabra-asistente";

interface EstadoPalabra {
  /** La persona la encendió en este navegador. */
  activa: boolean;
  /** El micrófono está atento a la palabra ahora mismo. */
  atenta: boolean;
  /** Por qué no se puede escuchar. Se muestra tal cual. */
  falla: string;
}
export const usePalabra = create<EstadoPalabra>(() => ({ activa: false, atenta: false, falla: "" }));

export const puedeLlamar = () => typeof window !== "undefined" && fabricaDeVoz() !== null;

export function cargarPalabra() {
  try {
    usePalabra.setState({ activa: localStorage.getItem(CLAVE) === "1" && puedeLlamar() });
  } catch {
    // Sin almacenamiento, queda apagada.
  }
}

export function activarPalabra(activa: boolean) {
  usePalabra.setState({ activa, falla: "" });
  try {
    if (activa) localStorage.setItem(CLAVE, "1");
    else localStorage.removeItem(CLAVE);
  } catch {
    // Dura hasta cerrar la página.
  }
}

// --- Escuchar la palabra ---

const FALLAS: Record<string, string> = {
  "not-allowed": "El micrófono está bloqueado. Permítelo en el candado de la barra de direcciones y vuelve a encender «Oye taller».",
  "service-not-allowed": "Este navegador no deja escuchar la palabra. Usa Chrome o Edge.",
  "audio-capture": "No encontré un micrófono. Conéctalo y vuelve a encender «Oye taller».",
};

/** Después de oír la llamada, se espera un momento por si sigue el pedido. */
const PEDIDO_MS = 1_800;
/** Si el pedido ya terminó de oírse, basta una pausa corta. */
const FINAL_MS = 400;

interface Vigilancia {
  /** «resto» es lo que se pidió junto con la llamada, o vacío. */
  alLlamar: (resto: string) => void;
  alCambiar: (atenta: boolean) => void;
  alFallar: (mensaje: string) => void;
}

/**
 * Escucha sin parar hasta oír la llamada. El navegador corta la escucha cada cierto rato: se vuelve a empezar sola.
 * Devuelve la función para dejar de escuchar.
 */
export function vigilar({ alLlamar, alCambiar, alFallar }: Vigilancia, Fabrica = fabricaDeVoz()): () => void {
  if (!Fabrica) {
    alFallar("Este navegador no deja escuchar la palabra. Usa Chrome o Edge.");
    return () => {};
  }
  let parado = false;
  let r: Reconocedor | null = null;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let espera = 300;
  let desde = 0;
  /** Desde qué resultado se oyó la llamada, y lo pedido hasta ahora. */
  let llamada: { indice: number; resto: string } | null = null;

  const soltar = () => {
    if (!r) return;
    const viejo = r;
    r = null;
    viejo.onresult = viejo.onerror = viejo.onend = null;
    try {
      viejo.abort();
    } catch {
      // Ya estaba detenido.
    }
  };
  const parar = () => {
    parado = true;
    clearTimeout(reloj);
    soltar();
    alCambiar(false);
  };
  const atender = () => {
    if (parado || !llamada) return;
    const resto = llamada.resto;
    parar();
    alLlamar(resto);
  };

  const empezar = () => {
    if (parado) return;
    const nuevo = new Fabrica();
    r = nuevo;
    nuevo.lang = "es-CL";
    nuevo.continuous = true;
    nuevo.interimResults = true;
    llamada = null;
    desde = Date.now();
    nuevo.onresult = (e) => {
      const { results } = e;
      const texto = (de: number) => Array.from({ length: results.length - de }, (_, i) => results[de + i][0].transcript).join(" ");
      if (!llamada) {
        // La llamada puede quedar repartida entre dos resultados.
        const inicio = Math.max(0, e.resultIndex - 1);
        const resto = buscarLlamada(texto(inicio));
        if (resto === null) return;
        llamada = { indice: inicio, resto };
      } else {
        llamada.resto = buscarLlamada(texto(llamada.indice)) ?? llamada.resto;
      }
      const terminado = results[results.length - 1].isFinal;
      clearTimeout(reloj);
      reloj = setTimeout(atender, terminado ? FINAL_MS : PEDIDO_MS);
    };
    nuevo.onerror = (e) => {
      const falla = FALLAS[e.error];
      if (!falla) return;
      parar();
      alFallar(falla);
    };
    nuevo.onend = () => {
      if (r !== nuevo || parado) return;
      r = null;
      // Se alcanzó a oír la llamada: no se pierde.
      if (llamada) return atender();
      alCambiar(false);
      // Si se corta enseguida una y otra vez (sin internet, por ejemplo), se espera más antes de volver a intentar.
      espera = Date.now() - desde < 3_000 ? Math.min(espera * 2, 30_000) : 300;
      reloj = setTimeout(empezar, espera);
    };
    try {
      nuevo.start();
      alCambiar(true);
    } catch {
      r = null;
      reloj = setTimeout(empezar, (espera = Math.min(espera * 2, 30_000)));
    }
  };

  empezar();
  return parar;
}

/** Un «ding» corto para saber que el asistente escuchó la llamada. */
export function sonarLlamada() {
  try {
    const audio = new AudioContext();
    const ahora = audio.currentTime;
    const volumen = new GainNode(audio, { gain: 0 });
    volumen.connect(audio.destination);
    volumen.gain.linearRampToValueAtTime(0.18, ahora + 0.02);
    volumen.gain.exponentialRampToValueAtTime(0.001, ahora + 0.35);
    [880, 1320].forEach((frecuencia, i) => {
      const tono = new OscillatorNode(audio, { type: "sine", frequency: frecuencia });
      tono.connect(volumen);
      tono.start(ahora + i * 0.09);
      tono.stop(ahora + 0.36);
    });
    setTimeout(() => void audio.close().catch(() => {}), 600);
  } catch {
    // Sin sonido: igual se ve que el asistente se abrió.
  }
}
