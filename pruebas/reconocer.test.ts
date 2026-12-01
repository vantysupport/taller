import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { LecturaFoto } from "../src/lib/protocolo";
import {
  ajustar, datosDeVehiculo, leerVehiculo, marcaNombrada, patenteCorregida, patenteValida, preguntaVehiculo, reconocer, respuestasVehiculo, type Candidato,
} from "../src/lib/reconocer";
import { cargarIndice, cargarMarca } from "../src/lib/sii";

const lectura = (l: Partial<LecturaFoto> = {}): LecturaFoto => ({ placa: "", vin: "", marca: "", modelo: "", color: "", km: "", tipo: "", probables: [], danos: [], ...l });
const nada = { marca: "", modelo: "", anio: "" };
const p = (marca: string, modelo: string, tipo: Candidato["tipo"] = ""): Candidato => ({ marca, modelo, tipo });
let marcas: string[] = [];

beforeAll(async () => {
  vi.stubGlobal("fetch", async (ruta: string) => new Response(readFileSync("public" + ruta, "utf8")));
  marcas = (await cargarIndice()).marcas.map(([m]) => m);
});

const decir = async (texto: string, actual: Candidato, otros: Candidato[] = []) => {
  const marca = marcaNombrada(texto, marcas);
  const r = leerVehiculo(texto, actual, otros, marca, await cargarMarca(marca ?? actual.marca));
  return r.tipo === "otro" ? [r.vehiculo.marca, r.vehiculo.modelo, r.vehiculo.tipo].join("/") : r.tipo;
};

describe("vehículos a los que se parece la foto", () => {
  it("usa el nombre y la carrocería del catálogo chileno, sin repetir", async () => {
    const r = await reconocer(lectura({ marca: "KIA", modelo: "PICANTO", tipo: "hatchback", probables: [p("KIA", "Picanto", "hatchback"), p("KIA", "Morning", "hatchback"), p("Kia", "Rio", "hatchback")] }), nada);
    expect(r.map((c) => c.marca + " " + c.modelo)).toEqual(["Kia Morning", "Kia Rio"]);
    expect(r[0].tipo).toBe("hatchback");
  });

  it("pone primero la marca leída, pero no descarta las otras", async () => {
    const r = await reconocer(lectura({ marca: "Toyota", tipo: "pickup", probables: [p("Nissan", "Navara", "pickup"), p("Toyota", "Hilux", "pickup")] }), nada);
    expect(r.map((c) => c.marca + " " + c.modelo)).toEqual(["Toyota Hilux", "Nissan Navara"]);
  });

  it("no adivina lo que ya está escrito", async () => {
    const l = lectura({ marca: "Toyota", tipo: "pickup", probables: [p("Nissan", "Navara", "pickup"), p("Toyota", "Hilux", "pickup")] });
    expect(await reconocer(l, { marca: "Nissan", modelo: "Navara", anio: "" })).toEqual([]);
    expect((await reconocer(l, { marca: "nissan", modelo: "", anio: "" })).map((c) => c.modelo)).toEqual(["Navara"]);
    expect(await reconocer(l, { marca: "Suzuki", modelo: "", anio: "" })).toEqual([]);
  });

  it("si solo reconoce la marca, lo dice. Sin nada, no propone", async () => {
    const [c] = await reconocer(lectura({ marca: "SUZUKI" }), nada);
    expect([c.marca, c.modelo]).toEqual(["Suzuki", ""]);
    expect(preguntaVehiculo(c)).toBe("Parece un Suzuki, pero no reconozco el modelo. ¿Es un Suzuki?");
    expect(await reconocer(lectura(), nada)).toEqual([]);
  });

  it("pregunta si es correcto, con botones", async () => {
    const c = p("Toyota", "Hilux", "pickup");
    expect(preguntaVehiculo(c)).toMatch(/^Parece un Toyota Hilux, .*pickup.*\. ¿Es correcto\?$/i);
    expect(preguntaVehiculo(c, true)).toMatch(/^¿Entonces es un Toyota Hilux/);
    expect(respuestasVehiculo([p("Nissan", "Navara")])).toEqual(["Sí, es correcto", "Es Nissan Navara", "No, es otro"]);
  });

  it("si el catálogo no lo tiene, deja el nombre para preguntarlo. Y no mezcla modelos distintos", async () => {
    expect(ajustar("Haima", "Haima 323", "sedan", await cargarMarca("Haima")).marca).toBe("Haima");
    expect(ajustar("Nissan", "Navara", "pickup", await cargarMarca("Nissan")).modelo).toBe("Navara");
    expect(ajustar("Toyota", "Hilux Revo", "pickup", await cargarMarca("Toyota")).modelo).toBe("Hilux");
  });
});

