import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callar, hablar, nombreVoz, ordenarVoces, textoHablado, vocesHumanas, vozParaHablar } from "../src/lib/voz";

const voz = (name: string, lang: string, localService = false) => ({ name, lang, localService, voiceURI: name });

describe("voz del asistente", () => {
  const lorenzo = voz("Microsoft Lorenzo Online (Natural) - Spanish (Chile)", "es-CL");
  const jorge = voz("Microsoft Jorge Online (Natural) - Spanish (Mexico)", "es-MX");
  const pablo = voz("Microsoft Pablo - Spanish (Spain)", "es-ES", true);
  const catalina = voz("Microsoft Catalina Online (Natural) - Spanish (Chile)", "es-CL");
  const dalia = voz("Microsoft Dalia Online (Natural) - Spanish (Mexico)", "es-MX");
  const elvira = voz("Microsoft Elvira Online (Natural) - Spanish (Spain)", "es-ES");
  const google = voz("Google español", "es-ES");
  const sabina = voz("Microsoft Sabina - Spanish (Mexico)", "es-MX", true);
  const ingles = voz("Microsoft Aria Online (Natural) - English (United States)", "en-US");

  it("prefiere voces naturales, primero la chilena, y descarta otros idiomas", () => {
    expect(ordenarVoces([sabina, ingles, google, elvira, dalia, catalina])).toEqual([catalina, dalia, elvira, google, sabina]);
  });

  it("elige primero la voz masculina natural chilena y luego las demás masculinas", () => {
    expect(ordenarVoces([catalina, google, pablo, jorge, sabina, lorenzo])).toEqual([lorenzo, jorge, pablo, catalina, google, sabina]);
  });

  it("nunca usa una voz robótica, aunque haya quedado guardada", () => {
    const raul = voz("Microsoft Raul - Spanish (Mexico)", "es-MX", true);
    expect(vozParaHablar([raul, sabina, google])).toBeNull();
    expect(vozParaHablar([raul, catalina, lorenzo])).toBe(lorenzo);
    expect(vozParaHablar([raul, catalina])).toBe(catalina);
    expect(vozParaHablar([raul, sabina, catalina, lorenzo], raul.voiceURI)).toBe(lorenzo);
    expect(vozParaHablar([raul, sabina], raul.voiceURI)).toBeNull();
    expect(vocesHumanas([raul, sabina, google, pablo, jorge, lorenzo])).toEqual([lorenzo, jorge]);
    // Una voz natural elegida a mano sí se respeta.
    expect(vozParaHablar([lorenzo, jorge], jorge.voiceURI)).toBe(jorge);
    expect(vozParaHablar([raul, lorenzo], "una-voz-que-ya-no-existe")).toBe(lorenzo);
  });

  it("nunca usa la voz de Google, aunque haya quedado guardada", () => {
    const googleUS = voz("Google español de Estados Unidos", "es-US");
    expect(vozParaHablar([sabina, google, googleUS], googleUS.voiceURI)).toBeNull();
    expect(vozParaHablar([google, googleUS, lorenzo], googleUS.voiceURI)).toBe(lorenzo);
    expect(vocesHumanas([google, googleUS])).toEqual([]);
  });

  it("convierte el texto en una frase fluida", () => {
    expect(textoHablado("Faltan 3 trabajos: Cambiar pastillas; Revisar batería; Revisar frenos.")).toBe(
      "Faltan 3 trabajos: Cambiar pastillas, Revisar batería y Revisar frenos.",
    );
    expect(textoHablado("Aquí está: Pastillas de freno (adelante, ×2).")).toBe("Aquí está: Pastillas de freno, adelante, 2 unidades.");
    expect(textoHablado("Aquí está: Compresor de A/C.")).toBe("Aquí está: Compresor de aire acondicionado.");
    expect(textoHablado("Revisar faros; Instalar batería.")).toBe("Revisar faros e Instalar batería.");
  });

  it("deletrea las patentes y dice los teléfonos dígito por dígito", () => {
    expect(textoHablado("Patente BBCL·45, teléfono 9 8765 4321.")).toBe("Patente B B C L, 4 5, teléfono 9 8 7 6 5 4 3 2 1.");
    expect(textoHablado("Isuzu NPR del 2017 con 248.900 km")).toBe("Isuzu NPR del 2017 con 248.900 kilómetros");
  });

  it("usa la mejor disponible cuando no hay naturales", () => {
    expect(ordenarVoces([sabina, google])[0]).toBe(google);
    expect(ordenarVoces([ingles])).toEqual([]);
  });

  it("acepta códigos de idioma con guion bajo y muestra nombres legibles", () => {
    expect(ordenarVoces([voz("Francisca", "es_CL", true)])).toHaveLength(1);
    expect(nombreVoz(catalina)).toBe("Catalina (Chile), natural");
    expect(nombreVoz(sabina)).toBe("Sabina (México)");
  });
});

