import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { escuchar, FallaEscucha } from "../src/lib/escuchar";
import { DetectorDeVoz, DICTADO_LARGO, paraBarra, type Pausas } from "../src/lib/microfono";

/** Siempre los mismos números, para que la prueba no cambie sola. */
let semilla = 7;
const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
const tramo = (segundos: number, volumen: (i: number) => number) => Array.from({ length: Math.round(segundos * 10) }, (_, i) => volumen(i));
/** Las palabras suben y bajan, con una pausa mínima cada 0,7 s. */
const habla = (v: number, fondo = 0) => (i: number) => Math.max(fondo, i % 7 === 6 ? v * 0.15 : v * (0.6 + azar() * 0.8));
const quieto = (v: number) => () => v * (0.9 + azar() * 0.2);
const variable = (desde: number, hasta: number) => () => desde + azar() * (hasta - desde);

function simular(volumenes: number[], pausas?: Pausas) {
  const d = new DetectorDeVoz(pausas);
  const fin = volumenes.findIndex((v) => d.agregar(v));
  return { segundos: fin < 0 ? null : (fin + 1) / 10, d };
}
/** Espera 1 s, habla 3 s y sigue el mismo fondo por más de un minuto. */
const conFondo = (fondo: (i: number) => number, voz: number) => simular([...tramo(1, fondo), ...tramo(3, (i) => Math.max(fondo(i), habla(voz)(i))), ...tramo(70, fondo)]);

beforeEach(() => {
  semilla = 7;
});

describe("se apaga solo al dejar de hablar", () => {
  it.each<[string, (i: number) => number, number]>([
    ["en silencio", quieto(0.003), 0.12],
    ["con voz baja", quieto(0.0008), 0.015],
    ["con el ruido filtrado casi a cero", (i) => (i % 9 === 0 ? 0.006 : 0.0003), 0.12],
    ["con ruido parejo", quieto(0.03), 0.2],
    ["con ruido que sube y baja", variable(0.01, 0.05), 0.2],
    ["con un golpe cada 1,5 s", (i) => (i % 15 === 14 ? 0.12 : 0.004), 0.15],
    ["con golpes fuertes de 0,2 s", (i) => (i % 12 >= 10 ? 0.6 : 0.005), 0.15],
    ["con un motor fuerte", variable(0.085, 0.095), 0.45],
  ])("%s", (_, fondo, voz) => {
    const { segundos, d } = conFondo(fondo, voz);
    expect(d.hayVoz()).toBe(true);
    // Habla hasta los 4 s.
    expect(segundos).toBeGreaterThanOrEqual(5);
    expect(segundos).toBeLessThanOrEqual(7);
  });

  it("también si empieza un motor cuando ya terminó de hablar", () => {
    const { segundos } = simular([...tramo(1, quieto(0.004)), ...tramo(3, habla(0.15)), ...tramo(0.5, quieto(0.004)), ...tramo(60, quieto(0.12))]);
    expect(segundos).toBeLessThan(20);
  });

  it("con ruido que parece voz, no pasa de 30 segundos", () => {
    expect(simular(tramo(90, habla(0.2))).segundos).toBe(30);
  });
});

describe("no corta antes de tiempo", () => {
  it("espera las pausas para pensar", () => {
    const pausa = tramo(1.2, quieto(0.004));
    const { segundos } = simular([...tramo(1, quieto(0.004)), ...tramo(2, habla(0.15)), ...pausa, ...tramo(2, habla(0.12)), ...pausa, ...tramo(1, habla(0.15)), ...tramo(10, quieto(0.004))]);
    expect(segundos).toBeGreaterThanOrEqual(9.4);
    expect(segundos).toBeLessThan(11.5);
  });

  it("sigue aunque la voz baje", () => {
    const { segundos } = simular([...tramo(1, quieto(0.006)), ...tramo(2, habla(0.3)), ...tramo(4, habla(0.09)), ...tramo(10, quieto(0.006))]);
    expect(segundos).toBeGreaterThanOrEqual(8);
    expect(segundos).toBeLessThan(10);
  });

  it("escucha desde la primera palabra, aunque hable largo y de inmediato", () => {
    const { segundos, d } = simular([...tramo(20, habla(0.15)), ...tramo(10, quieto(0.003))]);
    expect(d.hayVoz()).toBe(true);
    expect(segundos).toBeGreaterThanOrEqual(21);
    expect(segundos).toBeLessThan(23);
  });

  it("escucha respuestas cortas, como «sí»", () => {
    for (const fondo of [quieto(0.003), quieto(0.02)]) {
      const { segundos, d } = simular([...tramo(1, fondo), ...tramo(0.4, () => 0.15), ...tramo(10, fondo)]);
      expect(d.hayVoz()).toBe(true);
      expect(segundos).toBeLessThan(4);
    }
  });

  it("las notas permiten pausas más largas", () => {
    const nota = [...tramo(1, quieto(0.004)), ...tramo(2, habla(0.15)), ...tramo(3.4, quieto(0.004)), ...tramo(2, habla(0.15)), ...tramo(10, quieto(0.004))];
    expect(simular(nota, DICTADO_LARGO).segundos).toBeGreaterThan(12);
  });
});

