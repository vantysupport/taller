import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  alElegirAnio, alElegirMarca, alElegirModelo, alElegirVersion, aniosDeMarca, carroceriasDe, modelosDelAnio, tipoDictado, versionesDe, type DatosModelo,
} from "../src/lib/seleccion";
import type { ModeloSII } from "../src/lib/sii";

/** Catálogo real del SII, leído igual que en la app. */
function marca(archivo: string): ModeloSII[] {
  const filas = JSON.parse(readFileSync(`public/catalogo/${archivo}.json`, "utf8")) as [string, never[][]][];
  return filas.map(([nombre, versiones]) => ({
    nombre,
    versiones: versiones.map(([codigo, version, tipo, anios, puertas, cc, hp, combustible, transmision, marchas, traccion, pais]) => ({
      codigo, version, tipo, anios, puertas, cc, hp, combustible, transmision, marchas, traccion, pais,
    })),
  }));
}
const vacio: DatosModelo = {
  tipo: "", marca: "", modelo: "", version: "", codigo_sii: null, puertas: null, anio: "", combustible: "", transmision: "", traccion: "", motor: "", potencia: "",
};
const con = (d: DatosModelo, c: Partial<DatosModelo>): DatosModelo => ({ ...d, ...c });

describe("orden para elegir el vehículo", () => {
  const suzuki = marca("suzuki");
  const toyota = marca("toyota");

  it("no supone una carrocería antes de elegir el modelo", () => {
    let d = con(vacio, alElegirMarca(vacio, "Suzuki"));
    d = con(d, alElegirAnio(d, suzuki, "2018"));
    expect(d).toMatchObject({ marca: "Suzuki", anio: "2018", modelo: "", tipo: "" });
  });

  it("el año filtra los modelos y el modelo define la carrocería", () => {
    expect(aniosDeMarca(suzuki)).toContain("2018");
    const de2018 = modelosDelAnio(suzuki, 2018).map((m) => m.nombre);
    expect(de2018).toContain("Swift");
    expect(de2018).not.toContain("SJ410");
    expect(de2018.length).toBeLessThan(suzuki.length);
    const d = con(vacio, { marca: "Suzuki", anio: "2018" });
    expect(alElegirModelo(d, suzuki, "jimny")).toMatchObject({ modelo: "jimny", tipo: "todoterreno" });
  });

  it("funciona sin año y con años que la nómina todavía no incluye", () => {
    expect(modelosDelAnio(suzuki, null)).toHaveLength(suzuki.length);
    expect(modelosDelAnio(suzuki, 2090)).toHaveLength(suzuki.length);
    expect(alElegirModelo(con(vacio, { marca: "Toyota" }), toyota, "Hilux").tipo).toBe("pickup");
  });

  it("pregunta cuando el modelo tiene varias carrocerías o no está en la lista", () => {
    const varias = [toyota, suzuki].flat().find((m) => carroceriasDe(m, null).length > 1)!;
    expect(alElegirModelo(vacio, [varias], varias.nombre).tipo).toBe("");
    expect(alElegirModelo(vacio, toyota, "Modelo inventado").tipo).toBe("");
  });

  it("al cambiar de vehículo no arrastra datos de la versión anterior", () => {
    const hilux = toyota.find((m) => m.nombre === "Hilux")!;
    const version = versionesDe(hilux, 2021).find((v) => v.combustible === "Diésel" && v.traccion)!;
    let d = con(vacio, { marca: "Toyota", anio: "2021", modelo: "Hilux" });
    d = con(d, alElegirVersion(d, version));
    expect(d).toMatchObject({ combustible: "Diésel", tipo: "pickup", codigo_sii: version.codigo });
    expect(con(d, alElegirMarca(d, "Suzuki"))).toMatchObject({ combustible: "", traccion: "", motor: "", potencia: "", codigo_sii: null, tipo: "", modelo: "" });
    expect(con(d, alElegirAnio(d, toyota, "2020"))).toMatchObject({ combustible: "", codigo_sii: null, modelo: "Hilux", tipo: "pickup" });
    // Una versión sin algunos datos tampoco hereda los de la anterior.
    expect(con(d, alElegirVersion(d, { ...version, hp: null, traccion: null }))).toMatchObject({ potencia: "", traccion: "" });
  });

  it("al dictar tampoco adivina entre varias carrocerías", () => {
    const swift = { modelo: "Swift", anio: "2018" };
    expect(tipoDictado(suzuki, swift, "hatchback", false)).toBe("");
    expect(tipoDictado(suzuki, swift, "hatchback", true)).toBe("hatchback");
    expect(tipoDictado(suzuki, swift, "camion", true)).toBe("");
    expect(tipoDictado(toyota, { modelo: "Hilux", anio: "2021" }, null, false)).toBe("pickup");
    expect(tipoDictado([], { modelo: "FH", anio: "" }, "camion", false)).toBe("camion");
  });

  it("conserva lo escrito a mano si no venía del SII", () => {
    const d = con(vacio, { marca: "Toyota", modelo: "Tercel", combustible: "Bencina", tipo: "sedan" });
    expect(con(d, alElegirAnio(d, [], "1998"))).toMatchObject({ combustible: "Bencina", tipo: "sedan", anio: "1998" });
  });
});
