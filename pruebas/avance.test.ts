import { describe, expect, it } from "vitest";
import type { Contexto } from "../src/lib/acciones";
import { dichoComoHecho, esReporte, mismosTrabajos } from "../src/lib/avance";
import { datosDemo } from "../src/lib/demo";
import { destinoDe } from "../src/lib/destino";
import { describirAlta } from "../src/lib/historial";
import { convertir } from "../src/lib/ia";
import { hablaDeUnVehiculo, interpretar } from "../src/lib/interprete";
import type { SalidaIA } from "../src/lib/protocolo";
import type { Cliente, Orden, Trabajo, Vehiculo } from "../src/lib/tipos";

const orden: Contexto = {
  pantalla: "orden", faltantes: [], taller: [],
  orden: {
    numero: 1, vehiculo: "Suzuki Swift", estado: "recibido", motivo: null,
    trabajos: [
      { id: "vibra", titulo: "Vibra al frenar", estado: "pendiente", piezas: [] },
      { id: "pastillas", titulo: "Cambiar las pastillas delanteras", estado: "pendiente", piezas: ["pastillas-di", "pastillas-dd"] },
    ],
  },
};
const otra: Contexto = { pantalla: "otra", orden: null, faltantes: [], taller: [] };

/** Resume lo que se guardaría, para comparar de un vistazo. */
function guarda(texto: string, contexto = orden): string[] {
  return interpretar(texto, contexto).acciones.flatMap((a) => {
    if (a.tipo === "agregar_trabajos") return a.trabajos.map((t) => `${t.hecho ? "hecho" : "pendiente"}: ${t.titulo}`);
    if (a.tipo === "estado_trabajos") return a.ids.map((id) => `marca ${id}: ${a.estado}`);
    return a.tipo === "nota" ? [`nota: ${a.texto}`] : [a.tipo];
  });
}

describe("lo que se cuenta como hecho queda hecho", () => {
  it.each<[string, string[]]>([
    // La transcripción a veces pierde la tilde de «limpié».
    ["Le cambié el aceite y el filtro de aceite, y limpie los inyectores.", ["hecho: Cambiar el aceite", "hecho: Cambiar el filtro de aceite", "hecho: Limpiar los inyectores"]],
    ["Cambié la batería", ["hecho: Cambiar la batería"]],
    ["Ya cambié la batería", ["hecho: Cambiar la batería"]],
    ["Le puse un alternador nuevo", ["hecho: Poner un alternador nuevo"]],
    ["Se reparó el motor de partida", ["hecho: Reparar el motor de partida"]],
    ["Cambiamos la empaquetadura de culata", ["hecho: Cambiar la empaquetadura de culata"]],
    ["Hice la alineación y el balanceo", ["hecho: Alineación", "hecho: Balanceo"]],
    ["Hoy desarmé la caja", ["hecho: Desarmar la caja"]],
    ["Coloqué las bujías y purgué los frenos", ["hecho: Colocar las bujías", "hecho: Purgar los frenos"]],
  ])("%s", (texto, esperado) => expect(guarda(texto)).toEqual(esperado));

  it("marca el trabajo que ya estaba, sin repetirlo ni tocar otro", () => {
    expect(guarda("Ya cambié las pastillas delanteras")).toEqual(["marca pastillas: hecho"]);
    expect(guarda("Ya cambié las pastillas y el aceite")).toEqual(["marca pastillas: hecho", "hecho: Cambiar el aceite"]);
    expect(guarda("Cambié las pastillas traseras")).toEqual(["hecho: Cambiar las pastillas traseras"]);
    expect(guarda("Revisé las pastillas delanteras")).toEqual(["hecho: Revisar las pastillas delanteras"]);
  });
});

describe("lo que falta queda pendiente", () => {
  it.each<[string, string[]]>([
    ["Cambié las pastillas y hay que cambiar los discos", ["marca pastillas: hecho", "pendiente: Cambiar los discos"]],
    ["Falta cambiar la bomba de agua", ["pendiente: Cambiar la bomba de agua"]],
    ["Quiere que le cambie el aceite", ["pendiente: Cambiar el aceite"]],
    ["Cambiar el aceite y revisar los frenos", ["pendiente: Cambiar el aceite", "pendiente: Revisar los frenos"]],
    ["Cambie el aceite", ["pendiente: Cambie el aceite"]],
    ["Cambio de aceite", ["pendiente: Cambio de aceite"]],
    ["Vibra al acelerar", ["pendiente: Vibra al acelerar"]],
    ["Todavía no cambié las pastillas", []],
  ])("%s", (texto, esperado) => expect(guarda(texto)).toEqual(esperado));
});

