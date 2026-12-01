import { describe, expect, it } from "vitest";
import { datosDemo } from "../src/lib/demo";
import { interpretar } from "../src/lib/interprete";
import { agruparPrecios, buscarPrecios, claveTrabajo, referencias, sugerir } from "../src/lib/precios";
import type { Datos, Orden, Trabajo, Vehiculo } from "../src/lib/tipos";

type Caso = { titulo: string; marca?: string; modelo?: string; dia?: number; mano?: number; rep?: number; estado?: Trabajo["estado"]; orden?: Partial<Orden> };

/** Cada caso es una visita con un trabajo. */
function taller(...casos: Caso[]): Pick<Datos, "ordenes" | "trabajos" | "vehiculos"> {
  return {
    vehiculos: casos.map((c, i) => ({ id: `v${i}`, marca: c.marca ?? "Toyota", modelo: c.modelo ?? "Hilux", anio: 2021 }) as Vehiculo),
    ordenes: casos.map((c, i) => ({ id: `o${i}`, vehiculo_id: `v${i}`, estado: "terminado", valor: null, ...c.orden }) as Orden),
    trabajos: casos.map((c, i) => ({
      id: `t${i}`, orden_id: `o${i}`, titulo: c.titulo, estado: c.estado ?? "hecho", mano_obra: c.mano ?? 0, repuestos: c.rep ?? 0,
      creado_en: "2026-01-01T12:00:00Z", hecho_en: `2026-11-${String(c.dia ?? i + 1).padStart(2, "0")}T12:00:00Z`,
    }) as Trabajo),
  };
}
const HILUX = { marca: "Toyota", modelo: "Hilux" };

describe("qué trabajos son iguales", () => {
  const iguales = (...t: string[]) => new Set(t.map(claveTrabajo)).size === 1;

  it("reconoce el mismo trabajo escrito de otra forma", () => {
    expect(iguales("Cambiar pastillas de freno delanteras", "Cambio de pastillas delanteras", "Cambié las pastillas de adelante", "Reemplazar pastillas delanteras")).toBe(true);
    expect(iguales("Cambiar aceite de motor", "Cambio de aceite", "cambiar el aceite del motor")).toBe(true);
    expect(iguales("Cambiar amortiguador delantero izquierdo", "Cambio de amortiguador delantero derecho")).toBe(true);
    expect(iguales("Alineación", "Alinear", "Alineamiento")).toBe(true);
    expect(iguales("Mantención de 70.000 km", "Mantención 70000 km")).toBe(true);
  });

  it("no mezcla trabajos parecidos que cuestan distinto", () => {
    for (const [a, b] of [
      ["Cambiar aceite", "Cambiar filtro de aceite"], ["Cambiar aceite", "Cambiar aceite y filtro"], ["Cambiar aceite de motor", "Cambiar aceite de caja"],
      ["Cambiar pastillas delanteras", "Cambiar pastillas traseras"], ["Cambiar pastillas", "Cambiar pastillas y discos"], ["Cambiar discos", "Rectificar discos"],
      ["Cambiar amortiguador delantero", "Cambiar amortiguadores delanteros"], ["Cambiar 2 neumáticos", "Cambiar 4 neumáticos"], ["Revisar frenos", "Reparar frenos"],
      ["Mantención de 10.000 km", "Mantención de 100.000 km"], ["Cambiar filtro de aire", "Cambiar filtro de aceite"], ["Cambiar culata", "Cambiar empaquetadura de culata"],
    ]) expect(iguales(a, b), `${a} / ${b}`).toBe(false);
    expect(claveTrabajo("de la y")).toBe("");
  });
});

describe("qué precios sirven de referencia", () => {
  it("solo los trabajos terminados, con precio y sin cancelar", () => {
    const d = taller(
      { titulo: "Cambiar batería", mano: 10000, rep: 60000 }, { titulo: "Cambiar radiador", mano: 50000, estado: "pendiente" }, { titulo: "Cambiar correa", mano: 50000, estado: "en_proceso" },
      { titulo: "Revisar luces" }, { titulo: "Cambiar bujías", mano: 20000, orden: { estado: "cancelado" } },
    );
    expect(referencias(d)).toMatchObject([{ titulo: "Cambiar batería", marca: "Toyota", modelo: "Hilux", anio: 2021, total: 70000, desglose: { mano_obra: 10000, repuestos: 60000 } }]);
  });

  it("usa el precio acordado solo si la visita tuvo un trabajo", () => {
    const uno = taller({ titulo: "Cambiar embrague", orden: { valor: 250000 } });
    expect(referencias(uno)).toMatchObject([{ total: 250000, desglose: null }]);
    // Con dos trabajos no se sabe cuánto vale cada uno, aunque el otro siga pendiente.
    const dos = { ...uno, trabajos: [...uno.trabajos, { ...uno.trabajos[0], id: "t9", titulo: "Revisar frenos", estado: "pendiente" as const }] };
    expect(referencias(dos)).toEqual([]);
    // El precio propio del trabajo vale más que el acordado.
    expect(referencias(taller({ titulo: "Cambiar embrague", mano: 90000, orden: { valor: 250000 } }))).toMatchObject([{ total: 90000 }]);
  });

  it("acepta los montos como texto y ordena desde lo más reciente", () => {
    const d = taller({ titulo: "A uno", mano: 1000, dia: 3 }, { titulo: "B dos", mano: "2500.00" as unknown as number, dia: 20 }, { titulo: "C tres", rep: 500, dia: 10 });
    expect(referencias(d).map((r) => [r.titulo, r.total])).toEqual([["B dos", 2500], ["C tres", 500], ["A uno", 1000]]);
  });

  it("si se corrige un precio, la referencia cambia", () => {
    const d = taller({ titulo: "Cambiar batería", mano: 10000 });
    d.trabajos[0] = { ...d.trabajos[0], mano_obra: 15000 };
    expect(referencias(d)[0].total).toBe(15000);
  });
});

