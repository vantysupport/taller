import { describe, expect, it } from "vitest";
import { consultaDeIA, leerConsulta, responderConsulta } from "../src/lib/consultas";
import { cuentaDeOrden, detectarCobro } from "../src/lib/cuentas";
import { categoriaDe, detectarGasto } from "../src/lib/gastos";
import { describirAlta, ordenDe } from "../src/lib/historial";
import { completarDatos, quitarEnCascada } from "../src/lib/repo";
import { PERFIL_INICIAL, type CategoriaGasto, type Datos, type Gasto } from "../src/lib/tipos";

// Martes 1 de diciembre de 2026, a las 15:00 de este equipo.
const AHORA = new Date(2026, 11, 1, 15, 0).getTime();
const fecha = (mes: number, dia: number, hora = 10) => new Date(2026, mes - 1, dia, hora).toISOString();
const gasto = (id: string, monto: number, categoria: CategoriaGasto, detalle: string, creado_en: string, orden_id: string | null = null): Gasto => ({ id, monto, categoria, detalle, creado_en, orden_id });

describe("gastos dictados", () => {
  const leer = (t: string) => {
    const g = detectarGasto(t, AHORA);
    return g && ("duda" in g ? g.duda : [g.monto, g.detalle, g.categoria, ...(g.resto ? [g.resto] : [])]);
  };

  it("entiende el monto al comienzo o al final", () => {
    const casos: [string, unknown[]][] = [
      ["Gasté 20 mil en repuestos", [20000, "Repuestos", "repuestos"]],
      ["gaste $20.000 pesos en bencina.", [20000, "Bencina", "otro"]],
      ["Gasté 5000 en guantes", [5000, "Guantes", "insumos"]],
      ["Compré un filtro de aceite por 15 mil", [15000, "Filtro de aceite", "repuestos"]],
      ["Compré 2 filtros por 15 mil", [15000, "2 filtros", "repuestos"]],
      ["Compré 1000 tornillos por 20 mil", [20000, "1000 tornillos", "otro"]],
      ["Compré un taladro, me costó 45.000", [45000, "Taladro", "herramientas"]],
      ["Compré un filtro y una correa por 35 mil pesos", [35000, "Filtro y una correa", "repuestos"]],
      ["Pagué 300 mil de arriendo", [300000, "Arriendo", "arriendo"]],
      ["Pagué la luz, 35 mil", [35000, "Luz", "servicios"]],
      ["Pagamos el sueldo del ayudante 400 mil", [400000, "Sueldo del ayudante", "sueldos"]],
      ["Anota un gasto de 12 lucas en aceite", [12000, "Aceite", "insumos"]],
    ];
    for (const [t, esperado] of casos) expect(leer(t), t).toEqual(esperado);
  });

  it("no confunde años ni cantidades con dinero", () => {
    for (const t of ["Compré un filtro para el Toyota 2018", "Compré 4 ampolletas", "Gasté en repuestos", "Compré un filtro"]) expect(leer(t), t).toBeNull();
    expect(leer("Compré un filtro para el Toyota 2018 por 15 mil")).toEqual([15000, "Filtro para el Toyota 2018", "repuestos"]);
  });

  it("ante la duda no guarda nada", () => {
    expect(leer("Gasté 20 mil en filtros y 15 mil en aceite")).toBe("varios");
    expect(leer("Gasté 20 mil en filtros y compré aceite por 15 mil")).toBe("varios");
    expect(leer("Compré 4 ampolletas a 1.500 cada una")).toBe("unidad");
    expect(leer("Gasté 20 mil")).toBe("detalle");
    for (const t of ["No gasté 20 mil en repuestos", "Voy a comprar un filtro por 15 mil", "Hay que comprar un filtro de 15 mil", "¿Gasté 20 mil en repuestos?", "El cliente compró un filtro por 15 mil", "Gasta mucho aceite", "Cambié las pastillas gastadas"]) {
      expect(leer(t), t).toBeNull();
    }
  });

  it("separa el gasto de lo demás que se cuenta", () => {
    expect(leer("Cambié el aceite y gasté 20 mil en filtros")).toEqual([20000, "Filtros", "repuestos", "Cambié el aceite"]);
    expect(leer("Gasté 20 mil en filtros y cambié el aceite")).toEqual([20000, "Filtros", "repuestos", "cambié el aceite"]);
    expect(leer("El cliente me pagó 50 mil en efectivo y compré un filtro por 15 mil")).toEqual([15000, "Filtro", "repuestos", "El cliente me pagó 50 mil en efectivo"]);
    // Lo que paga el cliente no es un gasto, y al revés.
    for (const t of ["Me pagó 50 mil en efectivo", "El cliente pagó 50 mil", "Cobré 50 mil"]) expect(leer(t), t).toBeNull();
    for (const t of ["Gasté 20 mil en repuestos", "Compré un filtro por 15 mil", "Pagué 300 mil de arriendo"]) expect(detectarCobro(t), t).toBeNull();
  });

  it("guarda el día que se dijo, sin cambiarlo por un mes", () => {
    const dia = (t: string) => {
      const g = detectarGasto(t, AHORA);
      return g && !("duda" in g) ? [g.fecha && new Date(g.fecha).toLocaleDateString("sv"), g.detalle] : g;
    };
    expect(dia("Ayer gasté 20 mil en repuestos")).toEqual(["2026-11-30", "Repuestos"]);
    expect(dia("Gasté 20 mil en repuestos ayer")).toEqual(["2026-11-30", "Repuestos"]);
    expect(dia("El 15 de noviembre compré un taladro por 45 mil")).toEqual(["2026-11-15", "Taladro"]);
    expect(dia("Compré un taladro por 45 mil el lunes")).toEqual(["2026-11-30", "Taladro"]);
    // Hoy se guarda con la hora actual.
    expect(dia("Hoy gasté 20 mil en repuestos")).toEqual([null, "Repuestos"]);
    expect(dia("Pagué 300 mil del arriendo de noviembre")).toEqual([null, "Arriendo de noviembre"]);
  });

  it("propone el tipo", () => {
    const casos: [string, CategoriaGasto][] = [
      ["Luz", "servicios"], ["La luz del taller", "servicios"], ["Cuenta de agua", "servicios"], ["Bomba de agua", "repuestos"], ["Filtro de aceite", "repuestos"],
      ["Aceite 5W30", "insumos"], ["Juego de llaves", "herramientas"], ["Almuerzo", "otro"],
    ];
    for (const [t, c] of casos) expect(categoriaDe(t), t).toBe(c);
  });
});

