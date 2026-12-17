import { describe, expect, it } from "vitest";
import { codigoDe, codigosModulo, codigosObd, leerResultadoElm, nombreModulo, numeroProtocolo, resultadoEnDireccion, tramas } from "../src/lib/obd";

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x), "utf8").toString("base64url");

describe("respuestas del ELM327", () => {
  it("protocolo", () => {
    expect(numeroProtocolo("A6")).toBe("6");
    expect(numeroProtocolo("3")).toBe("3");
  });
  it("códigos de dos bytes", () => {
    expect(codigoDe(0x01, 0x37)).toBe("P0137");
    expect(codigoDe(0xc1, 0x00)).toBe("U0100");
    expect(codigoDe(0x94, 0x20)).toBe("B1420");
  });
  it("junta mensajes largos de CAN (VIN)", () => {
    const r = "7E8 10 14 49 02 01 4A 54 44\n7E8 21 42 54 39 32 33 30 37\n7E8 22 35 31 32 33 34 35 36";
    expect(tramas(r, "6")[0].datos.slice(0, 3)).toEqual([0x49, 0x02, 0x01]);
  });
  it("modo 03 en CAN y en línea K", () => {
    expect(codigosObd("7E8 06 43 02 01 37 04 20", "6", 3).map((c) => c.codigo)).toEqual(["P0137", "P0420"]);
    expect(codigosObd("48 6B 10 43 01 37 04 20 00 00 B9", "3", 3).map((c) => c.codigo)).toEqual(["P0137", "P0420"]);
  });
  it("fallas de un módulo por UDS con subtipo, y por KWP", () => {
    const uds = "760 10 0B 59 02 FF C1 00 87 09\n760 21 50 01 13 08 AA AA AA";
    expect(codigosModulo(uds, "", "6")).toEqual([{ codigo: "U0100-87", estado: "actual" }, { codigo: "C1001-13", estado: "historial" }]);
    expect(codigosModulo("", "7E8 05 58 01 01 37 E0", "6")).toEqual([{ codigo: "P0137", estado: "actual" }]);
  });
  it("nombre por marca, marcado como probable", () => {
    expect(nombreModulo("760", "Ford")).toEqual({ nombre: "Frenos ABS", probable: true });
    expect(nombreModulo("7E0", "")).toEqual({ nombre: "Motor (PCM/ECM)", probable: false });
    expect(nombreModulo("7B0", "Kia").nombre).toBe("Módulo 7B0");
  });
});

describe("resultado completo de la app", () => {
  const crudo = {
    v: 1, elm: "ELM327 v1.5", bateria: "12.4V", protocolo: "A6",
    obd: [
      { c: "0100", r: "SEARCHING...\n7E8 06 41 00 BE 3F A8 13\n7E9 06 41 00 98 18 80 11" },
      { c: "0101", r: "7E8 06 41 01 82 07 65 00" },
      { c: "03", r: "7E8 04 43 01 01 37" },
      { c: "07", r: "7E8 02 47 00" },
      { c: "0A", r: "NO DATA" },
      { c: "0105", r: "7E8 03 41 05 7B" },
      { c: "010C", r: "7E8 04 41 0C 0C 80" },
      { c: "0115", r: "7E8 04 41 15 08 FF" },
      { c: "020200", r: "7E8 05 42 02 00 01 37" },
      { c: "020500", r: "7E8 04 42 05 00 5A" },
      { c: "0902", r: "7E8 10 14 49 02 01 4A 54 44\n7E8 21 42 54 39 32 33 30 37\n7E8 22 35 31 32 33 34 35 36" },
    ],
    modulos: [
      { id: "7E0", presente: "7E8 02 7E 00", nombre: "7E8 10 0B 62 F1 97 45 4E 47\n7E8 21 49 4E 45 00 00 00 00", pieza: "NO DATA", dtc: "7E8 03 59 02 FF" },
      { id: "760", presente: "768 02 7E 00", nombre: "768 03 7F 22 31", pieza: "", dtc: "768 10 0B 59 02 FF C1 00 87 09\n768 21 50 01 13 08 AA AA AA" },
      { id: "737", presente: "73F 02 7E 00", nombre: "", pieza: "", dtc: "73F 03 7F 19 11", dtc_kwp: "NO DATA" },
    ],
  };
  const r = leerResultadoElm(b64(crudo), "Ford")!;

  it("códigos del motor y de cada módulo", () => {
    expect(r.lectura.codigos).toEqual([
      { codigo: "P0137", descripcion: "", modulo: "ENGINE", estado: "actual" },
      { codigo: "U0100-87", descripcion: "", modulo: "Frenos ABS", estado: "actual" },
      { codigo: "C1001-13", descripcion: "", modulo: "Frenos ABS", estado: "historial" },
    ]);
  });
  it("datos en vivo, cuadro congelado, batería y VIN", () => {
    const valor = (n: string) => r.lectura.parametros.find((p) => p.nombre === n)?.valor;
    expect(valor("Luz de falla (MIL)")).toBe("Encendida");
    expect(valor("Temperatura del refrigerante")).toBe("83");
    expect(valor("RPM del motor")).toBe("800");
    expect(valor("Voltaje sensor O2 B1S2")).toBe("0.04");
    expect(valor("Cuadro congelado: código que lo guardó")).toBe("P0137");
    expect(valor("Cuadro congelado: Temperatura del refrigerante")).toBe("50");
    expect(valor("Voltaje de batería (en el conector)")).toBe("12.4");
    expect(r.lectura.vehiculo.vin).toBe("JTDBT923075123456");
  });
  it("la red con sus módulos", () => {
    expect(r.red.nombreRed).toBe("CAN 11 bits, 500 kbps");
    // La transmisión contestó por OBD2 aunque la búsqueda de módulos no la encontró: igual va en el árbol.
    expect(r.red.modulos.map((m) => [m.direccion, m.nombre, m.probable, m.fallas, m.sinLectura])).toEqual([
      ["7E1", "Transmisión (OBD2)", false, 0, false],
      ["7E0", "ENGINE", false, 1, false],
      ["760", "Frenos ABS", true, 2, false],
      ["737", "Airbag (RCM)", true, 0, true],
    ]);
  });
  it("sin búsqueda de módulos, muestra los que contestaron por OBD2", () => {
    const solo = leerResultadoElm(b64({ ...crudo, modulos: undefined }))!;
    expect(solo.red.modulos.map((m) => [m.direccion, m.nombre, m.fallas])).toEqual([["7E0", "Motor (OBD2)", 1], ["7E1", "Transmisión (OBD2)", 0]]);
  });
  it("dirección y datos dañados", () => {
    expect(resultadoEnDireccion("#obd=" + b64({ v: 1 }))).not.toBeNull();
    expect(resultadoEnDireccion("#otra")).toBeNull();
    expect(leerResultadoElm("%%%")).toBeNull();
  });
});

