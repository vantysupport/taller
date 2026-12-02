import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../src/app/cita/[enlace]/route";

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

describe("página de la cita para el cliente", () => {
  it("muestra la cita y los botones del calendario, sin datos del cliente", async () => {
    const { pedido, r } = abrir(ENLACE, [fila]);
    const res = await r;
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("Tu cita en Taller Soto");
    expect(html).toContain("Agregar a mi calendario");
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