const orden = (numero: number, v: string, c: string, mas = {}) => ({ id: `o${numero}`, numero, vehiculo_id: v, cliente_id: c, estado: "recibido", valor: 100000, terminado_en: null, entregado_en: null, creado_en: fecha(12, 1), ...mas });
const d = {
  perfil: PERFIL_INICIAL,
  clientes: [{ id: "ana", nombre: "Ana Soto", telefono: "912345678" }, { id: "julio", nombre: "Julio Pérez", telefono: "987654321" }],
  vehiculos: [
    { id: "swift", cliente_id: "ana", marca: "Suzuki", modelo: "Swift", placa: "BBCL45", anio: 2018, color: "Rojo" },
    { id: "hilux", cliente_id: "julio", marca: "Toyota", modelo: "Hilux", placa: "KKLL22", anio: 2020, color: "Blanco" },
  ],
  ordenes: [orden(1, "swift", "ana"), orden(2, "hilux", "julio")],
  trabajos: [{ id: "t", orden_id: "o1", titulo: "Cambiar pastillas", estado: "hecho", hecho_en: fecha(12, 1), creado_en: fecha(12, 1), piezas: [], mano_obra: 30000, repuestos: 45000 }],
  pagos: [
    { id: "p1", orden_id: "o1", monto: 80000, metodo: "efectivo", nota: null, creado_en: fecha(12, 1) },
    { id: "p2", orden_id: "o2", monto: 10000, metodo: "efectivo", nota: null, creado_en: fecha(11, 10) },
  ],
  eventos: [], fotos: [],
  citas: [],
  gastos: [
    gasto("g1", 25000, "repuestos", "Pastillas delanteras", fecha(12, 1, 11), "o1"),
    { ...gasto("g2", 0, "insumos", "Aceite 5W30", fecha(12, 1, 12)), monto: "12000.00" as unknown as number },
    gasto("g3", 300000, "arriendo", "Arriendo del taller", fecha(11, 5)),
  ],
} as unknown as Datos;

