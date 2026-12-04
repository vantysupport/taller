import { afterEach, describe, expect, it, vi } from "vitest";
import type { Fabrica, Reconocedor } from "../src/lib/escuchar";
import { aWav, Separador } from "../src/lib/llamadaIA";
import { buscarLlamada, vigilar } from "../src/lib/palabra";

describe("llamar al asistente con «Oye taller»", () => {
  it("reconoce la llamada y separa lo que se pidió", () => {
    expect(buscarLlamada("Oye taller")).toBe("");
    expect(buscarLlamada("oye taller, ¿cuánto cobré hoy?")).toBe("¿Cuánto cobré hoy?");
    expect(buscarLlamada("Hoy taller cuánto me deben")).toBe("Cuánto me deben");
    expect(buscarLlamada("hey taller")).toBe("");
    expect(buscarLlamada("Oye, Taylor. ¿Quién me debe?")).toBe("¿Quién me debe?");
    expect(buscarLlamada("oyé tallé")).toBe("");
    expect(buscarLlamada("Oye, taller")).toBe("");
    // Vale la última llamada.
    expect(buscarLlamada("oye taller no oye taller busca BBCL 45")).toBe("Busca BBCL 45");
  });

  it("no se activa con conversaciones del taller", () => {
    expect(buscarLlamada("el taller está cerrado")).toBeNull();
    expect(buscarLlamada("oye, pásame la llave")).toBeNull();
    expect(buscarLlamada("oye el taller quedó sucio")).toBeNull();
    expect(buscarLlamada("Oye tallarines")).toBeNull();
    expect(buscarLlamada("")).toBeNull();
  });
});

type Resultado = { transcript: string; isFinal: boolean };
class Falso implements Reconocedor {
  static ultimo: Falso | null = null;
  static creados = 0;
  lang = "";
  continuous = false;
  interimResults = false;
  activo = false;
  resultados: Resultado[] = [];
  onresult: Reconocedor["onresult"] = null;
  onerror: Reconocedor["onerror"] = null;
  onend: Reconocedor["onend"] = null;
  constructor() {
    Falso.ultimo = this;
    Falso.creados++;
  }
  start() {
    this.activo = true;
  }
  stop() {
    this.activo = false;
  }
  abort() {
    this.activo = false;
  }
  oir(transcript: string, isFinal: boolean, nuevo = true) {
    if (nuevo || !this.resultados.length) this.resultados.push({ transcript, isFinal });
    else this.resultados[this.resultados.length - 1] = { transcript, isFinal };
    const results = this.resultados.map((r) => Object.assign([{ transcript: r.transcript }], { isFinal: r.isFinal }));
    this.onresult?.({ resultIndex: this.resultados.length - 1, results });
  }
}

afterEach(() => {
  vi.useRealTimers();
  Falso.ultimo = null;
  Falso.creados = 0;
});

describe("escuchar la llamada", () => {
  const empezar = () => {
    const alLlamar = vi.fn();
    const alFallar = vi.fn();
    const parar = vigilar({ alLlamar, alFallar, alCambiar: () => {} }, Falso as unknown as Fabrica);
    return { alLlamar, alFallar, parar, r: Falso.ultimo! };
  };

  it("espera el pedido que sigue a la llamada y lo entrega completo", () => {
    vi.useFakeTimers();
    const { alLlamar, r } = empezar();
    expect(r.lang).toBe("es-CL");
    r.oir("la camioneta está lista", true);
    r.oir("oye taller", false);
    vi.advanceTimersByTime(1_000);
    expect(alLlamar).not.toHaveBeenCalled();
    r.oir("oye taller cuánto cobré", false, false);
    r.oir("oye taller cuánto cobré hoy", true, false);
    vi.advanceTimersByTime(500);
    expect(alLlamar).toHaveBeenCalledWith("Cuánto cobré hoy");
    expect(r.activo).toBe(false);
  });

  it("solo la llamada abre el asistente para escuchar", () => {
    vi.useFakeTimers();
    const { alLlamar } = empezar();
    Falso.ultimo!.oir("oye taller", false);
    vi.advanceTimersByTime(2_000);
    expect(alLlamar).toHaveBeenCalledWith("");
  });

  it("vuelve a escuchar cuando el navegador corta, y se detiene si el micrófono está bloqueado", () => {
    vi.useFakeTimers();
    const { alFallar, alLlamar, parar } = empezar();
    vi.advanceTimersByTime(5_000);
    Falso.ultimo!.onend?.();
    vi.advanceTimersByTime(400);
    expect(Falso.creados).toBe(2);
    Falso.ultimo!.onerror?.({ error: "not-allowed" });
    expect(alFallar).toHaveBeenCalledWith(expect.stringContaining("bloqueado"));
    vi.advanceTimersByTime(60_000);
    expect(Falso.creados).toBe(2);
    expect(alLlamar).not.toHaveBeenCalled();
    parar();
  });
});

describe("escuchar la llamada con la IA", () => {
  const TASA = 48_000;
  const TROZO = 4096;
  /** Volumen de cada trozo: silencio, voz y silencio. Devuelve las frases que se separaron. */
  const separar = (tramos: [number, number][]) => {
    const s = new Separador(TASA);
    const frases = [];
    let total = 0;
    for (const [volumen, segundos] of tramos) {
      for (let i = 0; i < Math.round((segundos * TASA) / TROZO); i++) {
        total += TROZO;
        const f = s.agregar(volumen, total, TROZO);
        if (f) frases.push({ ...f, segundos: (f.hasta - f.desde) / TASA });
      }
    }
    return frases;
  };

  it("separa una frase corta entre pausas, con un poco antes para no cortar la primera sílaba", () => {
    const [f, ...resto] = separar([[0.001, 3], [0.05, 1.2], [0.001, 2]]);
    expect(resto).toEqual([]);
    expect(f.segundos).toBeGreaterThan(1.5);
    expect(f.segundos).toBeLessThan(2.3);
  });

  it("no envía conversaciones largas ni golpes sueltos", () => {
    expect(separar([[0.001, 3], [0.05, 9], [0.001, 2]])).toEqual([]);
    expect(separar([[0.001, 3], [0.05, 0.08], [0.001, 2]])).toEqual([]);
    // Un ruido parejo, como un compresor, no es voz.
    expect(separar([[0.03, 15]])).toEqual([]);
  });

  it("arma un WAV de 16 kHz que la IA puede leer", async () => {
    const wav = aWav(new Float32Array(TASA).fill(0.5), TASA);
    expect(wav.type).toBe("audio/wav");
    const datos = new DataView(await wav.arrayBuffer());
    expect(datos.getUint32(24, true)).toBe(16_000);
    expect(wav.size).toBe(44 + 16_000 * 2);
    expect(datos.getInt16(44, true)).toBe(Math.floor(0.5 * 0x7fff));
  });
});

describe("cuando el reconocimiento del navegador falla (Edge)", () => {
  it("tras dos cortes por la red sin oír nada, avisa para cambiar a la IA y deja de reintentar", () => {
    vi.useFakeTimers();
    const alCaer = vi.fn();
    vigilar({ alLlamar: () => {}, alFallar: () => {}, alCambiar: () => {}, alCaer }, Falso as unknown as Fabrica);
    Falso.ultimo!.onerror?.({ error: "network" });
    Falso.ultimo!.onend?.();
    vi.advanceTimersByTime(1_000);
    expect(alCaer).not.toHaveBeenCalled();
    Falso.ultimo!.onerror?.({ error: "network" });
    expect(alCaer).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60_000);
    expect(Falso.creados).toBe(2);
  });
});