describe("lo que no es un trabajo no se pierde", () => {
  it.each<[string, string[]]>([
    ["Se cambió la correa y quedó sin ruido", ["hecho: Cambiar la correa", "nota: Se cambió la correa y quedó sin ruido"]],
    ["Revisé los frenos y están bien", ["hecho: Revisar los frenos", "nota: Revisé los frenos y están bien"]],
    ["No cambié el aceite porque no quiso", ["nota: No cambié el aceite porque no quiso"]],
    ["El cliente viene mañana", ["nota: El cliente viene mañana"]],
    ["La dueña pidió que la llamemos en la tarde", ["nota: La dueña pidió que la llamemos en la tarde"]],
    ["Cambié el aceite, faltan repuestos", ["hecho: Cambiar el aceite", "nota: Cambié el aceite, faltan repuestos"]],
  ])("%s", (texto, esperado) => expect(guarda(texto)).toEqual(esperado));

  it("no guarda saludos, palabras sueltas ni preguntas", () => {
    for (const t of ["buenos días cómo estás", "hola cómo te va", "eh bueno", "¿Por qué suena raro?"]) expect(guarda(t), t).toEqual([]);
  });

  it("las órdenes directas siguen igual", () => {
    expect(guarda("El auto está terminado")).toEqual(["cambiar_estado"]);
    expect(guarda("Inicia el tiempo")).toEqual(["tiempo"]);
    expect(guarda("El teléfono es 9 1234 5678")).toEqual(["corregir"]);
    expect(guarda("Nota: cambié la batería")).toEqual(["nota: Cambié la batería"]);
    expect(guarda("Terminé las pastillas")).toEqual(["marca pastillas: hecho"]);
  });
});

describe("comparar y registrar", () => {
  const t = (id: string, titulo: string, estado: Trabajo["estado"] = "pendiente") => ({ id, titulo, estado });

  it("reconoce el mismo trabajo, pero no otro parecido", () => {
    const ver = (titulo: string, ...lista: ReturnType<typeof t>[]) => mismosTrabajos(titulo, lista).map((x) => x.id);
    expect(ver("Poner un alternador nuevo", t("a", "Cambiar alternador"))).toEqual(["a"]);
    expect(ver("Cambiar el aceite", t("a", "Cambiar filtro de aceite"), t("b", "Cambiar aceite y filtro"))).toEqual([]);
    expect(ver("Cambiar pastillas", t("a", "Cambiar pastillas", "hecho"), t("b", "Cambiar pastillas delanteras"))).toEqual(["b"]);
  });

  it("el historial dice que se agregó como hecho", () => {
    expect(describirAlta("trabajos", [{ titulo: "Cambiar aceite", estado: "hecho" } as Trabajo])).toBe("Trabajo agregado como hecho: Cambiar aceite");
    expect(describirAlta("trabajos", [{ titulo: "Cambiar aceite", estado: "pendiente" } as Trabajo])).toBe("Trabajo agregado: Cambiar aceite");
  });
});

describe("lo que propone la IA se comprueba", () => {
  const salida = (c: Partial<SalidaIA>): SalidaIA => ({
    respuesta: "", trabajos: [], hechos: [], en_proceso: [], estado_orden: "", diagnostico: "", nota: "", internet: "", buscar: "", consulta: { tema: "", sobre: "" },
    ficha: { nombre: "", telefono: "", tipo: "", marca: "", modelo: "", anio: "", placa: "", vin: "", color: "", km: "", combustible: "", transmision: "", motor: "", motivo: "" }, ...c,
  });
  const trabajo = (titulo: string) => ({ titulo, detalle: "", urgente: false });

  it("no marca un trabajo que no se nombró, y lo hecho queda hecho", () => {
    const dicho = "Le cambié el aceite y el filtro de aceite, y limpié los inyectores, pero falta revisar la correa";
    const r = convertir(salida({ hechos: [2], en_proceso: [1], trabajos: ["Cambiar aceite", "Limpiar inyectores", "Revisar correa"].map(trabajo) }), dicho, orden)!;
    expect(r.acciones.some((a) => a.tipo === "estado_trabajos")).toBe(false);
    expect(r.acciones.flatMap((a) => (a.tipo === "agregar_trabajos" ? a.trabajos.map((x) => `${x.titulo}: ${Boolean(x.hecho)}`) : [])))
      .toEqual(["Cambiar aceite: true", "Limpiar inyectores: true", "Revisar correa: false"]);
  });

  it("sabe qué parte de la frase habla de cada trabajo", () => {
    const dicho = "Cambié la batería y hay que cambiar el alternador";
    expect([dichoComoHecho("Cambiar batería", dicho), dichoComoHecho("Cambiar alternador", dicho), dichoComoHecho("Revisar luces", dicho)]).toEqual([true, false, false]);
  });
});

