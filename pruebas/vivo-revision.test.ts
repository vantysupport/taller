import { describe, expect, it } from "vitest";
import { compararParametros } from "../src/lib/escaner";

const p = (nombre: string, valor: string, unidad: string) => ({ nombre, valor, unidad, modulo: "" });

describe("revisión de los datos en vivo", () => {
  it("en ralentí marca el MAF, la carga y la mariposa", () => {
    const filas = compararParametros([
      p("RPM del motor", "750", "rpm"),
      p("Flujo de aire (MAF)", "0.8", "g/s"),
      p("Carga calculada del motor", "25", "%"),
      p("Posición de la mariposa", "40", "%"),
      p("Temperatura del aire de admisión", "35", "°C"),
    ]);
    const estado = Object.fromEntries(filas.map((f) => [f.nombre, f.estado]));
    expect(estado["Flujo de aire (MAF)"]).toBe("revisar");
    expect(estado["Carga calculada del motor"]).toBe("bien");
    expect(estado["Posición de la mariposa"]).toBe("revisar");
    expect(estado["Temperatura del aire de admisión"]).toBe("dato");
  });
  it("acelerando no juzga lo que solo vale en ralentí", () => {
    const filas = compararParametros([p("RPM del motor", "2500", "rpm"), p("Posición de la mariposa", "40", "%"), p("Flujo de aire (MAF)", "20", "g/s")]);
    expect(filas.map((f) => f.nombre)).toEqual([]);
  });
});