describe("respuesta sobre el vehículo", () => {
  const hilux = p("Toyota", "Hilux", "pickup");
  const navara = p("Nissan", "Navara", "pickup");

  it("entiende el sí", async () => {
    for (const t of ["Sí", "Sí, es correcto", "Correcto", "Sí, ese es", "Claro que sí", "Es un Toyota correcto", "Sí, es un Toyota Hilux", "Sí es una Hilux", "Sí, es un Toyota", "Así es, es una camioneta pickup"]) {
      expect([t, await decir(t, hilux, [navara])]).toEqual([t, "si"]);
    }
  });

  it("entiende el no, sin confirmar lo que se negó", async () => {
    for (const t of ["No", "No, es otro", "No es Toyota", "No es un Toyota", "No es una Hilux", "No, no es", "No es correcto", "No está correcto"]) {
      expect([t, await decir(t, hilux, [navara])]).toEqual([t, "no"]);
    }
  });

  it("entiende las correcciones", async () => {
    expect(await decir("No, es una Nissan Navara", hilux, [navara])).toBe("Nissan/Navara/pickup");
    expect(await decir("Es Nissan Navara", hilux, [navara])).toBe("Nissan/Navara/pickup");
    expect(await decir("No, es un Yaris", hilux)).toMatch(/^Toyota\/Yaris/);
    expect(await decir("No, es un Hyundai Accent", p("Haima", "Haima 3", "sedan"))).toMatch(/^Hyundai\/Accent/);
    expect(await decir("Sí, pero es una Nissan Navara", hilux)).toBe("Nissan/Navara/pickup");
    expect(await decir("No es una Hilux, es una Nissan Navara", hilux)).toBe("Nissan/Navara/pickup");
    expect(await decir("No es Toyota, es Nissan Navara", hilux)).toBe("Nissan/Navara/pickup");
    expect(await decir("No es Toyota sino Suzuki", hilux)).toMatch(/^Suzuki\/\//);
    expect(await decir("No es una Hilux es una Nissan Navara", hilux)).toBe("Nissan/Navara/pickup");
    expect(await decir("No es una Navara, es una Hilux", hilux)).toBe("si");
    expect(await decir("No es una Hilux, es otro", hilux)).toBe("no");
  });

  it("si solo se dice la marca, no inventa el modelo", async () => {
    expect(await decir("No, es un Suzuki", hilux)).toMatch(/^Suzuki\/\//);
    expect(await decir("Es un Haval", hilux)).toMatch(/^Haval\/\//i);
  });

  it("corrige la carrocería", async () => {
    const accent = p("Hyundai", "Accent", "sedan");
    expect(await decir("Sí, pero es hatchback", accent)).toBe("Hyundai/Accent/hatchback");
    expect(await decir("Sí, es sedán", accent)).toBe("si");
  });

  it("deja omitir, parar y pregunta si no entiende", async () => {
    expect(await decir("No sé", hilux)).toBe("omitir");
    expect(await decir("No estoy seguro", hilux)).toBe("omitir");
    expect(await decir("Cancelar", hilux)).toBe("terminar");
    for (const t of ["Sí, pero es otro", "Tiene una falla en el motor", "Espera"]) expect([t, await decir(t, hilux)]).toEqual([t, t.includes("otro") ? "no" : "nada"]);
  });

  it("solo anota lo confirmado", () => {
    const d = datosDeVehiculo(p("Suzuki", "", ""));
    expect([d.marca, d.modelo, d.tipo, d.tipoDicho, d.anio, d.placa]).toEqual(["Suzuki", null, null, false, null, null]);
  });
});

describe("patente de la foto", () => {
  it("solo usa las chilenas completas", () => {
    expect([patenteValida("BBCL 45"), patenteValida("ab·1234"), patenteValida("RT LF 123"), patenteValida("NFL 3745"), patenteValida("")]).toEqual(["BBCL45", "AB1234", "", "", ""]);
  });

  it("se puede corregir hablando", () => {
    for (const t of ["No, es BBCL 46", "No, la patente es BBCL46", "La patente correcta es BBCL 46", "BBCL 46", "No, be be ce ele 46"]) expect([t, patenteCorregida(t)]).toEqual([t, "BBCL46"]);
    for (const t of ["No", "No, está mal", "Sí", "No, es roja"]) expect([t, patenteCorregida(t)]).toEqual([t, null]);
  });
});
