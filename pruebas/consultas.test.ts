import { describe, expect, it } from "vitest";
import type { Contexto } from "../src/lib/acciones";
import { consultaDeIA, leerConsulta, leerPeriodo, responderConsulta } from "../src/lib/consultas";
import { convertir } from "../src/lib/ia";
import { interpretar } from "../src/lib/interprete";
import { contextoParaIA, leerSalida } from "../src/lib/protocolo";
import { completarDatos } from "../src/lib/repo";
import { PERFIL_INICIAL, type Datos } from "../src/lib/tipos";
import { textoHablado } from "../src/lib/voz";

// Martes 1 de diciembre de 2026, a las 15:00 de este equipo.
const AHORA = new Date(2026, 11, 1, 15, 0).getTime();
const fecha = (mes: number, dia: number, hora = 10, minuto = 0) => new Date(2026, mes - 1, dia, hora, minuto).toISOString();

const cliente = (id: string, nombre: string, telefono = "987654321") => ({ id, nombre, telefono, tipo: null, creado_en: fecha(10, 1) });
const vehiculo = (id: string, cliente_id: string, marca: string, modelo: string, placa: string) => ({
  id, cliente_id, marca, modelo, placa, tipo: "sedan", anio: 2018, color: "Rojo", km: 45000, motor: null, combustible: null, vin: null,
});
const orden = (numero: number, v: string, c: string, creado_en: string, mas = {}) => ({
  id: `o${numero}`, numero, vehiculo_id: v, cliente_id: c, estado: "recibido", motivo: null, diagnostico: null, valor: null, iniciado_en: null, terminado_en: null, entregado_en: null, creado_en, ...mas,
});
const trabajo = (id: string, orden_id: string, titulo: string, mas = {}) => ({
  id, orden_id, titulo, detalle: null, piezas: [], estado: "pendiente", urgente: false, mano_obra: 0, repuestos: 0, iniciado_en: null, hecho_en: null, creado_en: fecha(12, 1), ...mas,
});

const d = {
  perfil: PERFIL_INICIAL,
  clientes: [cliente("ana", "Ana Soto"), cliente("julio", "Julio Pérez"), cliente("susana", "Susana Ventura"), cliente("ana2", "Ana Rojas")],
  vehiculos: [
    vehiculo("swift", "ana", "Suzuki", "Swift", "BBCL45"), vehiculo("hilux", "julio", "Toyota", "Hilux", "KKLL22"),
    vehiculo("yaris", "susana", "Toyota", "Yaris", "ZZXX11"),
  ],
  ordenes: [
    orden(1, "hilux", "julio", fecha(11, 10), { estado: "terminado", terminado_en: fecha(11, 12, 18), valor: 200000 }),
    orden(2, "yaris", "susana", fecha(11, 30, 9, 15), { estado: "terminado", terminado_en: fecha(12, 1, 11, 30) }),
    orden(3, "swift", "ana", fecha(12, 1, 10, 30), { motivo: "Vibra al frenar" }),
    // Es la más nueva, pero está cancelada.
    orden(4, "hilux", "julio", fecha(12, 1, 12), { estado: "cancelado", valor: 999000 }),
  ],
  trabajos: [
    trabajo("t1", "o1", "Cambiar embrague", { estado: "hecho", hecho_en: fecha(11, 12) }),
    trabajo("t2", "o2", "Cambiar batería", { estado: "hecho", hecho_en: fecha(12, 1, 11), mano_obra: "15000", repuestos: "70000" }),
    trabajo("t3", "o3", "Cambiar pastillas delanteras", { mano_obra: 30000, repuestos: 45000 }),
  ],
  pagos: [
    { id: "p1", orden_id: "o1", monto: 150000, metodo: "transferencia", nota: null, creado_en: fecha(11, 12) },
    { id: "p2", orden_id: "o2", monto: "85000", metodo: "efectivo", nota: null, creado_en: fecha(12, 1, 11, 40) },
    { id: "p3", orden_id: "o3", monto: 25000, metodo: "transferencia", nota: null, creado_en: fecha(12, 1, 13) },
  ],
  eventos: [{ id: "e1", orden_id: "o3", tipo: "nota", texto: "La dueña llama en la tarde", creado_en: fecha(12, 1, 11) }],
  fotos: [], gastos: [], citas: [],
} as unknown as Datos;