describe("cuando no hay una voz", () => {
  it("se apaga y dice por qué", () => {
    const silencio = simular(tramo(30, quieto(0.003)));
    expect([silencio.segundos, silencio.d.hayVoz(), silencio.d.mudo(), silencio.d.conRuido()]).toEqual([8, false, false, false]);
    const mudo = simular(tramo(30, () => 0));
    expect([mudo.segundos, mudo.d.mudo(), mudo.d.estado(), mudo.d.hayVozAMano()]).toEqual([4, true, "mudo", false]);
    const motor = simular(tramo(30, quieto(0.09)));
    expect([motor.segundos, motor.d.hayVoz(), motor.d.conRuido()]).toEqual([12, false, true]);
  });

  it("un golpe solo no es una voz", () => {
    expect(simular([...tramo(2, quieto(0.003)), 0.7, 0.5, ...tramo(20, quieto(0.003))]).d.hayVoz()).toBe(false);
  });

  it("si se toca para terminar, se envía lo que llegó", () => {
    const { d } = simular(tramo(1, quieto(0.09)));
    expect([d.hayVoz(), d.hayVozAMano()]).toEqual([false, true]);
  });

  it("la barra se mueve también con una voz baja", () => {
    expect([paraBarra(0), paraBarra(0.5)]).toEqual([0, 1]);
    expect(paraBarra(0.01)).toBeGreaterThan(0.3);
  });
});

describe("dictado del navegador", () => {
  class Reconocedor {
    static ultimo: Reconocedor;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    start = vi.fn();
    stop = vi.fn();
    abort = vi.fn();
    constructor() {
      Reconocedor.ultimo = this;
    }
    decir(texto: string, isFinal: boolean) {
      this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: texto }], { isFinal })] });
    }
  }
  const empezar = (control = new AbortController()) => {
    const texto = escuchar({ signal: control.signal, alCambiar: () => {}, alParcial: () => {}, alEmpezar: () => {} });
    return { texto, r: Reconocedor.ultimo, control };
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { SpeechRecognition: Reconocedor });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("se apaga aunque el navegador nunca avise", async () => {
    const { texto, r } = empezar();
    vi.advanceTimersByTime(10_000);
    expect(r.stop).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_500);
    expect(await texto).toBe("");
    expect(r.abort).toHaveBeenCalledTimes(1);
  });

  it("termina tras una pausa y conserva lo que alcanzó a entender", async () => {
    const { texto, r } = empezar();
    vi.advanceTimersByTime(9_000);
    r.decir("cambiar pas", false);
    vi.advanceTimersByTime(2_000);
    r.decir("cambiar pastillas", false);
    vi.advanceTimersByTime(2_400);
    expect(r.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(r.stop).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_500);
    expect(await texto).toBe("cambiar pastillas");
  });

  it("no repite el texto provisional cuando llega el definitivo", async () => {
    const { texto, r } = empezar();
    r.decir("cambiar batería", false);
    r.decir("Cambiar batería", true);
    r.onend?.();
    expect(await texto).toBe("Cambiar batería");
  });

  it("al cancelar se apaga enseguida y no usa lo dictado", async () => {
    const { texto, r, control } = empezar();
    r.decir("algo", false);
    control.abort();
    expect(await texto).toBe("");
    expect(r.abort).toHaveBeenCalled();
  });

  it("explica si el micrófono está bloqueado", async () => {
    const { texto, r } = empezar();
    r.onerror?.({ error: "not-allowed" });
    r.onend?.();
    await expect(texto).rejects.toThrow(FallaEscucha);
  });
});
