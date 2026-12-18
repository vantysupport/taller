import { describe, expect, it } from "vitest";
import { leerResultadoElm } from "../src/lib/obd";
import { pedidosFoto } from "../src/lib/obdMas";

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x), "utf8").toString("base64url");
const h = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
/** Arma la respuesta CAN (ISO-TP) de un módulo, como la entrega el ELM327 con encabezados. */
function can(ecu: string, bytes: number[]): string {
  if (bytes.length <= 7) return `${ecu} ${[bytes.length, ...bytes].map(h).join(" ")}`;
  const lineas = [`${ecu} ${[0x10, bytes.length, ...bytes.slice(0, 6)].map(h).join(" ")}`];
  for (let i = 6, n = 1; i < bytes.length; i += 7, n++) lineas.push(`${ecu} ${[0x20 | (n & 0xf), ...bytes.slice(i, i + 7)].map(h).join(" ")}`);
  return lineas.join("\n");
}
const par = (v: number) => [v >> 8, v & 0xff];

describe("rendimiento de los monitores (modo 09)", () => {
  const datos = [16, 32, 5, 10, 0, 0, 1, 40, 0, 0, 0, 0, 0, 0, 3, 6, 0, 0, 0, 0].flatMap(par);
  const l = leerResultadoElm(b64({ protocolo: "6", obd: [{ c: "0908", r: can("7E8", [0x49, 0x08, 0x14, ...datos]) }] }))!;
  it("lee viajes, encendidos y cada monitor que el auto tiene", () => {
    expect(l.red.rendimiento).toMatchObject({ diesel: false, viajes: 16, encendidos: 32 });
    expect(l.red.rendimiento?.lista).toEqual([
      { nombre: "Catalizador banco 1", completadas: 5, condiciones: 10 },
      { nombre: "Sonda de oxígeno banco 1", completadas: 1, condiciones: 40 },
      { nombre: "Sistema EVAP", completadas: 3, condiciones: 6 },
    ]);
    expect(l.lectura.parametros.find((p) => p.nombre === "Rendimiento del monitor: Sonda de oxígeno banco 1")?.valor).toBe("1 de 40 (0.03)");
  });
  it("en diésel usa el 090B", () => {
    const d = leerResultadoElm(b64({ protocolo: "6", obd: [{ c: "090B", r: can("7E8", [0x49, 0x0b, 0x10, ...[8, 9, 0, 0, 0, 0, 0, 0, 2, 7].flatMap(par)]) }] }))!;
    expect(d.red.rendimiento).toMatchObject({ diesel: true, lista: [{ nombre: "Filtro de partículas (DPF)", completadas: 2, condiciones: 7 }] });
  });
});

describe("cuadro congelado de cada módulo (UDS 19 04)", () => {
  it("pide la foto de cada falla guardada o pendiente", () => {
    expect(pedidosFoto([0x59, 0x02, 0xff, 0x40, 0x35, 0x1c, 0x09, 0x00, 0x00, 0x00, 0x00, 0x81, 0x23, 0x00, 0x10])).toEqual(["190440351CFF"]);
  });
  it("traduce los datos OBD2 y deja a la vista los del fabricante", () => {
    const foto = [0x59, 0x04, 0x40, 0x35, 0x1c, 0x09, 0x01, 0x03, 0xf4, 0x0d, 0x32, 0xf4, 0x0c, 0x0c, 0x80, 0xf4, 0x42, 0x37, 0xa0, 0x02, 0x01, 0xdd, 0x01, 0x00, 0x01, 0x23];
    const l = leerResultadoElm(b64({
      protocolo: "6", obd: [],
      modulos: [{ id: "760", presente: "768 02 7E 00", dtc: can("768", [0x59, 0x02, 0xff, 0x40, 0x35, 0x1c, 0x09]), fotos: [can("768", foto)] }],
    }), "Ford")!;
    const abs = l.red.modulos.find((m) => m.direccion === "760")!;
    expect(abs.fotos).toHaveLength(1);
    expect(abs.fotos![0].codigo).toBe("C0035-1C");
    const valor = (n: string) => abs.fotos![0].datos.find((x) => x.nombre.toLowerCase().includes(n))?.valor;
    expect(valor("velocidad")).toBe("50");
    expect(valor("rpm") ?? valor("revoluciones")).toBe("800");
    expect(abs.fotos![0].propios[0]).toMatch(/^DD01: 00 01 23/);
    expect(l.lectura.parametros.some((p) => p.modulo === `Cuadro congelado: ${abs.nombre}` && p.valor === "50")).toBe(true);
  });
});