const preguntar = (texto: string, abierta: string | null = null) => {
  const c = leerConsulta(texto, d, AHORA);
  return c && responderConsulta(c, d, abierta, AHORA);
};

describe("vehículos", () => {
  it("responde cuál fue el último, sin contar las órdenes canceladas", () => {
    for (const t of ["¿Cuál fue el último carro recibido?", "último auto recibido", "Dime el último vehículo que llegó", "cuál es el último auto que ingresó", "¿Cuál fue el último auto?"]) {
      expect(preguntar(t), t).toBe("El último vehículo recibido es Suzuki Swift de Ana Soto, patente BBCL·45. Llegó hoy a las 10:30. Motivo: Vibra al frenar.");
    }
    expect(preguntar("¿Cuál fue el último auto terminado?")).toBe("El último vehículo terminado es Toyota Yaris de Susana Ventura, patente ZZXX·11. Se terminó hoy a las 11:30.");
    expect(preguntar("¿Cuál fue el último Toyota recibido?")).toContain("Toyota Yaris de Susana Ventura");
    expect(preguntar("¿Cuál fue el último auto recibido la semana pasada?")).toBe("La semana pasada no recibiste vehículos.");
  });

  it("no confunde el primero con el último", () => {
    const primero = "El primer vehículo recibido es Toyota Hilux de Julio Pérez, patente KKLL·22. Llegó el 10 de noviembre.";
    for (const t of ["¿Cuál fue el primer carro que llegó?", "cuál fue el primer auto recibido", "¿Qué carro llegó primero?", "primer auto recibido", "¿Cuál es el auto más antiguo que ingresó?"]) {
      expect(preguntar(t), t).toBe(primero);
      expect(preguntar(t), t).toBe(primero);
    }
    expect(preguntar("¿Qué auto llegó último?")).toContain("El último vehículo recibido es Suzuki Swift");
    expect(preguntar("¿Cuál fue el primer carro que llegó hoy?")).toContain("El primer vehículo recibido hoy es Suzuki Swift");
    expect(preguntar("¿Cuál fue el primer auto terminado?")).toContain("El primer vehículo terminado es Toyota Hilux");
    expect(preguntar("¿Cuál fue el primer cobro?")).toContain("El primer cobro fue de $150.000");
    expect(preguntar("¿Cuándo fue la primera visita de Julio Pérez?")).toContain("La primera fue el 10 de noviembre");
    // Aunque la IA elija «último», la app lee lo que se preguntó.
    expect(responderConsulta(consultaDeIA("ultimo_recibido", "", "¿Cuál fue el primer carro que llegó?", AHORA), d, null, AHORA)).toBe(primero);
    expect(responderConsulta(consultaDeIA("ultimo_recibido", "", "¿Qué auto entró recién?", AHORA), d, null, AHORA)).toContain("El último vehículo recibido");
  });

  it("si no sabe calcular algo, no responde otra cosa", () => {
    for (const t of ["¿Cuál fue el penúltimo auto recibido?", "¿Cuál fue el segundo carro que llegó?", "¿Cuál fue el primer y el último auto recibido?", "¿Cuál fue el cobro más alto?", "¿Cuánto cobré en promedio este mes?"]) {
      const c = leerConsulta(t, d, AHORA) ?? consultaDeIA("ultimo_cobro", "", t, AHORA);
      expect(responderConsulta(c, d, null, AHORA), t).toContain("Todavía no sé responder eso");
    }
    // Las deudas ya salen de mayor a menor.
    expect(preguntar("¿Quién me debe más?")).toContain("Te deben");
    // Un cliente puede llamarse Segundo.
    const con = { ...d, clientes: d.clientes.map((c) => (c.id === "julio" ? { ...c, nombre: "Segundo Pérez" } : c)) };
    expect(responderConsulta(leerConsulta("¿Cuánto debe Segundo Pérez?", con, AHORA)!, con, null, AHORA)).toContain("debe $50.000");
    for (const t of ["Primero cambié el aceite y después llegó el cliente", "El primer auto recibido quedó con ruido"]) expect(leerConsulta(t, d, AHORA), t).toBeNull();
  });

  it("cuenta los recibidos y los terminados por fecha", () => {
    expect(preguntar("¿Cuántos autos recibí hoy?")).toBe("Hoy recibiste 1 vehículo: Suzuki Swift de Ana Soto.");
    for (const t of ["¿Cuántos clientes atendí hoy?", "¿A cuánta gente atendí hoy?"]) expect(preguntar(t), t).toContain("Hoy recibiste 1 vehículo");
    expect(preguntar("¿Cuántos clientes tengo?")).toBe("Tienes 4 clientes registrados: 4 nuevos y 0 antiguos.");
    expect(preguntar("¿Cuántos autos llegaron ayer?")).toBe("Ayer recibiste 1 vehículo: Toyota Yaris de Susana Ventura.");
    expect(preguntar("¿Qué autos terminé el mes pasado?")).toBe("El mes pasado terminaste 1 vehículo: Toyota Hilux de Julio Pérez.");
    expect(preguntar("¿Cuántos autos recibí el 10 de noviembre?")).toBe("El 10 de noviembre recibiste 1 vehículo: Toyota Hilux de Julio Pérez.");
  });

  it("responde sobre el vehículo abierto o el que se nombra", () => {
    expect(preguntar("¿Qué tiene el carro?", "o3")).toBe("Suzuki Swift de Ana Soto. Motivo: Vibra al frenar. Pendiente: Cambiar pastillas delanteras.");
    expect(preguntar("¿Qué se le hizo al auto de Susana Ventura?", "o3")).toBe("Toyota Yaris de Susana Ventura. Hecho: Cambiar batería.");
    expect(preguntar("¿En qué etapa está el auto?", "o3")).toBe("Suzuki Swift de Ana Soto: recibido.");
    expect(preguntar("¿Cuánto tiempo lleva el auto?", "o3")).toBe("Suzuki Swift de Ana Soto: lleva 1 día en el taller. Llegó hoy.");
    expect(preguntar("¿Cuánto tiempo estuvo el auto de Susana Ventura?") ?? preguntar("¿Cuánto tiempo lleva el auto de Susana Ventura?")).toContain("estuvo 2 días en el taller. Llegó ayer y se terminó hoy.");
    expect(preguntar("¿Cuál es el teléfono de Julio Pérez?")).toBe("Julio Pérez, teléfono 987654321. Tiene: Toyota Hilux, patente KKLL·22.");
    expect(preguntar("¿Cuándo vino Julio Pérez?")).toContain("La última fue el 10 de noviembre. Se hizo: Cambiar embrague.");
    expect(preguntar("¿Cuánto tiempo lleva el auto?")).toContain("¿De qué vehículo?");
  });

  it("la etapa solo aparece si se pregunta por ella", () => {
    for (const t of ["¿Qué tiene el carro?", "¿Cómo está el carro?", "¿Cuánto debe?", "¿De quién es el auto?", "¿Cuál es la patente del auto?"]) expect(preguntar(t, "o3"), t).not.toMatch(/recibido|terminado|etapa/i);
  });
});

