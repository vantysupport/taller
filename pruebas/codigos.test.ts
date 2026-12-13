import { describe, expect, it } from "vitest";
import { buscarCodigos, codigosPedidos, cuantosCodigos, esGenerico, explicarCodigo, leerCodigos, respuestaCodigo } from "../src/lib/codigos";

describe("leer códigos", () => {
  it("escritos de varias formas", () => {
    expect(leerCodigos("P0301")).toEqual(["P0301"]);
    expect(leerCodigos("el escáner marca p0420 y P0171")).toEqual(["P0420", "P0171"]);
    expect(leerCodigos("p 0 3 0 1")).toEqual(["P0301"]);
    expect(leerCodigos("P-0301")).toEqual(["P0301"]);
    expect(leerCodigos("u0100")).toEqual(["U0100"]);
    expect(leerCodigos("p2a00")).toEqual(["P2A00"]);
  });

  it("dictados en palabras", () => {
    expect(leerCodigos("pe cero tres cero uno")).toEqual(["P0301"]);
    expect(leerCodigos("código pe cero cuatro dos cero")).toEqual(["P0420"]);
  });

  it("no confunde patentes, montos ni años", () => {
    expect(leerCodigos("buscar AB 1234")).toEqual([]);
    expect(leerCodigos("BBCL45")).toEqual([]);
    expect(leerCodigos("cobré 15000 en 2024")).toEqual([]);
    expect(leerCodigos("P03011")).toEqual([]);
  });
});

describe("explicar", () => {
  it("genérico o de marca", () => {
    expect(esGenerico("P0301")).toBe(true);
    expect(esGenerico("P2002")).toBe(true);
    expect(esGenerico("P1234")).toBe(false);
    expect(esGenerico("P3000")).toBe(false);
    expect(esGenerico("P3400")).toBe(true);
    expect(esGenerico("U0100")).toBe(true);
    expect(esGenerico("U1000")).toBe(false);
    expect(esGenerico("B1234")).toBe(false);
  });

  it("los números son decimales, no hexadecimales", () => {
    expect(explicarCodigo("P0210").titulo).toBe("Inyector del cilindro 10: falla en el circuito");
    expect(explicarCodigo("P0312").titulo).toBe("Falla de encendido en el cilindro 12");
    expect(explicarCodigo("P0141").titulo).toBe("Calefactor del sensor de oxígeno (banco 1, sensor 2): falla en el circuito");
    expect(explicarCodigo("P0137").titulo).toBe("Sensor de oxígeno (banco 1, sensor 2): voltaje bajo");
    expect(explicarCodigo("P0167").titulo).toBe("Calefactor del sensor de oxígeno (banco 2, sensor 3): falla en el circuito");
    expect(explicarCodigo("P0360").titulo).toBe("Bobina de encendido del cilindro 10: falla en el circuito");
    expect(explicarCodigo("P0678").titulo).toBe("Bujía de precalentamiento del cilindro 8: falla en el circuito");
    expect(explicarCodigo("P0117").titulo).toBe("Sensor de temperatura del motor: señal baja");
  });

  it("todos los códigos tienen familia con causas y qué revisar", () => {
    expect(cuantosCodigos()).toBeGreaterThan(200);
    for (const info of buscarCodigos("P0")) {
      expect(info.familia?.causas.length, info.codigo).toBeGreaterThan(1);
      expect(info.familia?.revisar.length, info.codigo).toBeGreaterThan(1);
    }
  });

  it("los que no están en la lista dicen su sistema", () => {
    expect(explicarCodigo("P0399")).toMatchObject({ titulo: null, generico: true, sistema: "encendido y fallas de encendido" });
    expect(explicarCodigo("C1234")).toMatchObject({ generico: false, sistema: expect.stringMatching(/^chasis/) });
  });

  it("busca por palabras o por el comienzo del código", () => {
    expect(buscarCodigos("cilindro 3").map((i) => i.codigo)).toEqual(["P0203", "P0303", "P0353", "P0673"]);
    expect(buscarCodigos("P042").map((i) => i.codigo)).toEqual(["P0420"]);
  });

  it("la respuesta hablada es corta y avisa en los de marca", () => {
    expect(respuestaCodigo(explicarCodigo("P0301"))).toBe(
      "P0301: Falla de encendido en el cilindro 1. Lo más común: bujía de ese cilindro; bobina o cable de ese cilindro; inyector de ese cilindro. Primero: intercambiar la bobina con otro cilindro: si la falla se cambia de cilindro, es la bobina.",
    );
    expect(respuestaCodigo(explicarCodigo("P0524"))).toMatch(/Ojo: si la presión de aceite es baja, apagar el motor/);
    expect(respuestaCodigo(explicarCodigo("P1234"))).toMatch(/^P1234 es un código propio de cada marca/);
  });
});

describe("cuándo responde el asistente", () => {
  it("cuando se pregunta por el código o se dice solo el código", () => {
    expect(codigosPedidos("¿Qué significa P0420?")).toEqual(["P0420"]);
    expect(codigosPedidos("P0301")).toEqual(["P0301"]);
    expect(codigosPedidos("código pe cero tres cero uno")).toEqual(["P0301"]);
    expect(codigosPedidos("busca el código P0171")).toEqual(["P0171"]);
    expect(codigosPedidos("P0301 y P0302")).toEqual(["P0301", "P0302"]);
  });

  it("no cuando el código va dentro de una nota", () => {
    expect(codigosPedidos("le salió P0301 y cambié la bobina del cilindro 1")).toEqual([]);
    expect(codigosPedidos("anota que tenía el código P0420")).toEqual([]);
  });

  it("un código de marca con la marca se deja al asistente de siempre", () => {
    expect(codigosPedidos("¿Qué significa P1234 en Toyota?")).toEqual([]);
    expect(codigosPedidos("P1234")).toEqual(["P1234"]);
  });
});
