import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SalidaIA } from "../src/lib/protocolo";

/* Prueba las rutas con un Groq simulado: no usa la clave real ni gasta cuota. */

const CLAVE = "clave-de-mentira";
const SALIDA: SalidaIA = {
  respuesta: "", trabajos: [], hechos: [], en_proceso: [], estado_orden: "", diagnostico: "", nota: "", internet: "", buscar: "batería", consulta: { tema: "", sobre: "" },
  ficha: { nombre: "", telefono: "", tipo: "", marca: "", modelo: "", anio: "", placa: "", vin: "", color: "", km: "", combustible: "", transmision: "", motor: "", motivo: "" },
};
const chat = (contenido: unknown) => Response.json({ choices: [{ message: { content: typeof contenido === "string" ? contenido : JSON.stringify(contenido) } }] });
const PETICION = { texto: "revisa la batería", contexto: { pantalla: "otra", orden: null } };

let red: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => {
  vi.resetModules();
  red = vi.fn<typeof fetch>(async () => chat(SALIDA));
  vi.stubGlobal("fetch", red);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("GROQ_API_KEY", CLAVE);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function pedido(ruta: string, body: BodyInit | null, headers: Record<string, string> = {}, host = "localhost:3100") {
  return new Request(`http://${host}/api/${ruta}`, {
    method: body === null ? "GET" : "POST", body,
    headers: { host, origin: `http://${host}`, "Content-Type": "application/json", ...headers },
  });
}
async function ia(body: BodyInit = JSON.stringify(PETICION), headers: Record<string, string> = {}, host?: string) {
  const r = await (await import("../src/app/api/ia/route")).POST(pedido("ia", body, headers, host));
  return { estado: r.status, datos: await r.json(), espera: r.headers.get("retry-after"), cache: r.headers.get("cache-control") };
}
async function voz(body: BodyInit, tipo = "audio/webm;codecs=opus") {
  const r = await (await import("../src/app/api/voz/route")).POST(pedido("voz", body, { "Content-Type": tipo }));
  return { estado: r.status, datos: await r.json() };
}
async function foto(body: BodyInit, headers: Record<string, string> = {}) {
  const r = await (await import("../src/app/api/foto/route")).POST(pedido("foto", body, { "Content-Type": "image/jpeg", ...headers }));
  return { estado: r.status, datos: await r.json() };
}
async function resumen(datos: unknown) {
  const r = await (await import("../src/app/api/resumen/route")).POST(pedido("resumen", typeof datos === "string" ? datos : JSON.stringify(datos)));
  return { estado: r.status, datos: await r.json() };
}
async function disponible(host?: string) {
  const r = (await import("../src/app/api/ia/route")).GET(pedido("ia", null, {}, host));
  return r.json();
}

describe("quién puede usar la IA", () => {
  it("funciona en este equipo y no expone la clave", async () => {
    expect(await disponible()).toEqual({ disponible: true });
    const r = await ia();
    expect(r).toMatchObject({ estado: 200, datos: { buscar: "batería" }, cache: "no-store" });
    expect(JSON.stringify(r)).not.toContain(CLAVE);
    const [url, opciones] = red.mock.calls[0];
    expect(String(url)).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(opciones?.headers).get("authorization")).toBe(`Bearer ${CLAVE}`);
    expect(JSON.parse(String(opciones?.body)).response_format.json_schema.strict).toBe(true);
  });

  it("sin clave no está disponible", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    expect(await disponible()).toEqual({ disponible: false });
    expect(await ia()).toMatchObject({ estado: 503, datos: { error: "sin_clave" } });
    expect(red).not.toHaveBeenCalled();
  });

  it("rechaza otros orígenes y solicitudes sin origen", async () => {
    expect((await ia(undefined, { origin: "https://otro.example" })).estado).toBe(403);
    expect((await ia(undefined, { origin: "" })).estado).toBe(403);
    expect((await ia(undefined, { origin: "null" })).estado).toBe(403);
    expect((await ia(undefined, { "sec-fetch-site": "cross-site" })).estado).toBe(403);
    expect(red).not.toHaveBeenCalled();
  });

  it("la demo publicada o abierta desde otro equipo no gasta la clave", async () => {
    expect(await ia(undefined, {}, "taller.example")).toMatchObject({ estado: 403, datos: { error: "no_disponible" } });
    expect(await disponible("localhost.otro.example")).toEqual({ disponible: false });
    vi.stubEnv("NODE_ENV", "production");
    expect((await ia()).estado).toBe(403);
    expect(red).not.toHaveBeenCalled();
  });

  it("con Supabase exige una sesión válida", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://base.example/");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "publica");
    expect((await ia(undefined, {}, "taller.example")).datos).toEqual({ error: "sesion" });
    expect(red).not.toHaveBeenCalled();

    const token = { authorization: "Bearer aaaaaaaaaa.bbbbbbbbbb.cccccccccc" };
    red.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    expect((await ia(undefined, token, "taller.example")).estado).toBe(401);
    expect(red).toHaveBeenCalledTimes(1);

    red.mockResolvedValueOnce(Response.json({ id: "usuario-1" }));
    expect((await ia(undefined, token, "taller.example")).estado).toBe(200);
    expect(String(red.mock.calls[1][0])).toBe("https://base.example/auth/v1/user");
    // La clave de Groq nunca se envía a Supabase, ni la sesión a Groq.
    expect(JSON.stringify(red.mock.calls[1])).not.toContain(CLAVE);
    expect(JSON.stringify(red.mock.calls[2])).not.toContain("cccccccccc");
  });

  it("limita las solicitudes por minuto", async () => {
    for (let i = 0; i < 15; i++) expect((await ia()).estado).toBe(200);
    const r = await ia();
    expect(r).toMatchObject({ estado: 429, datos: { error: "limite" } });
    expect(Number(r.espera)).toBeGreaterThan(0);
    expect(red).toHaveBeenCalledTimes(15);
  });
});