describe("dinero, en pesos chilenos", () => {
  it("suma los cobros por fecha y por medio de pago", () => {
    expect(preguntar("¿Cuánto cobré hoy?")).toBe("Hoy cobraste $110.000 en 2 pagos: efectivo $85.000; transferencia $25.000.");
    expect(preguntar("cuánto cobré el mes pasado")).toBe("El mes pasado cobraste $150.000 en 1 pago.");
    expect(preguntar("¿Cuánto cobré en noviembre?")).toBe("En noviembre cobraste $150.000 en 1 pago.");
    expect(preguntar("¿Cuánta plata cobré?")).toBe("Hoy cobraste $110.000 y este mes $110.000.");
    expect(preguntar("¿Cuánto cobré ayer?")).toBe("Ayer no hay cobros anotados.");
    expect(preguntar("¿Cuál fue el último pago?")).toBe("El último cobro fue de $25.000, transferencia, hoy a las 13:00. Es del Suzuki Swift de Ana Soto.");
  });

  it("dice quién debe y cuánto", () => {
    expect(preguntar("¿Quién me debe?")).toBe("Te deben $100.000 en total: Julio Pérez $50.000; Ana Soto $50.000.");
    expect(preguntar("¿Cuánto me deben?")).toContain("Te deben $100.000");
    expect(preguntar("¿Cuánto debe?", "o3")).toBe("Suzuki Swift de Ana Soto: el total es $75.000, ha pagado $25.000 y debe $50.000.");
    expect(preguntar("¿Cuánto debe Julio Pérez?", "o3")).toBe("Toyota Hilux de Julio Pérez: el total es $200.000, ha pagado $150.000 y debe $50.000.");
    for (const t of ["¿Cuánto me falta por cobrarle a Julio?", "¿Cuánto falta cobrarle a Julio?"]) expect(preguntar(t), t).toContain("debe $50.000");
    // Aunque la IA elija «cobros», lo que falta cobrar no es lo cobrado.
    expect(responderConsulta(consultaDeIA("cobros", "Julio", "¿Cuánto tengo pendiente con Julio?", AHORA), d, null, AHORA)).toContain("debe $50.000");
    expect(preguntar("¿Cuánto debe Susana Ventura?")).toContain("no debe nada");
    expect(preguntar("¿Cuánto le cobré a Julio?")).toBe("Toyota Hilux de Julio Pérez: cobraste $150.000 en 1 pago.");
  });

  it("separa repuestos y mano de obra, sin inventar gastos ni ganancias", () => {
    const cliente = "los precios para el cliente suman $70.000 en repuestos y $15.000 en mano de obra.";
    expect(preguntar("¿Cuánto hay en mano de obra este mes?")).toBe(`Este mes, en los trabajos hechos, ${cliente}`);
    expect(preguntar("¿Cuánto gasté este mes?")).toBe("Este mes no hay gastos anotados.");
    expect(preguntar("¿Cuánto me salieron los repuestos del Yaris?")).toBe(`Toyota Yaris de Susana Ventura: todavía no hay gastos anotados en repuestos. En los trabajos hechos, ${cliente}`);
    expect(preguntar("¿Cuánto gané hoy?")).toBe("Hoy cobraste $110.000. No hay gastos anotados, así que todavía no puedo calcular la ganancia.");
  });

  it("los precios adicionales del historial cuentan en la deuda y en los gastos", () => {
    const con = { ...d, eventos: [...d.eventos, { id: "e2", orden_id: "o3", tipo: "nota" as const, texto: "Se arregló el foco", precio: 12000, creado_en: fecha(12, 1, 12) }] };
    const responde = (t: string) => responderConsulta(leerConsulta(t, con, AHORA)!, con, "o3", AHORA);
    expect(responde("¿Cuánto debe?")).toBe("Suzuki Swift de Ana Soto: el total es $87.000, ha pagado $25.000 y debe $62.000.");
    expect(responde("¿Cuánto me deben?")).toContain("Te deben $112.000");
    expect(responde("¿Cuánto hay en mano de obra este mes?")).toContain("Además, hay $12.000 en precios adicionales del historial.");
    // Un precio no es un pago recibido.
    expect(responde("¿Cuánto cobré hoy?")).toContain("$110.000");
  });

  it("hace el resumen del día", () => {
    expect(preguntar("Resumen de hoy")).toBe("Hoy recibiste 1 vehículo, terminaste 1 vehículo, cobraste $110.000 y gastaste $0. Por cobrar hay $100.000.");
  });

  it("usa pesos aunque se haya guardado otro símbolo, y los dice en voz alta", () => {
    expect(completarDatos({ ...d, perfil: { ...PERFIL_INICIAL, moneda: "US$", decimales: 2, nombre_taller: "Mi taller" } }).perfil).toMatchObject({ moneda: "$", decimales: 0, nombre_taller: "Mi taller" });
    expect(textoHablado("Hoy cobraste $85.000.")).toBe("Hoy cobraste 85.000 pesos.");
    expect(textoHablado("Son $1.000.000 en total.")).toBe("Son 1.000.000 de pesos en total.");
    expect(textoHablado("Te deben $0 y $1.250.000.")).toBe("Te deben 0 pesos y 1.250.000 pesos.");
  });
});

