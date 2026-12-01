import { describe, expect, it } from "vitest";
import { conRespaldo, direccionSegura, leerComparacion, leerPaginas, limpiarPregunta, limpiarRespuesta, pideInformacion, preguntaDeAfuera } from "../src/lib/fuentes";
import { leerConsulta } from "../src/lib/consultas";
import { vehiculoNombrado } from "../src/lib/destino";
import { convertir, respuestaSegura } from "../src/lib/ia";
import { leerPeticionPregunta, leerRespuestaPregunta, leerSalida, type SalidaIA } from "../src/lib/protocolo";

const d = { clientes: [{ nombre: "Ana Soto" }, { nombre: "Julio" }], vehiculos: [{ placa: "BBCL45", vin: "JTDBR32E720012345" }, { placa: "AB1234", vin: null }] };

describe("qué se pregunta afuera", () => {
  it("reconoce cuando se pide internet o una explicación", () => {
    expect(pideInformacion("Busca en internet el precio de un alternador para Swift")).toBe("el precio de un alternador para Swift");
    expect(pideInformacion("¿Qué dice Google del código P0420?")).toBeNull();
    expect(pideInformacion("¿Qué dicen en internet del código P0420?")).toBe("¿Qué dicen del código P0420?");
    expect(pideInformacion("Busca por internet: correa de Hilux")).toBe("correa de Hilux");
    expect(pideInformacion("Por favor, explícame cómo funciona un turbo")).toBe("explícame cómo funciona un turbo");
    for (const t of ["Traduce brake pads", "Recomiéndame un scanner", "¿Puedes explicarme qué es el ABS?"]) expect([t, pideInformacion(t) !== null]).toEqual([t, true]);
  });

  it("no confunde lo que se cuenta ni lo del taller", () => {
    for (const t of [
      "El cliente vio en internet que era la batería", "Nota: compró el repuesto por internet", "Compré un filtro por internet en 15 mil", "Buscar BBCL 45", "Explícame lo que le hice a la Hilux",
      "Cambié el aceite", "¿Cuánto cobré hoy?", "Busca en internet",
    ]) expect([t, pideInformacion(t)]).toEqual([t, null]);
    expect(preguntaDeAfuera("¿Cuántos autos hay en Chile?")).toBe(true);
    for (const t of ["¿Cuánto cobré en Santiago?", "¿Cuántos autos hay?", "Vive en Santiago"]) expect([t, preguntaDeAfuera(t)]).toEqual([t, false]);
  });

  it("compara solo el precio de un trabajo", () => {
    expect(leerComparacion("Compara lo que cobré por cambiar pastillas con internet")).toBe("cambiar pastillas");
    expect(leerComparacion("¿Cuánto cobré por el cambio de aceite comparado con el mercado?")).toBe("cambio de aceite");
    expect(leerComparacion("Compara mis precios de frenos con otros talleres")).toBe("frenos");
    expect(leerComparacion("¿Cómo están mis ganancias comparadas con el mercado?")).toBe("");
    for (const t of ["¿Cuánto cobré por cambiar pastillas?", "Busca en internet el precio de un filtro", "Comparé las pastillas y quedaron bien", "Compara Hilux y Navara"]) expect([t, leerComparacion(t)]).toEqual([t, null]);
  });
});