describe("solicitudes y respuestas con problemas", () => {
  it("rechaza datos inválidos o demasiado grandes", async () => {
    expect((await ia("{")).estado).toBe(400);
    expect((await ia("null")).estado).toBe(400);
    expect((await ia(JSON.stringify({ ...PETICION, texto: "a".repeat(2001) }))).estado).toBe(400);
    expect((await ia(JSON.stringify({ texto: "hola", contexto: { pantalla: "admin", orden: null } }))).estado).toBe(400);
    expect((await ia("x".repeat(40_000))).estado).toBe(413);
    expect(red).not.toHaveBeenCalled();
  });

  it("solo envía a Groq los campos permitidos", async () => {
    await ia(JSON.stringify({ texto: "hola", contexto: { pantalla: "otra", orden: null, clientes: ["Dato privado"] } }));
    expect(String(red.mock.calls[0][1]?.body)).not.toContain("Dato privado");
  });

  it("prueba el segundo modelo si el primero llegó a su límite", async () => {
    red.mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": "7" } }));
    expect((await ia()).estado).toBe(200);
    expect(red.mock.calls.map((c) => JSON.parse(String(c[1]?.body)).model)).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("respeta la espera que indica Groq y no repite su mensaje", async () => {
    red.mockImplementation(async () => new Response("detalle interno", { status: 429, headers: { "retry-after": "6.2" } }));
    expect(await ia()).toMatchObject({ estado: 429, datos: { error: "limite" }, espera: "7" });
  });

  it("no insiste si la clave no sirve", async () => {
    red.mockImplementation(async () => new Response("detalle interno", { status: 401 }));
    expect(await ia()).toMatchObject({ estado: 503, datos: { error: "clave" } });
    expect(red).toHaveBeenCalledTimes(1);
  });

  it("avisa si hay una falla de red, el tiempo se agota o la respuesta no sirve", async () => {
    red.mockRejectedValue(new TypeError("sin red"));
    expect((await ia()).datos).toEqual({ error: "servicio" });
    red.mockImplementation(async () => chat("esto no es JSON"));
    expect((await ia()).datos).toEqual({ error: "servicio" });
    red.mockImplementation(async () => chat({ accion: "borrar" }));
    expect((await ia()).datos).toEqual({ error: "servicio" });

    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    red.mockRejectedValue(new DOMException("tiempo", "TimeoutError"));
    expect(await ia()).toMatchObject({ estado: 504, datos: { error: "tiempo" } });
    vi.restoreAllMocks();
  });

  it("descarta estados o campos que la app no permite", async () => {
    red.mockImplementation(async () => chat({ ...SALIDA, estado_orden: "cancelado", hechos: [0, 1, 1, 999, "2"], borrar: true, ficha: { ...SALIDA.ficha, tipo: "nave" } }));
    const { datos } = await ia();
    expect(datos).toMatchObject({ estado_orden: "", hechos: [1], ficha: { tipo: "" } });
    expect(datos).not.toHaveProperty("borrar");
  });
});

describe("fotos", () => {
  const JPG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

  it("envía la foto al modelo de imágenes y limpia la respuesta", async () => {
    red.mockImplementation(async () => chat({ placa: "BBCL 45", marca: "No visible", danos: ["Foco roto del lado derecho"], guardar: true }));
    expect(await foto(JPG)).toEqual({ estado: 200, datos: { placa: "BBCL 45", vin: "", marca: "", modelo: "", color: "", km: "", tipo: "", probables: [], danos: ["Foco roto"] } });
    const cuerpo = JSON.parse(String(red.mock.calls[0][1]?.body));
    expect([cuerpo.model, cuerpo.response_format.type]).toEqual(["qwen/qwen3.8-27b", "json_object"]);
    expect(cuerpo.messages[1].content[1].image_url.url).toBe("data:image/jpeg;base64,/9j/AQID");
  });

  it("rechaza otros archivos, fotos muy grandes y otros orígenes sin gastar cuota", async () => {
    expect((await foto(JPG, { "Content-Type": "image/svg+xml" })).estado).toBe(415);
    expect((await foto("<svg></svg>")).estado).toBe(415);
    expect((await foto(new Uint8Array(3 * 1024 * 1024 + 1))).estado).toBe(413);
    expect((await foto(JPG, { origin: "https://otro.example" })).estado).toBe(403);
    expect(red).not.toHaveBeenCalled();
  });

  it("avisa si la respuesta no sirve o se llegó al límite", async () => {
    red.mockImplementation(async () => chat("esto no es JSON"));
    expect(await foto(JPG)).toEqual({ estado: 502, datos: { error: "servicio" } });
    red.mockImplementation(async () => new Response("detalle interno", { status: 429 }));
    expect(await foto(JPG)).toEqual({ estado: 429, datos: { error: "limite" } });
  });
});

describe("resumen del vehículo", () => {
  const visita = { fecha: "2026-12-01", diagnostico: "", terminados: ["Cambiar batería"], notas: [] };

  it("usa otro modelo y solo envía los campos permitidos que tienen datos", async () => {
    red.mockImplementation(async () => chat({ actual: " Se cambió la batería. ", anteriores: "", borrar: true }));
    const r = await resumen({ cliente: "Dato privado", actual: { ...visita, pendientes: ["Revisar turbo"] }, anteriores: [] });
    expect(r).toEqual({ estado: 200, datos: { actual: "Se cambió la batería.", anteriores: "" } });
    const cuerpo = JSON.parse(String(red.mock.calls[0][1]?.body));
    expect(cuerpo.model).toBe("openai/gpt-oss-20b");
    expect(JSON.parse(cuerpo.messages[1].content)).toEqual({ actual: { fecha: "2026-12-01", terminados: ["Cambiar batería"] } });
  });

  it("rechaza solicitudes inválidas o muy grandes sin gastar cuota", async () => {
    for (const x of ["{", "null", {}, { actual: null, anteriores: [] }, { actual: 1, anteriores: [] }, { actual: visita }, { actual: null, anteriores: [1] }, { actual: null, anteriores: Array(11).fill(visita) }]) {
      expect((await resumen(x)).estado).toBe(400);
    }
    expect((await resumen("x".repeat(140_000))).estado).toBe(413);
    expect(red).not.toHaveBeenCalled();
  });

  it("avisa si la respuesta viene vacía o no sirve", async () => {
    for (const x of [{ actual: "", anteriores: "" }, { otro: 1 }, "no es JSON"]) {
      red.mockImplementation(async () => chat(x));
      expect(await resumen({ actual: visita, anteriores: [] })).toEqual({ estado: 502, datos: { error: "servicio" } });
    }
  });
});

describe("transcripción", () => {
  it("envía el audio a Whisper en español", async () => {
    red.mockImplementation(async () => Response.json({ text: " Cambiar pastillas. " }));
    expect(await voz(new Uint8Array(100))).toEqual({ estado: 200, datos: { texto: "Cambiar pastillas." } });
    const datos = red.mock.calls[0][1]?.body as FormData;
    expect([datos.get("model"), datos.get("language"), (datos.get("file") as File).name]).toEqual(["whisper-large-v3-turbo", "es", "dictado.webm"]);
  });

  it("descarta el audio si Whisper no oyó palabras, y conserva lo dudoso", async () => {
    const con = async (...tramos: [number, number][]) => {
      red.mockImplementation(async () => Response.json({ text: "Revisar frenos", segments: tramos.map(([no_speech_prob, avg_logprob]) => ({ no_speech_prob, avg_logprob })) }));
      return (await voz(new Uint8Array(100))).datos.texto;
    };
    expect(await con([0.9, -1.4])).toBe("");
    expect([await con([0.9, -0.2]), await con([0.1, -1.4]), await con([0.9, -1.4], [0.05, -0.2]), await con()]).toEqual(Array(4).fill("Revisar frenos"));
  });

  it("rechaza otros formatos, audios vacíos y audios muy grandes", async () => {
    expect((await voz("hola", "text/html")).estado).toBe(415);
    expect((await voz("hola", "constructor")).estado).toBe(415);
    expect((await voz(new Uint8Array(0))).estado).toBe(400);
    expect((await voz(new Uint8Array(4 * 1024 * 1024 + 1))).estado).toBe(413);
    expect(red).not.toHaveBeenCalled();
  });

  it("quita las frases que Whisper inventa con el ruido", async () => {
    const { limpiarTranscripcion, VOCABULARIO } = await import("../src/lib/servidor/groq");
    for (const t of ["Subtítulos realizados por la comunidad de Amara.org", "¡Gracias por ver el video!", "[Música]", "...", "Gracias.", VOCABULARIO, "pastillas, discos, amortiguador"]) {
      expect(limpiarTranscripcion(t), t).toBe("");
    }
    expect(limpiarTranscripcion("Cambiar  pastillas y discos")).toBe("Cambiar pastillas y discos");
    expect(limpiarTranscripcion("Embrague")).toBe("Embrague");
    // Caso real: quita la frase inventada y conserva la respuesta.
    expect(limpiarTranscripcion("Cuéntanos en los comentarios cómo te sentiste y qué preguntas te confío. Omitir.")).toBe("Omitir.");
    expect(limpiarTranscripcion("Suscríbete al canal. La patente es BBCL 45.")).toBe("La patente es BBCL 45.");
    for (const dicho of ["El cliente dejó un comentario sobre los frenos.", "Anota en los comentarios que falta la batería.", "Cambié el aceite. Falta la correa."]) expect(limpiarTranscripcion(dicho)).toBe(dicho);
    expect(limpiarTranscripcion("Gasté 20 mil pesos en Benzina.")).toBe("Gasté 20 mil pesos en Bencina.");
  });
});

describe("preguntas generales", () => {
  const PAGINA = "https://www.gob.cl/tramite";
  const conPagina = (content: string, texto = "La revisión técnica depende del último dígito de la patente. Cuesta $ 18.500 en 2026. ".repeat(2)) =>
    Response.json({ choices: [{ message: { content, executed_tools: [
      { name: "browser.search", output: "lista", search_results: { results: [{ title: "Trámite", url: PAGINA }, { title: "Otra", url: "https://otra.cl/" }] } },
      { name: "browser.open", output: "L0: \nL1: URL: " + PAGINA + "\nL2: " + texto, search_results: { results: [{ title: "x", url: PAGINA }] } },
    ] } }] });
  const general = (content: string) => Response.json({ choices: [{ message: { content } }] });
  async function preguntar(pregunta: unknown, internet: unknown = true, headers = {}) {
    const r = await (await import("../src/app/api/pregunta/route")).POST(pedido("pregunta", JSON.stringify({ pregunta, internet }), headers));
    return { estado: r.status, datos: await r.json() };
  }
  const cuerpo = (n: number) => JSON.parse(String(red.mock.calls[n][1]?.body));

  it("busca, comprueba las cifras y muestra solo la página abierta", async () => {
    red.mockImplementation(async () => conPagina("Depende del último dígito【1†L2】. Cuesta $18.500. La multa es de $99.000."));
    const r = await preguntar("¿Cuándo toca la revisión técnica de la patente BBCL 45?");
    expect(r).toEqual({ estado: 200, datos: { respuesta: expect.stringMatching(/^Depende del último dígito\. Cuesta \$18\.500\. No incluí una cifra/), fuentes: [{ titulo: "Trámite", url: PAGINA }] } });
    expect([cuerpo(0).model, cuerpo(0).tools, cuerpo(0).response_format]).toEqual(["openai/gpt-oss-20b", [{ type: "browser_search" }], undefined]);
    expect(JSON.stringify(cuerpo(0).messages)).not.toContain("BBCL");
    expect(JSON.stringify(r)).not.toContain(CLAVE);
  });

  it("si la pregunta se repite, no gasta otra búsqueda", async () => {
    red.mockImplementation(async () => conPagina("Depende del último dígito."));
    await preguntar("¿Cuándo toca la revisión técnica?");
    await preguntar("¿cuando toca la revision tecnica?");
    expect(red).toHaveBeenCalledTimes(1);
  });

  it("sin páginas abiertas, al llegar al límite o sin permiso, responde sin fuentes", async () => {
    red.mockImplementationOnce(async () => general("Inventado sin abrir nada.")).mockImplementation(async () => general("Respuesta general."));
    expect((await preguntar("¿Qué es un turbo?")).datos).toEqual({ respuesta: "Respuesta general.", fuentes: [] });
    red.mockReset();
    red.mockImplementationOnce(async () => new Response("secreto", { status: 429, headers: { "retry-after": "50" } })).mockImplementation(async () => general("Respuesta general."));
    expect((await preguntar("¿Qué es un diferencial?")).datos.fuentes).toEqual([]);
    expect(red).toHaveBeenCalledTimes(2);
    // Mientras dura el límite, no vuelve a intentar la búsqueda.
    await preguntar("¿Qué es un cardán?");
    expect(red).toHaveBeenCalledTimes(3);
    expect(cuerpo(2).tools).toBeUndefined();
    vi.resetModules();
    red.mockClear();
    await preguntar("¿Qué es un embrague?", false);
    expect([red.mock.calls.length, cuerpo(0).tools]).toEqual([1, undefined]);
  });

  it("deja una parte del límite diario para lo demás", async () => {
    red.mockImplementation(async (_, o) => (JSON.parse(String(o?.body)).tools ? conPagina("Depende del dígito.") : general("General.")));
    const { responderPregunta } = await import("../src/lib/servidor/groq");
    for (let i = 0; i < 27; i++) await responderPregunta({ pregunta: "pregunta distinta " + i, internet: true });
    expect(red.mock.calls.filter((c) => JSON.parse(String(c[1]?.body)).tools)).toHaveLength(25);
    expect((await responderPregunta({ pregunta: "otra más", internet: true })).fuentes).toEqual([]);
  });

  it("no muestra los errores de Groq y rechaza otros orígenes o formatos", async () => {
    red.mockImplementation(async () => new Response("secreto " + CLAVE, { status: 500 }));
    const r = await preguntar("¿Qué es un turbo?");
    expect([r.estado, JSON.stringify(r.datos)]).toEqual([502, '{"error":"servicio"}']);
    red.mockClear();
    expect((await preguntar("hola qué tal", true, { origin: "https://otro.cl" })).estado).toBe(403);
    expect((await preguntar("", true)).estado).toBe(400);
    expect((await preguntar("¿Qué es un turbo?", "si")).estado).toBe(400);
    expect(red).not.toHaveBeenCalled();
  });
});

describe("análisis del escáner con respuesta incompleta", () => {
  const PETICION_ESCANER = { analizar: { vehiculo: { marca: "Toyota", modelo: "Yaris", anio: "2012", motor: "", combustible: "", km: "" }, codigos: [{ codigo: "P0137", descripcion: "O2 bajo", modulo: "", estado: "", base: "" }], parametros: [], revisiones: [], historial: [], trabajos: [], ubicaciones: [], guias: [], internet: false } };
  const escaner = async () => {
    const r = await (await import("../src/app/api/escaner/route")).POST(pedido("escaner", JSON.stringify(PETICION_ESCANER)));
    return { estado: r.status, datos: await r.json() };
  };

  it("si a la respuesta le falta un campo, se aprovecha lo que trae", async () => {
    const generada = { resumen: "Sonda B1S2 con voltaje bajo.", causas: [{ causa: "Sonda B1S2 defectuosa", revisar: "Medir", origen: "base" }], pasos: [{ accion: "Medir la sonda B1S2", como: ["Motor andando"] }], ojo: [] };
    red.mockImplementation(async () => Response.json({ error: { code: "json_validate_failed", message: "missing properties", failed_generation: JSON.stringify(generada) } }, { status: 400 }));
    const { estado, datos } = await escaner();
    expect(estado).toBe(200);
    expect(datos.causas[0].causa).toBe("Sonda B1S2 defectuosa");
    expect(datos.detalle[0]).toMatchObject({ accion: "Medir la sonda B1S2", como: ["Motor andando"] });
  });

  it("otro error 400 sigue siendo una falla", async () => {
    red.mockImplementation(async () => Response.json({ error: { code: "invalid_request_error", message: "x" } }, { status: 400 }));
    expect((await escaner()).estado).toBe(502);
  });
});