describe("precio sugerido", () => {
  const refs = referencias(taller(
    { titulo: "Cambiar pastillas delanteras", mano: 30000, rep: 30000, dia: 1 }, { titulo: "Cambio de pastillas de freno delanteras", mano: 35000, rep: 40000, dia: 15 },
    { titulo: "Cambiar pastillas delanteras", modelo: "Yaris", mano: 20000, dia: 20 }, { titulo: "Cambiar pastillas delanteras", marca: "Kia", modelo: "Rio", mano: 15000, dia: 25 },
    { titulo: "Cambiar culata", marca: "Kia", modelo: "Rio", mano: 400000, dia: 26 },
  ));

  it("prefiere el mismo modelo, aunque otro sea más reciente", () => {
    expect(sugerir("Cambio pastillas delanteras", HILUX, refs)).toMatchObject({ nivel: "modelo", veces: 2, minimo: 60000, maximo: 75000, ultimo: { total: 75000 } });
    expect(sugerir("Cambio pastillas delanteras", { marca: "TOYOTA", modelo: "hi-lux" }, refs)).toMatchObject({ nivel: "modelo" });
  });

  it("si no hay, usa la marca y después otras, e indica cuál", () => {
    expect(sugerir("Cambiar pastillas delanteras", { marca: "Toyota", modelo: "RAV4" }, refs)).toMatchObject({ nivel: "marca", veces: 3, ultimo: { modelo: "Yaris" } });
    expect(sugerir("Cambiar culata", HILUX, refs)).toMatchObject({ nivel: "otras", ultimo: { marca: "Kia" } });
  });

  it("no sugiere su propio precio ni el de otro trabajo", () => {
    expect(sugerir("Cambiar culata", HILUX, refs, "t4")).toBeNull();
    expect(sugerir("Cambiar pastillas traseras", HILUX, refs)).toBeNull();
    expect(sugerir("", HILUX, refs)).toBeNull();
  });
});

describe("lista y búsqueda de precios", () => {
  const refs = referencias(taller(
    { titulo: "Cambiar pastillas de freno delanteras", mano: 60000, dia: 1 }, { titulo: "Cambio de pastillas delanteras", modelo: "Yaris", mano: 50000, dia: 9 },
    { titulo: "Cambiar pastillas delanteras", marca: "Kia", modelo: "Rio", mano: 40000, dia: 5 }, { titulo: "Cambiar filtro de aceite", mano: 9000, dia: 2 },
  ));
  const buscar = (q: string) => buscarPrecios(q, refs).map((r) => r.total).sort((a, b) => a - b);

  it("agrupa por operación y marca", () => {
    expect(agruparPrecios(refs).map((g) => [g.titulo, g.marca, g.veces, g.minimo, g.maximo])).toEqual([
      ["Cambio de pastillas delanteras", "Toyota", 2, 50000, 60000], ["Cambiar pastillas delanteras", "Kia", 1, 40000, 40000], ["Cambiar filtro de aceite", "Toyota", 1, 9000, 9000],
    ]);
  });

  it("encuentra por trabajo, marca o modelo, en cualquier orden", () => {
    expect(buscar("pastillas toyota")).toEqual([50000, 60000]);
    expect(buscar("Toyota cambio de pastillas")).toEqual([50000, 60000]);
    expect(buscar("pastillas de freno")).toEqual([40000, 50000, 60000]);
    expect(buscar("rio 2021")).toEqual([40000]);
    expect(buscar("aceite")).toEqual([9000]);
    expect([buscar("embrague"), buscar("").length]).toEqual([[], 4]);
  });

  it("los datos de ejemplo ya muestran precios", () => {
    expect(referencias(datosDemo()).map((r) => r.titulo)).toContain("Cambiar pastillas de freno delanteras");
  });
});

describe("preguntar un precio por voz", () => {
  const otra = { pantalla: "otra" as const, orden: null, faltantes: [], taller: [] };
  const pedir = (t: string) => interpretar(t, otra);

  it("busca lo que ya se cobró, sin usar la IA", () => {
    for (const [t, consulta] of [
      ["¿Cuánto cobré por cambiar pastillas en Toyota?", "cambiar pastillas en Toyota"], ["cuánto cobramos por el cambio de aceite", "cambio de aceite"],
      ["Precio de cambiar la batería", "cambiar la batería"], ["¿A cuánto cobro la alineación?", "alineación"], ["Busca el precio de embrague Kia.", "embrague Kia"],
    ]) expect(pedir(t), t).toMatchObject({ acciones: [{ tipo: "precio", consulta }], directa: true });
  });

  it("si no dice de qué, lo pregunta", () => {
    expect(pedir("¿Cuánto cobré?")).toMatchObject({ acciones: [], directa: true });
  });

  it("no confunde otras frases con una consulta de precio", () => {
    for (const t of ["¿Cuánto torque lleva la culata?", "Buscar BBCL 45", "¿Qué autos tengo?"]) expect(pedir(t).acciones.some((a) => a.tipo === "precio"), t).toBe(false);
    const orden = { ...otra, pantalla: "orden" as const, orden: { numero: 1, vehiculo: "Kia Rio", estado: "recibido", trabajos: [] } };
    expect(interpretar("El valor total es 150 mil", orden).acciones).toEqual([{ tipo: "valor", monto: 150000 }]);
    expect(interpretar("Precio: 85.000 pesos", orden).acciones).toEqual([{ tipo: "valor", monto: 85000 }]);
  });
});
