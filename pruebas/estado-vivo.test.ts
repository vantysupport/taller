import { describe, expect, it } from "vitest";
import { ciguenalYLevas, estadoVehiculo, resumenEstado } from "../src/lib/estadoVivo";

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
  describe("cigüeñal y levas (CKP / CMP)", () => {
    const rpm = (serie: number[]) => d("RPM del motor", "rpm", serie);
    const p06 = (mid: number, valor: number, pasa = true) => ({ mid, tid: 0x0b, nombre: "", valor, min: 0, max: 100, unidad: "", pasa });
    it("con RPM estables y sin códigos, el CKP da señal", () => {
      const f = ciguenalYLevas(rpm(rep(760)), null, true, { codigos: [] });
      expect(f.estado).toBe("bien");
      expect(f.detalle).toMatch(/Sin códigos del árbol de levas/);
    });
    it("sin la lectura de códigos avisa que el CMP no se ve por OBD2", () => {
      expect(ciguenalYLevas(rpm(rep(760)), null, true).detalle).toMatch(/lee los códigos/);
    });
    it("las RPM caen a 0 y vuelven con el motor andando: la señal se corta", () => {
      expect(ciguenalYLevas(rpm([780, 790, 0, 770, 780]), null, true).estado).toBe("revisar");
    });
    it("un motor que se apaga no se toma como corte", () => {
      expect(ciguenalYLevas(rpm([780, 500, 0, 0]), null, false).estado).toBe("falta");
    });
    it("los códigos mandan: CKP, sincronía y CMP", () => {
      expect(ciguenalYLevas(rpm(rep(760)), null, true, { codigos: ["P0335"] }).detalle).toMatch(/cigüeñal \(P0335\)/);
      expect(ciguenalYLevas(rpm(rep(760)), null, true, { codigos: ["P0016-00"] }).detalle).toMatch(/no coinciden \(P0016\)/);
      expect(ciguenalYLevas(null, null, false, { codigos: ["P0341", "P0420"] }).estado).toBe("revisar");
    });
    it("variador y fallas en varios cilindros: atención", () => {
      expect(ciguenalYLevas(rpm(rep(760)), null, true, { codigos: ["P0011"] }).estado).toBe("atencion");
      const f = ciguenalYLevas(rpm(rep(760)), null, true, { codigos: [], pruebas: [p06(0xa2, 12), p06(0xa4, 30), p06(0xa1, 42)] });
      expect(f.estado).toBe("atencion");
      expect(f.detalle).toMatch(/2 cilindros/);
    });
    it("dando arranque y con el avance saltando en ralentí", () => {
      expect(ciguenalYLevas(rpm(rep(220)), null, false, { codigos: [] }).detalle).toMatch(/Dando arranque/);
      const avance = d("Avance del encendido", "°", Array.from({ length: 20 }, (_, i) => (i % 2 ? 2 : 30)));
      expect(ciguenalYLevas(rpm(rep(760)), avance, true, { codigos: [] }).estado).toBe("atencion");
    });
    it("entra en el estado del vehículo", () => {
      const filas = estadoVehiculo([rpm(rep(760))], "", { codigos: ["P0340"] });
      expect(filas.find((f) => f.sistema.startsWith("Cigüeñal"))?.estado).toBe("revisar");
    });
  });
});