describe("datos personales", () => {
  it("no salen hacia internet", () => {
    const limpia = limpiarPregunta("¿Por qué falla el auto de Ana Soto, patente BBCL 45, VIN JTDBR32E720012345, teléfono +56 9 1234 5678, ana@correo.cl, RUT 12.345.678-5, o el AB-1234 o el DFGH12?", d);
    expect(limpia).not.toMatch(/ana soto|bbcl|JTDBR|1234|correo|345\.678|dfgh/i);
    expect(limpia).toMatch(/^¿Por qué falla el auto de/);
  });

  it("conserva lo que sirve para buscar", () => {
    for (const t of ["¿Qué significa el código P0420?", "Toyota Hilux 2.4 diésel 2020, aceite 5W-30", "Repuesto 90915-10003", "¿Qué pasa en julio con la revisión técnica de patentes terminadas en 5?", "Motor 1GD-FTV", "Mazda BT50"]) expect(limpiarPregunta(t, d)).toBe(t);
  });

  it("el servidor también los quita y rechaza otros formatos", () => {
    expect(leerPeticionPregunta({ pregunta: "Auto patente BBCL 45 con ruido", internet: true, clientes: ["Ana"] })).toEqual({ pregunta: "Auto con ruido", internet: true });
    for (const x of [null, {}, { pregunta: "hola" }, { pregunta: 5, internet: true }, { pregunta: "a".repeat(401), internet: true }, { pregunta: "+56 9 1234 5678", internet: true }]) expect(leerPeticionPregunta(x)).toBeNull();
  });
});

describe("vehículos registrados", () => {
  const taller = {
    clientes: [{ id: "a", nombre: "Ana Soto" }, { id: "j", nombre: "Julio Pérez" }], ordenes: [],
    vehiculos: [{ id: "v", cliente_id: "a", placa: "BBCL45", marca: "Suzuki", modelo: "Swift" }, { id: "x", cliente_id: "j", placa: "KKLL22", marca: "Toyota", modelo: "Hilux" }, { id: "y", cliente_id: "j", placa: null, marca: "Kia", modelo: "Rio" }],
  } as never;

  it("encuentra de cuál se habla, aunque no tenga una visita reciente", () => {
    const cual = (texto: string) => vehiculoNombrado(texto, taller)?.id ?? null;
    expect([cual("¿Qué aceite lleva el auto de Ana Soto?"), cual("¿Por qué no parte el BBCL 45?"), cual("¿Qué lleva la Hilux de Julio Pérez?"), cual("¿Qué lleva el auto de Julio Pérez?"), cual("¿Qué lleva una Hilux?")]).toEqual(["v", "v", "x", null, null]);
  });

  it("preguntar por qué falla no pide los datos del vehículo", () => {
    for (const p of ["¿Por qué no parte el auto de Ana Soto, patente BBCL 45?", "¿Qué puede ser si el BBCL 45 no tiene color en el tablero?"]) expect([p, leerConsulta(p, taller)]).toEqual([p, null]);
    expect(leerConsulta("¿Cuál es la patente de Ana Soto?", taller)?.tema).toBe("vehiculo");
  });
});

describe("páginas y enlaces", () => {
  const buscar = (...urls: string[]) => ({ name: "browser.search", output: "L0: lista", search_results: { results: urls.map((url, i) => ({ title: "Título " + i, url })) } });
  const abrir = (url: string, texto: string) => ({ name: "browser.open", output: "L0: \nL1: URL: " + url + "\nL2: " + texto, search_results: { results: [{ title: "x - viewing lines", url }] } });

  it("solo muestra las páginas abiertas, con su título", () => {
    const p = leerPaginas([buscar("https://a.cl/uno", "https://b.cl/dos"), abrir("https://b.cl/dos", "El aceite recomendado es 5W-30 y lleva 4,2 litros con filtro. ".repeat(3)), abrir("https://c.cl/", "")]);
    expect(p.fuentes).toEqual([{ titulo: "Título 1", url: "https://b.cl/dos" }]);
    expect(p.texto).toContain("4,2 litros");
    expect(p.texto).not.toMatch(/L2:/);
    for (const x of [null, "x", [], [5], [buscar("https://a.cl/")], [{ name: "browser.open", output: 5, search_results: { results: [{ url: "https://a.cl" }] } }]]) expect(leerPaginas(x).fuentes).toEqual([]);
  });

  it("no acepta direcciones peligrosas", () => {
    for (const u of ["javascript:alert(1)", "data:text/html,x", "http://localhost/x", "http://127.0.0.1/", "https://usuario:clave@a.cl/", "https://a.cl:8443/", "https://exa.ai/search?q=x", "file:///c:/x", "http://taller.local/", "nada", 5]) expect([u, direccionSegura(u)]).toEqual([u, null]);
    expect(direccionSegura("https://www.chileatiende.gob.cl/fichas/1#parte")).toBe("https://www.chileatiende.gob.cl/fichas/1");
    expect(leerRespuestaPregunta({ respuesta: "Hola", fuentes: [{ titulo: "x", url: "javascript:alert(1)" }, { titulo: "<b>", url: "https://a.cl/" }, 5] })).toEqual({ respuesta: "Hola", fuentes: [{ titulo: "<b>", url: "https://a.cl/" }] });
    expect(leerRespuestaPregunta({ respuesta: "" })).toBeNull();
  });
});