describe("ante la duda, no inventa", () => {
  it("si el nombre no existe o hay varios, lo dice", () => {
    expect(preguntar("¿Cuánto le cobré a Pedro?")).toBe("No encontré «Pedro» en los registros.");
    // Sin la IA no se sabe qué es «Pedro», así que no se responde el total general.
    expect(preguntar("¿Cuánto debe Pedro?")).toBeNull();
    expect(responderConsulta(consultaDeIA("cuenta", "Pedro", "¿Cuánto debe Pedro?", AHORA), d, "o3", AHORA)).toBe("No encontré «Pedro» en los registros.");
    expect(preguntar("¿Cuál es el teléfono de Ana?")).toContain("Encontré varios");
    expect(preguntar("¿En qué etapa está el Toyota?")).toContain("Encontré varios");
  });

  it("lo que cuenta algo no es una pregunta", () => {
    for (const t of [
      "El último auto recibido quedó con ruido", "Cobré 50 mil en efectivo", "Me pagó 50 mil en efectivo", "El valor total es 150 mil", "Cambié las pastillas", "Cuando llegó el auto estaba sucio",
      "El cliente debe volver mañana", "Nota: cobrar el saldo", "Gasta mucho aceite", "Cambiar las pastillas gastadas", "El auto está terminado",
    ]) expect(leerConsulta(t, d, AHORA), t).toBeNull();
  });

  it("las preguntas de mecánica y los precios de un trabajo siguen su camino", () => {
    for (const t of [
      "¿Cuánto cobré por cambiar pastillas en Toyota?", "¿Cuánto cobré por la batería?", "¿Por qué vibra al frenar?", "¿Por qué están gastadas las pastillas?", "¿Cuánto tiempo demora cambiar un embrague?",
      "¿Para qué sirve el alternador?", "¿Me escuchas?", "¿Qué falta?", "Muéstrame el historial de Ana Soto", "Buscar BBCL 45", "¿Cuántos kilómetros dura una correa?",
    ]) expect(leerConsulta(t, d, AHORA), t).toBeNull();
  });

  it("entiende las fechas y no las cambia por otras", () => {
    const dias = (t: string) => {
      const p = leerPeriodo(t, AHORA).periodo;
      return p && [new Date(p.desde).toLocaleDateString("sv"), new Date(p.hasta).toLocaleDateString("sv")];
    };
    expect(dias("esta semana")).toEqual(["2026-11-30", "2026-12-07"]);
    expect(dias("la semana pasada")).toEqual(["2026-11-23", "2026-11-30"]);
    expect(dias("este ano")).toEqual(["2026-01-01", "2027-01-01"]);
    expect(dias("el lunes")).toEqual(["2026-11-30", "2026-12-01"]);
    expect(dias("el martes")).toEqual(["2026-11-24", "2026-11-25"]);
    expect(dias("el 24 de diciembre")).toEqual(["2025-12-24", "2025-12-25"]);
    expect(dias("el auto de julio")).toBeNull();
    for (const t of ["¿Cuánto cobré hace dos semanas?", "¿Cuánto cobré entre el 1 y el 15 de noviembre?", "¿Cuánto cobré el 31 de febrero?", "¿Cuánto cobré hoy y ayer?"]) {
      expect(preguntar(t) ?? responderConsulta(consultaDeIA("cobros", "", t, AHORA), d, null, AHORA), t).toContain("No entendí bien la fecha");
    }
  });
});