describe("cuándo habla y cuándo se calla", () => {
  class Frase {
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    constructor(readonly text: string) {}
  }
  let reloj = Date.now();
  const natural = voz("Microsoft Lorenzo Online (Natural) - Spanish (Chile)", "es-CL");
  let dichas: Frase[];
  let voces: unknown[];
  let alLlegar: (() => void)[];
  const cancel = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    // Cada prueba parte más tarde, para no heredar la pausa de otra.
    vi.setSystemTime((reloj += 3_600_000));
    dichas = [];
    voces = [natural];
    alLlegar = [];
    cancel.mockClear();
    vi.stubGlobal("SpeechSynthesisUtterance", Frase);
    vi.stubGlobal("window", {
      speechSynthesis: {
        speaking: false, pending: false, cancel, resume: () => {}, getVoices: () => voces, speak: (f: Frase) => dichas.push(f),
        addEventListener: (_: string, f: () => void) => alLlegar.push(f), removeEventListener: () => {},
      },
    });
  });
  afterEach(() => {
    callar();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("avisa cuando termina de hablar", async () => {
    const { fin } = hablar("Hola", "");
    dichas[0].onstart?.();
    dichas[0].onend?.();
    expect(await fin).toBe("completa");
  });

  it("cerrar Ajustes corta su muestra, pero no la respuesta del asistente", async () => {
    const muestra = hablar("Muestra", "");
    const respuesta = hablar("Respuesta", "");
    expect(await muestra.fin).toBe("cortada");
    cancel.mockClear();
    muestra.detener();
    expect(cancel).not.toHaveBeenCalled();
    respuesta.detener();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(await respuesta.fin).toBe("cortada");
  });

  it("espera las voces si todavía no llegan", () => {
    voces = [];
    hablar("Hola", "");
    expect(dichas).toHaveLength(0);
    voces = [natural];
    alLlegar.forEach((f) => f());
    expect(dichas.map((f) => f.text)).toEqual(["Hola"]);
  });

  it("si primero llegan las voces de Windows, espera la natural solo una vez", async () => {
    vi.resetModules();
    const nuevo = await import("../src/lib/voz");
    const raul = voz("Microsoft Raul - Spanish (Mexico)", "es-MX", true);
    voces = [raul];
    nuevo.hablar("Hola", raul.voiceURI);
    alLlegar.forEach((f) => f());
    expect(dichas).toHaveLength(0);
    voces = [raul, natural];
    alLlegar.forEach((f) => f());
    expect(dichas.map((f) => (f as unknown as { voice: unknown }).voice)).toEqual([natural]);
    nuevo.callar();
    voces = [raul];
    expect(await nuevo.hablar("Otra", raul.voiceURI).fin).toBe("sin_voz");
    expect(dichas).toHaveLength(1);
  });

  it("nunca deja la conversación esperando", async () => {
    const muda = hablar("Hola", "");
    vi.advanceTimersByTime(8000);
    expect(await muda.fin).toBe("fallo");

    const sinFin = hablar("Hola", "", true);
    dichas[1].onstart?.();
    vi.advanceTimersByTime(20_000);
    expect(await sinFin.fin).toBe("completa");

    const conError = hablar("Hola", "", true);
    dichas[2].onerror?.({ error: "network" });
    expect(await conError.fin).toBe("fallo");

    voces = [voz("Microsoft Raul - Spanish (Mexico)", "es-MX", true)];
    const sinNatural = hablar("Hola", "", true);
    vi.advanceTimersByTime(2500);
    expect(await sinNatural.fin).toBe("sin_voz");
  });

  it("si la voz falla, sigue por escrito y vuelve a probar después de un minuto", async () => {
    const primera = hablar("Uno", "");
    dichas[0].onerror?.({ error: "synthesis-failed" });
    expect(await primera.fin).toBe("fallo");
    expect(await hablar("Dos", "").fin).toBe("fallo");
    expect(dichas).toHaveLength(1);
    // El botón Probar sí lo intenta, y si funciona termina la pausa.
    const prueba = hablar("Tres", "", true);
    dichas[1].onstart?.();
    dichas[1].onend?.();
    expect(await prueba.fin).toBe("completa");
    hablar("Cuatro", "");
    expect(dichas).toHaveLength(3);
    dichas[2].onerror?.({ error: "synthesis-failed" });
    vi.advanceTimersByTime(60_001);
    hablar("Cinco", "");
    expect(dichas.map((f) => f.text)).toEqual(["Uno", "Tres", "Cuatro", "Cinco"]);
  });
});