describe("sin un vehículo abierto", () => {
  const AHORA = Date.parse("2026-12-01T12:00:00Z");
  const datos = {
    clientes: [{ id: "c1", nombre: "Ana Soto" }, { id: "c2", nombre: "Luis Pérez Rojas" }, { id: "c3", nombre: "Ana Soto Díaz" }] as Cliente[],
    vehiculos: [
      { id: "v1", cliente_id: "c1", marca: "Suzuki", modelo: "Swift", placa: "BBCL45" }, { id: "v2", cliente_id: "c2", marca: "Toyota", modelo: "Hilux", placa: "PBCL45" },
      { id: "v3", cliente_id: "c2", marca: "Kia", modelo: "Rio", placa: null },
    ] as Vehiculo[],
    ordenes: [
      { id: "o1", numero: 1, vehiculo_id: "v1", estado: "recibido", creado_en: "2026-11-30T12:00:00Z" },
      { id: "o2", numero: 2, vehiculo_id: "v2", estado: "terminado", creado_en: "2026-11-20T12:00:00Z", terminado_en: "2026-11-25T12:00:00Z" },
      { id: "o3", numero: 3, vehiculo_id: "v3", estado: "terminado", creado_en: "2026-01-01T12:00:00Z", terminado_en: "2026-01-02T12:00:00Z" },
    ] as Orden[],
  };
  const unaAna = { ...datos, clientes: datos.clientes.slice(0, 2) };
  const ver = (t: string, d = unaAna) => {
    const r = destinoDe(t, d, AHORA);
    return r && [r.orden.id, r.pedido];
  };

  it("encuentra el vehículo y deja solo el trabajo", () => {
    expect(ver("Hoy le cambié las pastillas al Suzuki de Ana Soto.")).toEqual(["o1", "Hoy le cambié las pastillas."]);
    expect(ver("Cambié el aceite del auto patente B.B.C.L.45")).toEqual(["o1", "Cambié el aceite"]);
    expect(ver("Ana Soto me pagó 50 mil en efectivo")).toEqual(["o1", "me pagó 50 mil en efectivo"]);
    // Terminada hace poco: el pago suele llegar después.
    expect(ver("Luis Pérez me pagó 80 mil por la Hilux")?.[0]).toBe("o2");
  });

  it("si hay dudas, no elige ninguno", () => {
    for (const t of ["Le cambié las pastillas al Suzuki", "Ana me pagó 50 mil", "Luis Pérez me pagó 80 mil", "Cambié la batería", "Cambié el aceite al Toyota de Ana Soto"]) expect(ver(t), t).toBeNull();
    expect(ver("Le cambié las pastillas al Suzuki de Ana Soto", datos)).toBeNull();
    // La última visita es muy antigua.
    expect(ver("Cambié el aceite al Kia de Luis Pérez")).toBeNull();
  });

  it("no confunde un reporte con un ingreso, una búsqueda o una pregunta", () => {
    const habla = (t: string) => hablaDeUnVehiculo(t, interpretar(t, otra));
    for (const t of ["Hoy le cambié las pastillas al Suzuki de Ana Soto", "Ana Soto me pagó 50 mil en efectivo", "Hay que cambiar los discos al Suzuki de Ana Soto"]) expect(habla(t), t).toBe(true);
    for (const t of ["Nueva orden, cliente Ana Soto, cambiar pastillas", "Buscar BBCL 45", "¿Cuánto cobré por cambiar pastillas?", "¿Por qué vibra al frenar?", "¿Qué autos tengo?"]) expect(habla(t), t).toBe(false);
    expect([esReporte("Cambié la batería"), esReporte("Cambiar la batería")]).toEqual([true, false]);
  });

  it("busca aunque el texto tenga comillas", () => {
    expect(interpretar("«Buscar BBCL 45»", otra).acciones).toEqual([{ tipo: "buscar", consulta: "BBCL 45" }]);
    expect(interpretar("Buscar BBCL 45»", otra).acciones).toEqual([{ tipo: "buscar", consulta: "BBCL 45" }]);
  });

  it("funciona con los datos de ejemplo", () => {
    expect(destinoDe("Cambié la correa de la patente PBCL 45", datosDemo())?.orden.id).toBe("demo-o3");
  });
});
