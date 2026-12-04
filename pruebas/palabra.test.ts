import { afterEach, describe, expect, it, vi } from "vitest";
import type { Fabrica, Reconocedor } from "../src/lib/escuchar";
import { buscarLlamada, vigilar } from "../src/lib/palabra";

describe("llamar al asistente con «Oye taller»", () => {
  it("reconoce la llamada y separa lo que se pidió", () => {
    expect(buscarLlamada("Oye taller")).toBe("");
    expect(buscarLlamada("oye taller, ¿cuánto cobré hoy?")).toBe("¿cuánto cobré hoy?");
    expect(buscarLlamada("Hoy taller cuánto me deben")).toBe("Cuánto me deben");
    expect(buscarLlamada("hey taller")).toBe("");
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
