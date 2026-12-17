import { describe, expect, it } from "vitest";
import { leerResultadoElm } from "../src/lib/obd";
import { infoDeVpic } from "../src/lib/vin";

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x), "utf8").toString("base64url");
export const LECTURA_COMPLETA = {
  v: 1, app: "1.3.0", protocolo: "6", bateria: "12.6V",
  obd: [
    { c: "0100", r: "7E8 06 41 00 BE 3F A8 13" },
    { c: "0101", r: "7E8 06 41 01 82 07 65 04" },
    { c: "03", r: "7E8 06 43 02 03 02 01 71" },
    { c: "0600", r: "7E8 06 46 00 00 00 80 00" },
    { c: "0621", r: "7E8 0A 46 21 80 1E 00 60 00 00 00 50" },
    { c: "06A2", r: "7E8 0A 46 A2 0C 24 00 00 00 00 FF FF" },
    { c: "06A3", r: "7E8 0A 46 A3 0C 24 00 17 00 00 FF FF" },
    { c: "090A", r: "7E8 10 17 49 0A 01 45 43 4D\n7E8 21 00 2D 45 6E 67 69 6E\n7E8 22 65 43 6F 6E 74 72 6F\n7E8 23 6C 00 00 00 00 00 00" },
    { c: "0904", r: "7E8 10 13 49 04 01 33 39 31\n7E8 21 31 30 2D 32 41 30 30\n7E8 22 30 00 00 00 00 00 00" },
  ],
  vivo: { pids: ["0C", "05"], t: [0, 1000, 2000], m: { "0C": ["0C80", "1F40", "0FA0"], "05": ["7B", "7C", "7D"] } },
};

describe("todo lo que entrega el ELM327", () => {
  const l = leerResultadoElm(b64(LECTURA_COMPLETA))!;
  it("monitores de emisiones", () => {
    expect(l.red.monitores?.mil).toBe(true);
    expect(l.red.monitores?.lista.find((m) => m.nombre.startsWith("Sistema EVAP"))?.estado).toBe("no_listo");
    expect(l.red.monitores?.lista.find((m) => m.nombre === "Catalizador")?.estado).toBe("listo");
    expect(l.lectura.parametros.find((p) => p.nombre === "Monitores de emisiones listos")?.valor).toBe("6 de 7");
  });
  it("pruebas del modo 06: fallas por cilindro y catalizador", () => {
    const cil2 = l.red.pruebas?.find((p) => p.mid === 0xa3);
    expect(cil2).toMatchObject({ valor: 23, pasa: true });
    expect(l.red.pruebas?.find((p) => p.mid === 0x21)?.pasa).toBe(false);
    expect(l.lectura.parametros.some((p) => p.nombre.includes("cilindro 2") && p.valor === "23")).toBe(true);
  });
  it("identificación, versión de la app y datos que ofrece el auto", () => {
    expect(l.red.identificacion?.computador).toEqual(["ECM · EngineControl"]);
    expect(l.red.identificacion?.calibracion).toEqual(["39110-2A000"]);
    expect(l.app).toBe("1.3.0");
    expect(l.red.ofrece).toBe(17);
    expect(leerResultadoElm(b64({ ...LECTURA_COMPLETA, app: undefined }))!.app).toBe("");
  });
  it("grabación en vivo", () => {
    const rpm = l.vivo?.find((s) => s.pid === 0x0c);
    expect(rpm?.v).toEqual([800, 2000, 1000]);
    expect(rpm?.t).toEqual([0, 1, 2]);
    expect(l.lectura.parametros.find((p) => p.nombre.startsWith("RPM del motor (en vivo"))?.valor).toBe("800 – 2000");
  });
  it("el modelo por el VIN (respuesta de NHTSA)", () => {
    expect(infoDeVpic({ Make: "HYUNDAI", Model: "Porter", ModelYear: "2014", BodyClass: "Truck", FuelTypePrimary: "Diesel", DisplacementL: "2.497" }))
      .toMatchObject({ marca: "Hyundai", modelo: "Porter", anio: "2014", combustible: "Diésel", tipo: "camion", motor: "2.5 L" });
    expect(infoDeVpic({ Make: "TOYOTA", Model: "Hilux", BodyClass: "Pickup" }).tipo).toBe("pickup");
  });
});

describe("diésel, DPF y la red", () => {
  const leer = (x: unknown) => leerResultadoElm(b64(x))!;
  it("DPF, regeneración y temperatura de escape (mensajes de varias líneas)", () => {
    const l = leer({ v: 1, app: "1.3.2", protocolo: "6", obd: [
      { c: "0100", r: "7E8 06 41 00 98 18 80 13" },
      { c: "017A", r: "7E8 10 09 41 7A 07 00 C8 27\n7E8 21 10 26 48 00 00 00" },
      { c: "018B", r: "7E8 10 09 41 8B 73 03 CC 00\n7E8 21 64 00 FA 00 00 00" },
      { c: "017C", r: "7E8 10 0B 41 7C 01 0E 10 00\n7E8 21 00 00 00 00 00 00" },
      { c: "0193", r: "7E8 05 41 93 01 02 03" },
    ] });
    const v = (n: string) => l.lectura.parametros.find((p) => p.nombre === n)?.valor;
    expect(v("DPF: presión diferencial (banco 1)")).toBe("2");
    expect(v("DPF: regenerando ahora")).toBe("Sí");
    expect(v("DPF: carga para regenerar (100 % = regenera)")).toBe("80");
    expect(v("DPF: distancia promedio entre regeneraciones")).toBe("250");
    expect(v("DPF: temperatura de entrada (banco 1)")).toBe("320");
    expect(v("Dato OBD2 93 (sin traducir)")).toBe("01 02 03");
  });
  it("descarta el módulo que contestó con la dirección de otro y deja siempre el motor", () => {
    const l = leer({ v: 1, app: "1.3.2", protocolo: "6", obd: [{ c: "0100", r: "7E8 06 41 00 98 18 80 13" }, { c: "03", r: "7E8 04 43 01 01 01" }], modulos: [
      { id: "700", presente: "7E8 02 7E 00", dtc: "7E8 03 59 02 FF" },
      { id: "7D1", presente: "7D9 02 7E 00", dtc: "7D9 03 59 02 FF" },
    ] });
    expect(l.red.modulos.map((m) => m.direccion)).toEqual(["7E0", "7D1"]);
    expect(l.red.modulos[0].fallas).toBe(1);
  });
});
