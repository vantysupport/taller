import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { elegirVoz, nombreEleccion, textoHablado, uriDe } from "../src/lib/voz";
import { agruparFrases, aMuestras, dividirFrases, dividirPeticiones, enPalabras, leerPeticionVoz, MAX_FRASE, MAX_PETICION, numeroVozApp, textoParaVozApp } from "../src/lib/vozApp";

describe("texto para la voz instalada", () => {
  it("escribe los números con palabras", () => {
    expect([0, 16, 21, 30, 99, 100, 101, 555, 1000, 1001, 21000, 85000, 101000, 248900, 1000000, 1250000, 21000000].map(enPalabras)).toEqual([
      "cero", "dieciséis", "veintiuno", "treinta", "noventa y nueve", "cien", "ciento uno", "quinientos cincuenta y cinco", "mil", "mil uno", "veintiún mil", "ochenta y cinco mil", "ciento un mil",
      "doscientos cuarenta y ocho mil novecientos", "un millón", "un millón doscientos cincuenta mil", "veintiún millones",
    ]);
  });

  it.each([
    ["Cobraste $85.000 hoy.", "Cobraste ochenta y cinco mil pesos hoy."],
    ["Te deben $1.000.000.", "Te deben un millón de pesos."],
    ["Hay 1 cita, 21 notas y 200 fotos.", "Hay una cita, veintiuna notas y doscientas fotos."],
    ["Lleva 1 día y 21 kilómetros.", "Lleva un día y veintiún kilómetros."],
    ["La cita es a las 10:30.", "La cita es a las diez y treinta."],
    ["Es a la 1:15 y otra a las 16:00.", "Es a la una y quince y otra a las dieciséis."],
    ["Lleva 7,5 litros de 5W-30.", "Lleva siete coma cinco litros de cinco doble ve treinta."],
    ["El código es P0420.", "El código es pe, cero cuatro dos cero."],
    ["Patente BBCL·45.", "Patente be be ce ele, cuatro cinco."],
    ["Toyota Hilux 2018, 248.900 km.", "Toyota Hilux dos mil dieciocho, doscientos cuarenta y ocho mil novecientos kilómetros."],
    ["El 15 de diciembre, 20% menos.", "El quince de diciembre, veinte por ciento menos."],
    ["Teléfono 9 8765 4321.", "Teléfono nueve ocho siete seis cinco cuatro tres dos uno."],
    ["¿Cuál es la patente?", "¿Cuál es la patente?"],
  ])("«%s»", (escrito, dicho) => expect(textoParaVozApp(textoHablado(escrito))).toBe(dicho));

  it("deja sola la primera frase y junta las demás, para que suenen de corrido", () => {
    expect(agruparFrases("¿Cuál es la patente? Dímela o tómale una foto. Si no la tienes, di omitir.")).toEqual(["¿Cuál es la patente?", "Dímela o tómale una foto. Si no la tienes, di omitir."]);
    expect(agruparFrases("¿El cliente es nuevo o antiguo?")).toEqual(["¿El cliente es nuevo o antiguo?"]);
    const largo = Array.from({ length: 12 }, (_, i) => `Esta es la frase número ${i} de una respuesta larga.`).join(" ");
    const grupos = agruparFrases(largo);
    expect(grupos.length).toBeGreaterThan(2);
    expect(grupos.slice(1).every((g) => g.length <= 220)).toBe(true);
    expect(grupos.join(" ")).toBe(largo);
    const muy = Array.from({ length: 40 }, () => "Una frase de prueba con varias palabras.").join(" ");
    const peticiones = dividirPeticiones(muy);
    expect(peticiones.every((p) => p.length <= MAX_PETICION) && peticiones.join(" ") === muy).toBe(true);
    expect(dividirPeticiones("Hola. ¿Cómo estás?")).toEqual(["Hola. ¿Cómo estás?"]);
  });

  it("convierte el sonido recibido aunque un trozo quede partido", () => {
    const bytes = new Uint8Array(new Int16Array([0, 16384, -32768, 32767]).buffer);
    const a = aMuestras(bytes.slice(0, 3), []);
    const b = aMuestras(bytes.slice(3), a.sobra);
    expect([...a.muestras, ...b.muestras]).toEqual([0, 0.5, -1, 32767 / 32768]);
    expect(b.sobra).toEqual([]);
  });

  it("divide por frases, sin perder texto ni pasar el máximo", () => {
    expect(dividirFrases("Listo. Anoté la patente. ¿Cuál es el modelo?")).toEqual(["Listo. Anoté la patente.", "¿Cuál es el modelo?"]);
    expect(dividirFrases("El último vehículo recibido es Suzuki Swift de Ana Soto, patente be be ce ele, cuatro cinco. Llegó hoy.")).toEqual([
      "El último vehículo recibido es Suzuki Swift de Ana Soto,", "patente be be ce ele, cuatro cinco.", "Llegó hoy.",
    ]);
    const largo = "palabra, ".repeat(120) + "fin.";
    const partes = dividirFrases(largo);
    expect(partes.length).toBeGreaterThan(3);
    expect(partes.every((p) => p.length <= MAX_FRASE)).toBe(true);
    expect(partes.join(" ").replace(/\s+/g, " ")).toBe(largo.replace(/\s+/g, " ").trim());
    expect(dividirFrases(" ... ¿? ")).toEqual([]);
    expect(dividirFrases("x".repeat(600)).join("")).toHaveLength(600);
  });
});

