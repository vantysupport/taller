import { describe, expect, it } from "vitest";
import { HERRAMIENTAS, responderMcp, type GuardarAnalisis, type LeerTabla } from "@/lib/servidor/mcp";
import { contenidoToken, destinoPermitido, lectorConToken, metadatosRecurso, validarToken } from "@/lib/servidor/mcpAcceso";

const V1 = "11111111-1111-1111-1111-111111111111";
const O1 = "22222222-2222-2222-2222-222222222222";
const E1 = "33333333-3333-3333-3333-333333333333";

/** Base falsa: guarda las consultas y devuelve filas según la tabla. */
function base() {
  const pedidas: string[] = [];
  const leer: LeerTabla = async (tabla, consulta) => {
    pedidas.push(`${tabla}?${consulta}`);
    if (tabla === "vehiculos") return [{ id: V1, placa: "KX-RT21", marca: "Hyundai", modelo: "Porter", anio: 2019 }];
    if (tabla === "ordenes") return [{ id: O1, numero: 7, vehiculo_id: V1, estado: "recibido", motivo: "No arranca" }];
    if (tabla === "trabajos") return [{ orden_id: O1, titulo: "Revisar bomba", estado: "pendiente" }];
    if (tabla === "eventos") return [{ orden_id: O1, tipo: "nota", texto: "Presión baja en riel" }];
    if (tabla === "escaneos") {
      return [{
        id: E1, creado_en: "2026-12-01", vehiculo_id: V1, marca: "Hyundai", modelo: "Porter", anio: 2019, km: 120000,
        codigos: [{ codigo: "P0087", descripcion: "Presión del riel baja", modulo: "Motor", estado: "confirmado" }],
        parametros: [{ nombre: "Presión riel", valor: "180", unidad: "bar", modulo: "Motor" }],
        red: { nombreRed: "CAN 11 bits", bateria: "12.4V", identificacion: { vin: "KMFZSZ7KAKU000000", calibracion: ["X1"], computador: ["ECM"] }, modulos: [{ direccion: "7E0", nombre: "Motor", fallas: 1, serie: "ABC" }] },
        analisis: { resumen: "Falta presión", causas: [], pasos: [], fuentes: [{ url: "x" }] },
      }];
    }
    return [];
  };
  return { leer, pedidas };
}

const llamar = (name: string, args: Record<string, unknown> = {}) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
const textoDe = (r: unknown) => JSON.parse((r as { result: { content: { text: string }[] } }).result.content[0].text);

