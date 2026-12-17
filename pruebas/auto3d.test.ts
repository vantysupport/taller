import { describe, expect, it } from "vitest";
import { colorDe, geometria, marcasDe, medidasDe, piezaDeCodigo, piezaDeModulo, posiciones } from "../src/lib/auto3d";
import { IDS_PIEZA } from "../src/lib/dibujo";

describe("auto en 3D", () => {
  it("usa las medidas de fábrica del modelo y, si no lo conoce, las de su carrocería", () => {
    expect(medidasDe({ marca: "Toyota", modelo: "Hilux", anio: 2021 })).toMatchObject({ carroceria: "pickup", largo: 5.33, disposicion: "longitudinal", modelo: "Toyota Hilux" });
    expect(medidasDe({ marca: "Hyundai", modelo: "Accent", anio: 2016 }).largo).toBe(4.37);
    expect(medidasDe({ marca: "Hyundai", modelo: "Accent", anio: 2019 }).largo).toBe(4.385);
    expect(medidasDe({ marca: "Toyota", modelo: "Yaris Sport", anio: 2010 }).carroceria).toBe("hatchback");
    expect(medidasDe({ marca: "Mazda", modelo: "CX-5" }).modelo).toBe("Mazda CX-5");
    expect(medidasDe({ marca: "Desconocida", modelo: "X", tipo: "suv" })).toMatchObject({ carroceria: "suv", modelo: "" });
  });

  it("cada pieza queda dentro del auto, en todas las carrocerías", () => {
    for (const tipo of ["sedan", "hatchback", "suv", "pickup", "van", "furgon"] as const) {
      const m = medidasDe({ tipo });
      const g = geometria(m);
      expect(g.ejeDel).toBeGreaterThan(g.radio);
      expect(g.ejeTras).toBeLessThan(m.largo - g.radio * 0.8);
      for (const id of IDS_PIEZA) for (const [x, y, z] of posiciones(id, m)) {
        expect(x, id).toBeGreaterThanOrEqual(0);
        expect(x, id).toBeLessThanOrEqual(m.largo);
        expect(y, id).toBeGreaterThan(0);
        expect(y, id).toBeLessThan(m.alto);
        expect(Math.abs(z), id).toBeLessThan(m.ancho / 2);
      }
    }
  });

  it("cada código señala su pieza", () => {
    expect(piezaDeCodigo("P0137")).toBe("sonda_despues");
    expect(piezaDeCodigo("P0131")).toBe("sonda_antes");
    expect(piezaDeCodigo("P0302")).toBe("bobinas");
    expect(piezaDeCodigo("P0420")).toBe("catalizador");
    expect(piezaDeCodigo("P0335")).toBe("sensor_ckp");
    expect(piezaDeCodigo("P0741")).toBe("caja_cambios");
    expect(piezaDeCodigo("C0035")).toBe("sensor_abs");
    expect(piezaDeCodigo("B0001")).toBe("modulo_airbag");
    expect(piezaDeCodigo("U0100-87")).toBe("pcm");
    expect(piezaDeCodigo("C1001-13", "Módulo 760")).toBe("unidad_abs");
    expect(piezaDeModulo("Airbag (SRS)")).toBe("modulo_airbag");
    expect(piezaDeModulo("Freno de estacionamiento")).toBe("freno_estacionamiento");
  });

  it("junta códigos y causas por pieza; lo leído va primero y en rojo", () => {
    const marcas = marcasDe(
      [{ codigo: "P0137", descripcion: "", modulo: "Motor", estado: "actual" }, { codigo: "P0138", descripcion: "", modulo: "Motor", estado: "" }],
      [{ causa: "Sonda dañada", por_que: "", revisar: "", origen: "general", componente: "sonda_despues" }, { causa: "Fuga de escape", por_que: "", revisar: "", origen: "general", componente: "multiple_escape" }],
    );
    expect(marcas.map((m) => [m.id, m.nivel, m.codigos.length, m.causas.length])).toEqual([["sonda_despues", "falla", 2, 1], ["multiple_escape", "causa", 0, 1]]);
    expect(colorDe("Rojo burdeo")).toBe("#b3262b");
    expect(colorDe(null)).toMatch(/^#/);
  });
});