describe("qué voz se usa", () => {
  const voz = (name: string, lang: string) => ({ name, lang, localService: false, voiceURI: name });
  const lorenzo = voz("Microsoft Lorenzo Online (Natural) - Spanish (Chile)", "es-CL");
  const google = voz("Google español", "es-ES");

  it("la instalada suena en todos los navegadores, y Lorenzo se respeta si se elige", () => {
    expect(elegirVoz([google], "", true)).toEqual({ app: 1 });
    expect(elegirVoz([], "app:4", true)).toEqual({ app: 4 });
    expect(elegirVoz([lorenzo], "app:2", true)).toEqual({ app: 2 });
    expect(elegirVoz([lorenzo], lorenzo.voiceURI, true)).toEqual({ voz: lorenzo });
  });

  it("si una voz ya no existe, usa otra, pero nunca la de Google", () => {
    expect(elegirVoz([google], lorenzo.voiceURI, true)).toEqual({ app: 1 });
    expect(elegirVoz([google], google.voiceURI, true)).toEqual({ app: 1 });
    expect(elegirVoz([lorenzo], "app:3", false)).toEqual({ voz: lorenzo });
    expect(elegirVoz([google], google.voiceURI, false)).toBeNull();
    expect([numeroVozApp("app:5"), numeroVozApp("app:6"), numeroVozApp("app:0"), numeroVozApp("")]).toEqual([5, null, null, null]);
  });

  it("avisa que la voz es generada por IA", () => {
    expect([nombreEleccion({ app: 3 }), uriDe({ app: 3 }), uriDe({ voz: lorenzo })]).toEqual(["Voz 3, instalada y generada por IA", "app:3", lorenzo.voiceURI]);
  });
});