describe("servidor MCP", () => {
  it("se presenta con una versión del protocolo que entiende", async () => {
    const { leer } = base();
    const r = (await responderMcp({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } }, leer)) as { result: Record<string, unknown> };
    expect(r.result.protocolVersion).toBe("2025-06-18");
    expect(r.result.capabilities).toEqual({ tools: { listChanged: false } });
    const otra = (await responderMcp({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "1999-01-01" } }, leer)) as { result: Record<string, unknown> };
    expect(otra.result.protocolVersion).toBe("2025-11-25");
  });

  it("las notificaciones no llevan respuesta y lo desconocido da error", async () => {
    const { leer } = base();
    expect(await responderMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, leer)).toBeNull();
    expect(await responderMcp({ jsonrpc: "2.0", id: 2, method: "borrar/todo" }, leer)).toMatchObject({ error: { code: -32601 } });
    expect(await responderMcp({ id: 2, method: "ping" }, leer)).toMatchObject({ error: { code: -32600 } });
  });

  it("solo guardar_analisis escribe, y nada borra", async () => {
    const { leer } = base();
    const r = (await responderMcp({ jsonrpc: "2.0", id: 3, method: "tools/list" }, leer)) as { result: { tools: { name: string; annotations: Record<string, unknown> }[] } };
    expect(r.result.tools.map((t) => t.name)).toEqual(HERRAMIENTAS.map((h) => h.name));
    for (const t of r.result.tools) expect(t.annotations).toMatchObject({ readOnlyHint: t.name !== "guardar_analisis", destructiveHint: false });
  });

  it("ver_escaneo trae el caso completo y las reglas para analizar", async () => {
    const { leer } = base();
    const r = textoDe(await responderMcp(llamar("ver_escaneo", { id: E1 }), leer));
    expect(r.para_analizar.vehiculo).toMatchObject({ marca: "Hyundai", modelo: "Porter" });
    expect(r.para_analizar.codigos[0].base.length).toBeGreaterThan(0);
    expect(Array.isArray(r.para_analizar.comparacion)).toBe(true);
    expect(r.como_analizar).toContain("guardar_analisis");
    expect(r.como_analizar).toContain(E1);
  });

  it("guardar_analisis guarda lo que hizo ChatGPT, marcado y sin cifras inventadas", async () => {
    const { leer } = base();
    const guardados: [string, unknown][] = [];
    const guardar: GuardarAnalisis = async (id, a) => {
      guardados.push([id, a]);
      return true;
    };
    const analisis = { resumen: "Baja presión en el riel: revisar bomba y filtro.", causas: [{ causa: "Filtro de combustible tapado", probabilidad: "alta", por_que: "Presión riel 180 bar con P0087", revisar: "Medir presión: debería dar 999 bar", origen: "general" }], pasos: [], ojo: [], buscar: [] };
    const r = (await responderMcp(llamar("guardar_analisis", { id: E1, analisis }), leer, guardar)) as { result: { isError: boolean } };
    expect(r.result.isError).toBe(false);
    expect(guardados).toHaveLength(1);
    const [id, guardado] = guardados[0] as [string, { motor: string; causas: { revisar: string }[] }];
    expect(id).toBe(E1);
    expect(guardado.motor).toBe("chatgpt");
    expect(JSON.stringify(guardado)).not.toContain("999");
  });

  it("guardar_analisis no guarda algo vacío ni sin permiso", async () => {
    const { leer } = base();
    let veces = 0;
    const guardar: GuardarAnalisis = async () => {
      veces++;
      return false;
    };
    const vacio = (await responderMcp(llamar("guardar_analisis", { id: E1, analisis: {} }), leer, guardar)) as { result: { isError: boolean } };
    expect(vacio.result.isError).toBe(true);
    expect(veces).toBe(0);
    const ajeno = (await responderMcp(llamar("guardar_analisis", { id: E1, analisis: { resumen: "x", causas: [] } }), leer, guardar)) as { result: { isError: boolean } };
    expect(ajeno.result.isError).toBe(true);
    const sinGuardar = (await responderMcp(llamar("guardar_analisis", { id: E1, analisis: { resumen: "x" } }), leer)) as { result: { isError: boolean } };
    expect(sinGuardar.result.isError).toBe(true);
  });

  it("nunca pide datos de clientes ni dinero", async () => {
    const { leer, pedidas } = base();
    await responderMcp(llamar("vehiculos_en_taller"), leer);
    await responderMcp(llamar("ver_vehiculo", { patente: "kxrt 21" }), leer);
    await responderMcp(llamar("listar_escaneos"), leer);
    await responderMcp(llamar("ver_escaneo", { id: E1 }), leer);
    await responderMcp(llamar("buscar_vehiculos", { texto: "porter" }), leer);
    expect(pedidas.every((p) => /^(vehiculos|ordenes|trabajos|eventos|escaneos)\?/.test(p))).toBe(true);
    expect(pedidas.join(" ")).not.toMatch(/cliente_id|vin|valor|telefono|\*|cobro/);
  });

  it("busca por patente aunque se escriba distinto y arma la ficha", async () => {
    const { leer } = base();
    const ficha = textoDe(await responderMcp(llamar("ver_vehiculo", { patente: "kxrt 21" }), leer));
    expect(ficha.vehiculo.modelo).toBe("Porter");
    expect(ficha.visitas[0].trabajos[0].titulo).toBe("Revisar bomba");
    expect(ficha.visitas[0].notas_del_mecanico[0].texto).toContain("riel");
    expect(ficha.escaneos[0].codigos).toEqual(["P0087"]);
    const busqueda = textoDe(await responderMcp(llamar("buscar_vehiculos", { texto: "KXRT21" }), leer));
    expect(busqueda.total).toBe(1);
  });

  it("el escaneo no entrega el VIN ni el número de serie", async () => {
    const { leer } = base();
    const r = await responderMcp(llamar("ver_escaneo", { id: E1 }), leer);
    const texto = JSON.stringify(r);
    expect(texto).toContain("P0087");
    expect(texto).toContain("Presión riel");
    expect(texto).not.toContain("KMFZSZ7KAKU000000");
    expect(texto).not.toContain("ABC");
  });

  it("revisa lo que llega antes de consultar", async () => {
    const { leer, pedidas } = base();
    const r = (await responderMcp(llamar("ver_escaneo", { id: "1;drop" }), leer)) as { result: { isError: boolean } };
    expect(r.result.isError).toBe(true);
    expect(pedidas).toEqual([]);
    expect(textoDe(await responderMcp(llamar("explicar_codigo", { codigo: "p0087" }), leer)).codigo).toBe("P0087");
    expect((await responderMcp(llamar("no_existe"), leer)) as object).toMatchObject({ error: { code: -32602 } });
  });

  it("si la base falla responde con un error de herramienta, sin romperse", async () => {
    const falla: LeerTabla = async () => {
      throw new Error("base 500");
    };
    const r = (await responderMcp(llamar("listar_escaneos"), falla)) as { result: { isError: boolean } };
    expect(r.result.isError).toBe(true);
  });
});

describe("acceso del servidor MCP", () => {
  const token = (datos: object) => `x.${Buffer.from(JSON.stringify(datos)).toString("base64url")}.y`;

  it("solo se puede autorizar hacia ChatGPT", () => {
    expect(destinoPermitido("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
    expect(destinoPermitido("http://chatgpt.com/x")).toBe(false);
    expect(destinoPermitido("https://chatgpt.com.malo.cl/x")).toBe(false);
    expect(destinoPermitido("no es url")).toBe(false);
  });

  it("indica dónde iniciar sesión", () => {
    expect(metadatosRecurso("https://taller.cl", "https://abc.supabase.co")).toMatchObject({
      resource: "https://taller.cl/api/mcp",
      authorization_servers: ["https://abc.supabase.co/auth/v1"],
    });
  });

  it("rechaza la sesión normal de la app (sin client_id) sin consultar", async () => {
    expect(contenidoToken(token({ sub: "u" }))).toEqual({ sub: "u" });
    expect(await validarToken(token({ sub: "u" }), { url: "https://abc.supabase.co", llave: "k" })).toBe("invalido");
    expect(await validarToken("basura", { url: "https://abc.supabase.co", llave: "k" })).toBe("invalido");
  });

  it("solo lee las tablas técnicas", async () => {
    const leer = lectorConToken("t", { url: "https://abc.supabase.co", llave: "k" });
    await expect(leer("clientes", "select=*")).rejects.toThrow("tabla no permitida");
    await expect(leer("pagos", "select=*")).rejects.toThrow("tabla no permitida");
  });
});