describe("con la IA", () => {
  const contexto: Contexto = {
    pantalla: "orden", faltantes: [], taller: [],
    orden: { numero: 3, vehiculo: "Suzuki Swift", estado: "recibido", motivo: "Vibra al frenar", trabajos: [{ id: "t3", titulo: "Cambiar pastillas delanteras", estado: "pendiente", piezas: [] }] },
  };
  const salida = (mas: object) => leerSalida({ respuesta: "", ficha: {}, trabajos: [], ...mas })!;

  it("no recibe la etapa ni los montos", () => {
    expect(JSON.stringify(contextoParaIA(contexto))).not.toContain("recibido");
  });

  it("solo elige el tema: la respuesta inventada se descarta", () => {
    const r = convertir(salida({ respuesta: "Cobraste $999.", consulta: { tema: "cobros", sobre: "" } }), "¿Cómo anduvo la caja hoy?", contexto);
    expect(r).toMatchObject({ respuesta: "", acciones: [{ tipo: "consulta", consulta: { tema: "cobros", periodo: { nombre: "hoy" } } }] });
    expect(r?.ia).toBeUndefined();
  });

  it("no usa un nombre que no se dijo ni un tema inventado", () => {
    expect(consultaDeIA("cuenta", "Julio Pérez", "¿Cuánto queda por pagar?", AHORA)).toMatchObject({ sobre: "" });
    expect(consultaDeIA("cuenta", "Julio Pérez", "¿Cuánta plata falta de Julio Pérez?", AHORA)).toMatchObject({ sobre: "julio perez", periodo: null });
    expect(salida({ consulta: { tema: "borrar_todo", sobre: "" } }).consulta.tema).toBe("");
    expect(responderConsulta(consultaDeIA("otro", "", "¿Cuál es la dirección del cliente?", AHORA), d, "o3", AHORA)).toContain("No tengo ese dato registrado");
  });

  it("una frase que cuenta algo no se toma como pregunta", () => {
    // Sin la IA, una pregunta tampoco queda como nota.
    for (const t of ["Dime cómo va la caja de hoy", "Quiero saber cómo anda el taller", "El cliente pagó todo?"]) expect(interpretar(t, contexto).acciones, t).toEqual([]);
    expect(convertir(salida({ consulta: { tema: "cobros", sobre: "" } }), "El cliente viene mañana a pagar", contexto)).toBeNull();
  });

  it("no agrega avisos ni la etapa a las respuestas", () => {
    const responde = (respuesta: string, texto: string) => convertir(salida({ respuesta }), texto, contexto)?.respuesta;
    expect(responde("Sí, te escucho.", "¿Me escuchas?")).toBe("Sí, te escucho.");
    expect(responde("El carro está en la etapa de recibido. Puede ser un disco.", "¿Qué será ese ruido?")).toBe("Puede ser un disco.");
    expect(responde("El carro está en la etapa de recibido.", "¿Me escuchas?")).toBeUndefined();
    expect(responde("La dirección no está registrada.", "¿Cuál es la dirección?")).toBe("La dirección no está registrada.");
    // Si se pregunta por una falla peligrosa, la advertencia sí corresponde. Solo una vez.
    expect(responde("Puede ser un disco.", "¿Por qué vibra al frenar?")).toContain("no muevas el vehículo");
    expect(responde("Puede ser un disco. No muevas el vehículo.", "¿Por qué vibra al frenar?")?.match(/no muevas/gi)).toHaveLength(1);
  });
});