describe("servicio de voz", () => {
  const generar = vi.fn(async () => ({ frecuencia: 44100, flujo: new Blob([new Uint8Array([1, 2, 3, 4])]).stream() }));
  const instalada = vi.fn(() => true);
  beforeEach(() => {
    vi.resetModules();
    generar.mockClear();
    instalada.mockReturnValue(true);
    vi.doMock("../src/lib/servidor/vozInstalada", () => ({ generarVoz: generar, prepararVoz: async () => {}, revisarVoz: async () => (instalada() ? "lista" : "archivos"), vozInstalada: instalada }));
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  });
  afterEach(() => {
    vi.doUnmock("../src/lib/servidor/vozInstalada");
    vi.unstubAllEnvs();
  });
  const pedir = async (cuerpo: unknown, host = "localhost:3100", origin = "http://" + host) =>
    (await import("../src/app/api/hablar/route")).POST(new Request("http://" + host + "/api/hablar", { method: "POST", body: JSON.stringify(cuerpo), headers: { host, origin } }));

  it("funciona sin la clave de la IA", async () => {
    const r = await pedir({ texto: " Hola  taller ", voz: 2 });
    expect([r.status, r.headers.get("x-frecuencia"), r.headers.get("cache-control"), (await r.arrayBuffer()).byteLength]).toEqual([200, "44100", "no-store", 4]);
    expect(generar.mock.calls[0].slice(0, 2)).toEqual(["Hola taller", 2]);
  });

  it("dice si se puede usar y por qué no, y la prepara después de responder", async () => {
    const despues = vi.fn();
    vi.doMock("next/server", () => ({ after: despues }));
    const consultar = async (host: string) => (await (await import("../src/app/api/hablar/route")).GET(new Request("http://" + host + "/api/hablar", { headers: { host } }))).json();
    expect(await consultar("localhost:3100")).toEqual({ disponible: true });
    expect(despues).toHaveBeenCalledTimes(1);
    instalada.mockReturnValue(false);
    expect(await consultar("localhost:3100")).toEqual({ disponible: false, motivo: "archivos" });
    expect(await consultar("mi-taller.cl")).toEqual({ disponible: false });
    expect(despues).toHaveBeenCalledTimes(1);
    vi.doUnmock("next/server");
  });

  it("solo acepta este equipo, la misma página y datos válidos", async () => {
    expect((await pedir({ texto: "Hola", voz: 1 }, "mi-taller.cl")).status).toBe(403);
    expect((await pedir({ texto: "Hola", voz: 1 }, "localhost:3100", "https://otro.cl")).status).toBe(403);
    for (const x of [null, {}, { texto: "Hola" }, { texto: "Hola", voz: 6 }, { texto: "...", voz: 1 }, { texto: "a".repeat(701), voz: 1 }, { texto: 5, voz: 1 }]) expect((await pedir(x)).status).toBe(400);
    expect(leerPeticionVoz({ texto: "Hola", voz: "1" })).toBeNull();
    instalada.mockReturnValue(false);
    expect((await pedir({ texto: "Hola", voz: 1 })).status).toBe(503);
    expect(generar).not.toHaveBeenCalled();
  });

  it("con Supabase exige una sesión válida y la recuerda solo un minuto", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://prueba.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "publica");
    const buena = "Bearer " + "a".repeat(30);
    const red = vi.fn(async (_: string, o: RequestInit) => (new Headers(o.headers).get("authorization") === buena ? Response.json({ id: "taller" }) : new Response("{}", { status: 401 })));
    vi.stubGlobal("fetch", red);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { POST } = await import("../src/app/api/hablar/route");
      const host = "mi-taller.cl";
      const con = async (authorization?: string) =>
        (await POST(new Request("https://" + host + "/api/hablar", { method: "POST", body: JSON.stringify({ texto: "Hola", voz: 1 }), headers: { host, origin: "https://" + host, ...(authorization ? { authorization } : {}) } }))).status;
      expect(await con()).toBe(401);
      expect([await con(buena), await con(buena)]).toEqual([200, 200]);
      expect(red).toHaveBeenCalledTimes(1);
      // Una sesión falsa no se recuerda como válida.
      expect([await con("Bearer " + "b".repeat(30)), await con("Bearer " + "b".repeat(30))]).toEqual([401, 401]);
      expect(red).toHaveBeenCalledTimes(3);
      vi.setSystemTime(Date.now() + 61_000);
      expect(await con(buena)).toBe(200);
      expect(red).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("envía la primera parte apenas está lista y después el resto", async () => {
    vi.doUnmock("../src/lib/servidor/vozInstalada");
    const { acortarPausas, aPcm, recortarSilencio } = await import("../src/lib/servidor/vozInstalada");
    const p = new DataView(aPcm(new Float32Array([0, 0.25, 0.9, -0.9])).buffer);
    expect([0, 1, 2, 3].map((i) => p.getInt16(i * 2, true))).toEqual([0, 14745, 32767, -32767]);
    // Medio segundo de silencio, un segundo de voz y otro medio segundo de silencio.
    const x = new Float32Array(2000);
    x.fill(0.3, 500, 1500);
    expect(recortarSilencio(x, 1000)).toHaveLength(80 + 1000 + 220);
    expect(recortarSilencio(x, 1000, 0.04, 0.2)).toHaveLength(40 + 1000 + 200);
    expect(recortarSilencio(new Float32Array(100), 1000)).toHaveLength(100);
    // Voz, medio segundo de silencio, voz, 120 ms de silencio y voz: solo se acorta el silencio largo.
    const y = new Float32Array(300 + 500 + 300 + 120 + 300);
    y.fill(0.3, 0, 300);
    y.fill(0.3, 800, 1100);
    y.fill(0.3, 1220, 1520);
    const z = acortarPausas(y, 1000, 0.2);
    expect(z).toHaveLength(300 + 200 + 300 + 120 + 300);
    expect([z[299], z[300], z[499], z[500], z[799], z[800], z[919], z[920]].map((v) => v > 0)).toEqual([true, false, false, true, true, false, false, true]);
    expect(acortarPausas(new Float32Array(50).fill(0.3), 1000)).toHaveLength(50);
  });
});