describe("respuestas con respaldo", () => {
  it("quita citas, enlaces y formato", () => {
    expect(limpiarRespuesta("**Usa** 5W\u201130 【2†L6-L10】. Mira [esta página](https://a.cl/x_(1)) o https://b.cl\n\n- Primera causa\n- Segunda")).toBe("Usa 5W-30. Mira esta página o. Primera causa. Segunda.");
  });

  it("quita las cifras que no están en la página", () => {
    const pagina = "Capacidad: 7.5 L con filtro. Precio desde $45.000. Año 2020. SAE 0W-30";
    expect(conRespaldo("Lleva 7,5 litros. Cuesta 45000 pesos.", pagina, "")).toBe("Lleva 7,5 litros. Cuesta 45000 pesos. Compara las medidas con el manual de ese motor y versión.");
    const mala = conRespaldo("Es un motor diésel. Lleva 8 litros. Cuesta $90.000.", pagina, "");
    expect(mala).toMatch(/^Es un motor diésel\. No incluí una cifra/);
    expect(mala).not.toMatch(/8|90/);
    expect(conRespaldo("Hay 3 causas posibles en un modelo 2015.", pagina, "Swift 2015")).toBe("Hay 3 causas posibles en un modelo 2015.");
    // «75» no respalda «7,5».
    expect(conRespaldo("Lleva 7,5 litros.", "75 fotos", "")).toMatch(/^No incluí/);
  });

  it("sin fuentes no da medidas, y conserva el aviso de seguridad", () => {
    expect(respuestaSegura("El torque es 90 Nm.", "¿Qué torque lleva?")).not.toContain("90");
    expect(respuestaSegura("El torque es 90 Nm.", "¿Qué torque lleva?", true)).toContain("90 Nm");
    expect(respuestaSegura("Puede ser el disco.", "¿Por qué vibra al frenar?", true)).toContain("no muevas el vehículo");
  });
});

describe("qué responde cada parte", () => {
  const salida = (c: Partial<SalidaIA>) => ({ ...leerSalida({ ficha: {}, trabajos: [] })!, ...c });
  const otra = { pantalla: "otra", orden: null, vehiculos: [], clientes: [] } as never;

  it("lo de afuera se pregunta aparte, y nunca cambia datos", () => {
    const r = convertir(salida({ internet: "causas del código P0420", estado_orden: "terminado", hechos: [1] }), "¿Qué es el P0420?", otra);
    expect(r).toEqual({ respuesta: "", acciones: [], afuera: "causas del código P0420" });
    expect(convertir(salida({}), "¿Cuál es la capital de Francia?", otra)?.afuera).toBe("¿Cuál es la capital de Francia?");
  });

  it("los datos del taller no se buscan en internet", () => {
    const r = convertir(salida({ consulta: { tema: "cobros", sobre: "" }, internet: "cuánto cobré" }), "¿Cuánto cobré hoy?", otra);
    expect([r?.acciones[0].tipo, r?.afuera]).toEqual(["consulta", undefined]);
  });

  it("un dictado que cuenta algo no se envía a buscar", () => {
    expect(convertir(salida({ internet: "cambio de aceite" }), "Cambié el aceite y limpié los inyectores", otra)?.afuera).toBeUndefined();
  });
});
