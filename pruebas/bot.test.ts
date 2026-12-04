import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../src/app/api/bot/route";
import { codigoBonito, loEnviaSolo, type Bot } from "../src/lib/bot";
import { mensajesDelBot, type TrabajoBot } from "../src/lib/servidor/bot";
import type { Cita } from "../src/lib/tipos";

const CLAVE = "a".repeat(48);
const HORA = 3_600_000;
const ahora = Date.now();

function cita(cambios: Partial<Cita> = {}): Cita {
  return {
    id: "c1", fecha: new Date(ahora + 23 * HORA).toISOString(), estado: "pendiente", creado_en: new Date(ahora - 48 * HORA).toISOString(),
    editado_en: null, recordados: [], respuesta: null, motivo: "Frenos", nombre: "Andrew Martinez", telefono: "9 1234 5678",
    cliente_id: null, vehiculo_id: null, vehiculo: "Kia Rio", enlace: "0f8e1c2a-1b2c-4d3e-8f9a-0b1c2d3e4f5a", aviso_min: 60,
    ...cambios,
  } as Cita;
}

const trabajo = (citas: Cita[], desde = new Date(ahora - 2 * HORA).toISOString()): TrabajoBot => ({
  desde, perfil: { nombre_taller: "Taller Soto", direccion: "Av. Matta 123", prefijo_pais: "56" }, citas, clientes: [], vehiculos: [],
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("WhatsApp que envía solo el servidor", () => {
  it("envía el recordatorio del día antes con el enlace para confirmar", () => {
    const [m, ...resto] = mensajesDelBot(trabajo([cita()]), "https://taller.cl", ahora);
    expect(resto).toEqual([]);
    expect(m.numero).toBe("56912345678");
    expect(m.marca).toBe(`1440|${Date.parse(cita().fecha)}`);
    expect(m.texto).toContain("*Taller Soto*");
    expect(m.texto).toContain("https://taller.cl/cita/0f8e1c2a-1b2c-4d3e-8f9a-0b1c2d3e4f5a");
    expect(m.vista?.imagen).toBe("https://taller.cl/cita/0f8e1c2a-1b2c-4d3e-8f9a-0b1c2d3e4f5a/imagen");
    expect(m.vista?.titulo).toBe("Tu cita en Taller Soto");
  });

  it("no repite lo ya enviado ni lo que tocaba antes de conectar el WhatsApp", () => {
    expect(mensajesDelBot(trabajo([cita({ recordados: [`1440|${Date.parse(cita().fecha)}`] })]), "https://taller.cl", ahora)).toEqual([]);
    // Agendada hace dos días, antes de conectar: el aviso de agendada queda para enviarlo a mano.
    expect(mensajesDelBot(trabajo([cita({ fecha: new Date(ahora + 72 * HORA).toISOString() })]), "https://taller.cl", ahora)).toEqual([]);
    expect(mensajesDelBot(trabajo([cita()], new Date(ahora).toISOString()), "https://taller.cl", ahora)).toEqual([]);
  });

  it("avisa la cita recién agendada y no molesta a quien dijo que no viene o no tiene número", () => {
    const nueva = cita({ creado_en: new Date(ahora - 60_000).toISOString(), fecha: new Date(ahora + 72 * HORA).toISOString() });
    expect(mensajesDelBot(trabajo([nueva]), "https://taller.cl", ahora).map((m) => m.marca)).toEqual([`agendada|${Date.parse(nueva.fecha)}`]);
    expect(mensajesDelBot(trabajo([cita({ respuesta: "no_viene" })]), "https://taller.cl", ahora)).toEqual([]);
    expect(mensajesDelBot(trabajo([cita({ telefono: "123" })]), "https://taller.cl", ahora)).toEqual([]);
  });

  it("«Enviar ahora» envía al tiro, aunque no le toque o ya se haya enviado, y sin repetir la cita", () => {
    const lejana = cita({ fecha: new Date(ahora + 72 * HORA).toISOString(), recordados: [`agendada|${Date.parse(new Date(ahora + 72 * HORA).toISOString())}`] });
    const t = { ...trabajo([lejana, cita({ id: "c2" })]), pedidos: [{ cita: "c1", tipo: "agendada" }, { cita: "otra", tipo: "60" }, { cita: "c2", tipo: "raro" }] };
    const mensajes = mensajesDelBot(t, "https://taller.cl", ahora);
    expect(mensajes.map((m) => m.cita)).toEqual(["c1", "c2"]);
    expect(mensajes[0].marca).toBe(`agendada|${Date.parse(lejana.fecha)}`);
    expect(mensajes[0].texto).toContain("quedó agendada");
    // Pedido y recordatorio de la misma cita: un solo mensaje.
    const igual = mensajesDelBot({ ...trabajo([cita()]), pedidos: [{ cita: "c1", tipo: "1440" }] }, "https://taller.cl", ahora);
    expect(igual).toHaveLength(1);
  });

  it("en la app, solo deja de pedir a mano lo que el servidor encendido enviará", () => {
    const bot: Bot = { estado: "conectado", telefono: "56911112222", codigo: "", visto_en: new Date(ahora - 60_000).toISOString(), conectado_en: new Date(ahora - 2 * HORA).toISOString() };
    expect(loEnviaSolo(bot, cita(), 1440, ahora)).toBe(true);
    // Agendada antes de conectar: se envía a mano.
    expect(loEnviaSolo(bot, cita(), "agendada", ahora)).toBe(false);
    // Servidor sin noticias hace rato, o WhatsApp sin conectar: todo a mano.
    expect(loEnviaSolo({ ...bot, visto_en: new Date(ahora - HORA).toISOString() }, cita(), 1440, ahora)).toBe(false);
    expect(loEnviaSolo({ ...bot, estado: "desconectado" }, cita(), 1440, ahora)).toBe(false);
    expect(loEnviaSolo(null, cita(), 1440, ahora)).toBe(false);
    expect(codigoBonito("ABCD1234")).toBe("ABCD-1234");
  });

  it("pide la clave y escribe la hora de Chile aunque el servidor esté en otro país", async () => {
    expect((await POST(new Request("https://taller.cl/api/bot", { method: "POST", body: "{}" }))).status).toBe(401);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ejemplo.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_prueba");
    const pedido = vi.fn(async () => new Response(JSON.stringify(trabajo([cita()]))));
    vi.stubGlobal("fetch", pedido);
    const r = await POST(new Request("https://taller.cl/api/bot", { method: "POST", body: JSON.stringify({ clave: CLAVE }) }));
    const { mensajes } = (await r.json()) as { mensajes: { texto: string }[] };
    const hora = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(Date.parse(cita().fecha));
    expect(mensajes[0].texto).toContain(hora);
    const [url, opciones] = pedido.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ejemplo.supabase.co/rest/v1/rpc/bot_trabajo");
    expect(JSON.parse(String(opciones.body))).toEqual({ p_clave: CLAVE });
  });
});
