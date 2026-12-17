import { describe, expect, it } from "vitest";
import { estadoVehiculo, resumenEstado } from "../src/lib/estadoVivo";

const d = (nombre: string, unidad: string, serie: number[]) => ({ nombre, unidad, valor: serie[serie.length - 1], serie });
const rep = (n: number, k = 20) => Array.from({ length: k }, () => n);

describe("estado del vehículo en tiempo real", () => {
  it("motor caliente y sano: todo en verde", () => {
    const filas = estadoVehiculo([
      d("RPM del motor", "rpm", rep(750)),
      d("Temperatura del refrigerante", "°C", rep(92)),
      d("Ajuste de combustible a largo plazo banco 1", "%", rep(2.3)),
      d("Ajuste de combustible a corto plazo banco 1", "%", rep(-1.5)),
      d("Flujo de aire (MAF)", "g/s", rep(3.8)),
      d("Voltaje sensor O2 B1S1", "V", Array.from({ length: 20 }, (_, i) => (i % 2 ? 0.8 : 0.15))),
      d("Voltaje del módulo de control", "V", rep(14.1)),
    ]);
    expect(filas.every((f) => f.estado === "bien")).toBe(true);
    expect(resumenEstado(filas).estado).toBe("bien");
  });
  it("detecta mezcla pobre, ralentí inestable, sonda fija y alternador que no carga", () => {
    const filas = estadoVehiculo([
      d("RPM del motor", "rpm", Array.from({ length: 20 }, (_, i) => (i % 2 ? 950 : 650))),
      d("Temperatura del refrigerante", "°C", rep(90)),
      d("Ajuste de combustible a largo plazo banco 1", "%", rep(18)),
      d("Voltaje sensor O2 B1S1", "V", rep(0.12)),
      d("Voltaje del módulo de control", "V", rep(12.3)),
    ]);
    const estado = Object.fromEntries(filas.map((f) => [f.sistema, f.estado]));
    expect(estado["Mezcla de combustible"]).toBe("revisar");
    expect(estado["Ralentí"]).toBe("revisar");
    expect(estado["Sonda de oxígeno"]).toBe("revisar");
    expect(estado["Batería y alternador"]).toBe("revisar");
    expect(estado["Entrada de aire (MAF / MAP)"]).toBe("falta");
    expect(resumenEstado(filas).texto).toMatch(/^Revisar: /);
  });
  it("con el motor frío avisa que espere antes de juzgar", () => {
    const filas = estadoVehiculo([d("RPM del motor", "rpm", rep(1050)), d("Temperatura del refrigerante", "°C", rep(40))]);
    expect(filas.find((f) => f.sistema === "Temperatura del motor")?.estado).toBe("atencion");
  });
});