describe("mismo código por OBD2 y por el módulo del motor", () => {
  it("sale una sola vez, con el subtipo", () => {
    const r = leerResultadoElm(b64({ protocolo: "6", obd: [{ c: "03", r: "7E8 04 43 01 01 37" }], modulos: [{ id: "7E0", dtc: "7E8 07 59 02 FF 01 37 1C 09" }] }))!;
    expect(r.lectura.codigos).toEqual([{ codigo: "P0137-1C", descripcion: "", modulo: "Motor (PCM/ECM)", estado: "actual" }]);
    expect(r.red.modulos[0].fallas).toBe(1);
  });
});

describe("borrar códigos", () => {
  it("usa la lectura de después y recuerda lo que había", () => {
    const crudo = {
      protocolo: "6", borrado: true,
      obd: [{ c: "0100", r: "7E8 06 41 00 BE 3F A8 13" }, { c: "03", r: "7E8 04 43 01 01 37" }, { c: "0101", r: "7E8 06 41 01 81 07 65 00" }],
      despues: [{ c: "0101", r: "7E8 06 41 01 00 07 65 00" }, { c: "03", r: "7E8 02 43 00" }, { c: "07", r: "7E8 02 47 00" }],
    };
    const r = leerResultadoElm(b64(crudo))!;
    expect(r.red.borrado).toEqual({ aceptado: true, antes: ["P0137"], volvieron: [] });
    expect(r.lectura.codigos).toEqual([]);
    expect(r.lectura.parametros.find((p) => p.nombre === "Luz de falla (MIL)")?.valor).toBe("Apagada");
  });
});

describe("todos los datos en vivo", () => {
  it("traduce los datos que el auto ofrece más allá de los 22 de antes, y la marca sale del VIN", () => {
    const l = leerResultadoElm(b64({
      v: 1, protocolo: "6", obd: [
        { c: "0100", r: "7E8 06 41 00 BE 3F A8 13" },
        { c: "0103", r: "7E8 04 41 03 02 00" },
        { c: "0151", r: "7E8 03 41 51 04" },
        { c: "013C", r: "7E8 04 41 3C 1F 40" },
        { c: "01A6", r: "7E8 06 41 A6 00 1E 84 80" },
        { c: "0144", r: "7E8 04 41 44 80 00" },
        { c: "0902", r: "7E8 10 14 49 02 01 4B 4D 46\n7E8 21 5A 43 5A 37 4B 41\n7E8 22 45 55 31 32 33 34\n7E8 23 35 36 00 00 00 00" },
      ],
    }));
    const v = (n: string) => l?.lectura.parametros.find((p) => p.nombre === n)?.valor;
    expect(v("Estado del sistema de combustible")).toBe("Lazo cerrado (usa la sonda)");
    expect(v("Tipo de combustible")).toBe("Diésel");
    expect(v("Temperatura del catalizador B1S1")).toBe("760");
    expect(v("Odómetro (según el auto)")).toBe("200000");
    expect(v("Lambda ordenada (mezcla pedida)")).toBe("1");
    expect(l?.lectura.vehiculo).toMatchObject({ marca: "Hyundai", anio: "2014", vin: "KMFZCZ7KAEU123456" });
  });
});
