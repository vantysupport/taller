import { describe, expect, it } from "vitest";
import { coincide, describirAlta, describirBaja, describirCambio, MAX_EVENTO, ordenDe, porDia, reparacionEmpezada } from "../src/lib/historial";
import { deCampoFecha, paraCampoFecha } from "../src/lib/texto";
import type { Cliente, Evento, Orden, Trabajo, Vehiculo } from "../src/lib/tipos";

const orden = { id: "o1", numero: 1, cliente_id: "c1", vehiculo_id: "v1", estado: "recibido", motivo: null, diagnostico: null, notas: null, km_ingreso: 1000, creado_en: "2026-11-30T12:00:00.000Z" } as Orden;
const trabajo = { id: "t1", orden_id: "o1", titulo: "Cambiar pastillas", estado: "pendiente", piezas: [], urgente: false, mano_obra: 0, repuestos: 0, detalle: null, hecho_en: null } as unknown as Trabajo;
const evento = (id: string, creado_en: string): Evento => ({ id, orden_id: "o1", tipo: "cambio", texto: id, creado_en });

describe("registro de cambios", () => {
  it("anota qué cambió, con el valor anterior y el nuevo", () => {
    expect(describirCambio("ordenes", orden, { estado: "terminado", entregado_en: null })).toBe("Estado: Recibido → Terminado");
    expect(describirCambio("trabajos", trabajo, { estado: "hecho", hecho_en: "2026-11-30T13:00:00.000Z" })).toBe("Trabajo «Cambiar pastillas». Estado: Pendiente → Hecho");
    expect(describirCambio("trabajos", trabajo, { mano_obra: 25000 })).toBe("Trabajo «Cambiar pastillas». Mano de obra: 0 → 25.000");
    expect(describirCambio("vehiculos", { marca: "Kia", placa: null } as Vehiculo, { placa: "BBCL45" })).toBe("Vehículo. Patente: sin dato → BBCL·45");
    expect(describirCambio("clientes", { nombre: "Ana" } as Cliente, { nombre: "Ana Soto" })).toBe("Cliente. Nombre: Ana → Ana Soto");
  });

  it("no anota nada si el valor es el mismo, aunque llegue con otro formato", () => {
    expect(describirCambio("ordenes", orden, { motivo: null, km_ingreso: 1000 })).toBeNull();
    expect(describirCambio("ordenes", orden, { creado_en: "2026-11-30T12:00:00+00:00" })).toBeNull();
    expect(describirCambio("trabajos", { ...trabajo, mano_obra: "25000.00" as unknown as number }, { mano_obra: 25000, piezas: [] })).toBeNull();
    expect(describirCambio("vehiculos", { foto: null } as Vehiculo, { foto: "f1" })).toBeNull();
    // Corregir el historial no genera más historial.
    expect(describirCambio("eventos", evento("a", orden.creado_en), { texto: "b" })).toBeNull();
  });

  it("si se agrega texto a una nota larga, muestra lo nuevo y respeta el máximo", () => {
    const notas = "Cliente avisa que el ruido aparece en frío. ".repeat(8).trim();
    expect(describirCambio("ordenes", { ...orden, notas }, { notas: `${notas}\nSe cambió la correa.` })).toBe("Notas, agregado: Se cambió la correa.");
    const todo = describirCambio("ordenes", orden, { motivo: "a".repeat(900), diagnostico: "b".repeat(900), notas: "c".repeat(900) })!;
    expect(todo.length).toBeLessThanOrEqual(MAX_EVENTO);
  });

  it("anota lo que se agrega y lo que se elimina", () => {
    expect(describirAlta("trabajos", [trabajo, { ...trabajo, titulo: "Revisar discos" }])).toBe("Trabajos agregados: Cambiar pastillas; Revisar discos");
    expect(describirAlta("fotos", [{} as never])).toBe("Foto agregada");
    expect(describirBaja("trabajos", trabajo)).toBe("Trabajo eliminado: Cambiar pastillas");
    expect([describirAlta("eventos", [evento("a", "")]), describirBaja("eventos", evento("a", ""))]).toEqual([null, null]);
  });

  it("lo guarda en la orden que corresponde", () => {
    const ordenes = [orden, { ...orden, id: "o2", numero: 2 }];
    expect(ordenDe("trabajos", trabajo, ordenes)).toBe("o1");
    expect(ordenDe("vehiculos", { id: "v1" } as Vehiculo, ordenes)).toBe("o2");
    expect(ordenDe("clientes", { id: "otro" } as Cliente, ordenes)).toBeNull();
  });
});

describe("orden por fecha", () => {
  // Fechas locales, para que el resultado no dependa de la zona horaria.
  const en = (dia: number, hora: number) => new Date(2026, 10, dia, hora).toISOString();
  const eventos = [evento("b", en(29, 18)), evento("c", en(30, 9)), evento("a", en(29, 8)), evento("d", en(30, 9))];

  it("agrupa por día, del más nuevo al más antiguo o al revés", () => {
    const ids = (recientes: boolean) => porDia(eventos, recientes).map((d) => d.eventos.map((e) => e.id).join(""));
    expect(ids(true)).toEqual(["dc", "ba"]);
    expect(ids(false)).toEqual(["ab", "cd"]);
    expect(porDia(eventos, true)[0].titulo).toMatch(/30 de noviembre de 2026/);
  });

  it("ordena bien aunque las fechas vengan con otra zona horaria", () => {
    const mezcla = [evento("tarde", "2026-11-30T12:00:00+00:00"), evento("temprano", "2026-11-30T14:00:00+03:00")];
    expect(porDia(mezcla, false).flatMap((d) => d.eventos).map((e) => e.id)).toEqual(["temprano", "tarde"]);
  });

  it("convierte la fecha de los campos sin correr la hora", () => {
    const iso = new Date(2026, 10, 30, 14, 5).toISOString();
    expect(paraCampoFecha(iso)).toBe("2026-11-30T14:05");
    expect(deCampoFecha("2026-11-30T14:05")).toBe(iso);
    expect([deCampoFecha(""), deCampoFecha("0002-01-01T10:00"), paraCampoFecha("x")]).toEqual([null, null, ""]);
  });

  it("busca sin importar tildes ni el orden de las palabras", () => {
    expect([coincide("Cambio de batería · Toyota", "toyota bateria"), coincide("Cambio de aceite", "batería"), coincide("x", "")]).toEqual([true, false, true]);
  });
});

describe("cuándo un vehículo pasa a En reparación", () => {
  it("con un trabajo empezado o con una nota del mecánico", () => {
    expect(reparacionEmpezada([{ estado: "pendiente" }], [{ tipo: "cambio" }])).toBe(false);
    expect(reparacionEmpezada([{ estado: "en_proceso" }], [])).toBe(true);
    expect(reparacionEmpezada([{ estado: "pendiente" }], [{ tipo: "cambio" }, { tipo: "nota" }])).toBe(true);
    expect(reparacionEmpezada([], [{ tipo: "voz" }])).toBe(true);
  });

  it("no con un abono ni con lo que anota la app sola", () => {
    // El caso real: abono, y un trabajo marcado como hecho y vuelto a pendiente. Sin la nota, sigue por empezar.
    expect(reparacionEmpezada([{ estado: "pendiente" }], [{ tipo: "cambio" }, { tipo: "cobro" }, { tipo: "trabajo" }, { tipo: "trabajo" }])).toBe(false);
  });
});