describe("preguntas sobre gastos", () => {
  const preguntar = (texto: string, datos = d, abierta: string | null = null) => {
    const c = leerConsulta(texto, datos, AHORA);
    return c && responderConsulta(c, datos, abierta, AHORA);
  };

  it("suma lo anotado, por fecha y por tipo", () => {
    const esteMes = "Este mes gastaste $37.000: Aceite 5W30 $12.000; Pastillas delanteras $25.000.";
    for (const t of ["¿Cuánto gasté este mes?", "¿Cuáles son los gastos?", "gastos de este mes"]) expect(preguntar(t), t).toBe(esteMes);
    expect(preguntar("¿Qué compré hoy?")).toContain("Hoy gastaste $37.000");
    expect(preguntar("¿Cuánto gasté el mes pasado?")).toBe("El mes pasado gastaste $300.000: Arriendo del taller $300.000.");
    expect(preguntar("¿Cuánto gasté en arriendo en noviembre?")).toBe("En noviembre gastaste $300.000 en arriendo: Arriendo del taller $300.000.");
    expect(preguntar("¿Cuánto gasté en herramientas este mes?")).toBe("Este mes no hay gastos anotados en herramientas.");
    expect(preguntar("¿Cuánto gasté ayer?")).toBe("Ayer no hay gastos anotados.");
  });

  it("dice cuál fue el último o el primer gasto, y no el total", () => {
    for (const t of ["¿Cuál fue el último gasto?", "¿Cuál fue la última compra?"]) expect(preguntar(t), t).toBe("El último gasto fue de $12.000 en aceite 5W30, hoy a las 12:00.");
    expect(preguntar("¿Cuál fue el primer gasto?")).toBe("El primer gasto fue de $300.000 en arriendo del taller, el 5 de noviembre.");
    expect(preguntar("¿Cuál fue el primer gasto de hoy?")).toContain("$25.000 en pastillas delanteras, hoy a las 11:00. Fue para Suzuki Swift de Ana Soto.");
  });

  it("busca lo que se compró y para qué vehículo", () => {
    expect(preguntar("¿Cuánto gasté en aceite?")).toBe("En total gastaste $12.000 en «aceite»: Aceite 5W30 $12.000.");
    // Si no está, no responde con el total de todo.
    expect(preguntar("¿Cuánto gasté en bencina?")).toBe("Todavía no hay gastos anotados en «bencina».");
    expect(preguntar("¿Cuánto gasté en el Suzuki de Ana Soto?")).toBe("Suzuki Swift de Ana Soto: en total gastaste $25.000: Pastillas delanteras $25.000.");
    expect(preguntar("¿Cuánto gasté en este auto?", d, "o1")).toContain("Suzuki Swift de Ana Soto: en total gastaste $25.000");
    expect(preguntar("¿Cuánto gasté en aceite en el Suzuki de Ana Soto?")).toBe("Suzuki Swift de Ana Soto: todavía no hay gastos anotados en «aceite».");
  });

  it("no mezcla lo que gastó el taller con los precios del cliente", () => {
    expect(preguntar("¿Cuánto hay en mano de obra este mes?")).toBe("Este mes, en los trabajos hechos, los precios para el cliente suman $45.000 en repuestos y $30.000 en mano de obra.");
    const r = preguntar("¿Cuánto me salieron los repuestos del Swift?");
    expect(r).toContain("gastaste $25.000 en repuestos");
    expect(r).toContain("los precios para el cliente suman $45.000 en repuestos");
  });

  it("la ganancia es lo cobrado menos lo gastado, y solo si hay gastos", () => {
    expect(preguntar("¿Cuánto gané este mes?")).toBe("Este mes cobraste $80.000 y gastaste $37.000. Te quedan $43.000, según lo anotado.");
    expect(preguntar("¿Cuánto gané el mes pasado?")).toBe("El mes pasado cobraste $10.000 y gastaste $300.000. Gastaste $290.000 más de lo que cobraste, según lo anotado.");
    expect(preguntar("¿Cuánto gané este mes?", { ...d, gastos: [] })).toBe("Este mes cobraste $80.000. No hay gastos anotados, así que todavía no puedo calcular la ganancia.");
    expect(preguntar("Resumen de hoy")).toContain("cobraste $80.000 y gastaste $37.000");
  });

  it("con la IA también respeta el tipo y lo que se nombró", () => {
    const ia = (texto: string, sobre: string) => responderConsulta(consultaDeIA("gastos", sobre, texto, AHORA), d, null, AHORA);
    expect(ia("¿Cuánta plata se me fue en arriendo en noviembre?", "arriendo")).toContain("gastaste $300.000 en arriendo");
    expect(ia("¿Cuánta plata se me fue en aceite?", "aceite")).toContain("$12.000 en «aceite»");
  });

  it("las preguntas de mecánica siguen su camino", () => {
    for (const t of ["¿Por qué gasta tanto aceite?", "¿Cuánto gasto de aceite es normal?", "¿Por qué están gastadas las pastillas?", "Gasté 20 mil en repuestos", "Compré un filtro por 15 mil"]) expect(leerConsulta(t, d, AHORA), t).toBeNull();
  });
});

describe("cómo se guardan", () => {
  it("no cambian lo que debe el cliente ni agregan registros al historial", () => {
    expect(cuentaDeOrden(d.ordenes[0], d)).toMatchObject({ total: 100000, pagado: 80000, saldo: 20000 });
    expect(describirAlta("gastos", d.gastos)).toBeNull();
    expect(ordenDe("gastos", d.gastos[0], d.ordenes)).toBeNull();
  });

  it("si se borra la visita o el cliente, el gasto se conserva", () => {
    for (const [tabla, id] of [["ordenes", "o1"], ["vehiculos", "swift"], ["clientes", "ana"]] as const) {
      const sin = quitarEnCascada(d, tabla, id);
      expect(sin.pagos.map((p) => p.id), tabla).toEqual(["p2"]);
      expect(sin.gastos.map((g) => [g.id, g.orden_id]), tabla).toEqual([["g1", null], ["g2", null], ["g3", null]]);
    }
    expect(quitarEnCascada(d, "gastos", "g1").gastos).toHaveLength(2);
  });

  it("los datos guardados antes siguen sirviendo", () => {
    const { gastos: _, ...antes } = d;
    expect(completarDatos(antes as Datos).gastos).toEqual([]);
  });
});
