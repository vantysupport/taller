import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../src/app/cita/[enlace]/route";

const ENLACE = "0f8e1c2a-1b2c-4d3e-8f9a-0b1c2d3e4f5a";
const fila = { fecha: new Date(Date.now() + 864e5).toISOString(), motivo: "Frenos <ruido>", estado: "pendiente", nombre_taller: "Taller Soto", telefono_taller: "+56 9 1111 2222", direccion: "Av. Matta 123" };

function abrir(enlace: string, respuesta: unknown, ruta = "", estado = 200) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ejemplo.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_prueba");
  const pedido = vi.fn(async () => new Response(JSON.stringify(respuesta), { status: estado }));
  vi.stubGlobal("fetch", pedido);
  return { pedido, r: GET(new Request(`https://taller.cl/cita/${enlace}${ruta}`), { params: Promise.resolve({ enlace }) }) };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function responder(enlace: string, cuerpo: Record<string, string>, estado = 200) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ejemplo.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_prueba");
  const pedido = vi.fn(async () => new Response(JSON.stringify("confirmada"), { status: estado }));
  vi.stubGlobal("fetch", pedido);
  const req = new Request(`https://taller.cl/cita/${enlace}`, { method: "POST", body: new URLSearchParams(cuerpo) });
  return { pedido, r: POST(req, { params: Promise.resolve({ enlace }) }) };
}

describe("el cliente confirma su cita", () => {
  it("pregunta si viene, con botones que envían un formulario", async () => {
    const html = await (await abrir(ENLACE, [{ ...fila, respuesta: null }]).r).text();
    expect(html).toContain("¿Vienes a tu cita?");
    expect(html).toContain('<form method="post"><input type="hidden" name="respuesta" value="confirmada">');
    expect(html).toContain('value="no_viene"');
  });

  it("muestra lo que ya respondió", async () => {
    const si = await (await abrir(ENLACE, [{ ...fila, respuesta: "confirmada" }]).r).text();
    expect(si).toContain("Confirmaste que vienes");
    expect(si).not.toContain("¿Vienes a tu cita?");
    const no = await (await abrir(ENLACE, [{ ...fila, respuesta: "no_viene" }]).r).text();
    expect(no).toContain("Avisaste que no podrás venir");
    expect(no).not.toContain("Agregar a mi calendario");
  });

  it("guarda la respuesta y vuelve a la cita", async () => {
    const { pedido, r } = responder(ENLACE, { respuesta: "confirmada" });
    const res = await r;
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/cita/${ENLACE}`);
    const [url, opciones] = pedido.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ejemplo.supabase.co/rest/v1/rpc/responder_cita");
    expect(JSON.parse(String(opciones.body))).toEqual({ p_enlace: ENLACE, p_respuesta: "confirmada" });
  });

  it("no guarda respuestas inventadas ni enlaces mal formados", async () => {
    const otra = responder(ENLACE, { respuesta: "tal vez" });
    expect((await otra.r).status).toBe(303);
    expect(otra.pedido).not.toHaveBeenCalled();
    const malo = responder("no-es-un-enlace", { respuesta: "confirmada" });
    expect((await malo.r).status).toBe(404);
    expect(malo.pedido).not.toHaveBeenCalled();
    expect((await responder(ENLACE, { respuesta: "no_viene" }, 500).r).status).toBe(503);
  });
});

describe("página de la cita para el cliente", () => {
  it("muestra la cita y los botones del calendario, sin datos del cliente", async () => {
    const { pedido, r } = abrir(ENLACE, [fila]);
    const res = await r;
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("Taller Soto");
    expect(html).toContain("Tu cita");
    expect(html).toContain("Agregar a mi calendario");
    // WhatsApp muestra la vista previa con la imagen de la cita.
    expect(html).toContain(`<meta property="og:image" content="https://taller.cl/cita/${ENLACE}/imagen">`);
    expect(html).toContain('<meta property="og:title" content="Tu cita en Taller Soto">');
    expect(html).toContain("calendar.google.com");
    expect(html).toContain("Frenos &#60;ruido&#62;");
    expect(html).not.toContain("<ruido>");
    const [url, opciones] = pedido.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ejemplo.supabase.co/rest/v1/rpc/cita_publica");
    expect(JSON.parse(String(opciones.body))).toEqual({ p_enlace: ENLACE });
  });

  it("entrega el archivo del calendario", async () => {
    const res = await abrir(ENLACE, [fila], "?formato=ics").r;
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(await res.text()).toContain("TRIGGER:-P1D");
  });

  it("avisa si la cita se canceló o no existe, y no consulta enlaces mal formados", async () => {
    expect(await (await abrir(ENLACE, [{ ...fila, estado: "cancelada" }]).r).text()).toContain("fue cancelada");
    expect(await (await abrir(ENLACE, [{ ...fila, estado: "cancelada" }], "?formato=ics").r).text()).not.toContain("BEGIN:VCALENDAR");
    expect((await abrir(ENLACE, []).r).status).toBe(404);
    expect((await abrir(ENLACE, null, "", 500).r).status).toBe(503);
    const malo = abrir("no-es-un-enlace", [fila]);
    expect((await malo.r).status).toBe(404);
    expect(malo.pedido).not.toHaveBeenCalled();
  });
});
