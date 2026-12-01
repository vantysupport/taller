import { describe, expect, it } from "vitest";
import { esImportante } from "../src/lib/historial";
import { faltanEn, pasoInicial, PASOS } from "../src/lib/ingreso";
import { FICHA_VACIA, type Ficha, type TipoEvento } from "../src/lib/tipos";

const ficha = (f: Partial<Ficha> = {}): Ficha => ({ ...FICHA_VACIA, ...f });
const cliente = { nombre: "Ana Soto", telefono: "9 8765 4321" };
const vehiculo = { marca: "Suzuki", modelo: "Swift", tipo: "hatchback" as const };

describe("ingreso paso a paso", () => {
  it("cada paso avisa solo lo suyo", () => {
    expect(faltanEn("cliente", ficha())).toEqual(["nombre del cliente", "teléfono"]);
    expect(faltanEn("cliente", ficha({ nombre: "  ", telefono: "123" }))).toHaveLength(2);
    expect(faltanEn("cliente", ficha(cliente))).toEqual([]);
    expect(faltanEn("vehiculo", ficha({ ...vehiculo, tipo: "" }))).toEqual(["carrocería"]);
    // El trabajo, la patente y el kilometraje se pueden anotar después.
    expect([faltanEn("trabajo", ficha()), faltanEn("revisar", ficha()), faltanEn("vehiculo", ficha(vehiculo))]).toEqual([[], [], []]);
  });

  it("sigue en lo primero que falte", () => {
    expect(PASOS).toEqual(["cliente", "vehiculo", "trabajo", "revisar"]);
    expect(pasoInicial(ficha())).toBe("cliente");
    expect(pasoInicial(ficha({ ...vehiculo, motivo: "Vibra" }))).toBe("cliente");
    expect(pasoInicial(ficha(cliente))).toBe("vehiculo");
    expect(pasoInicial(ficha({ ...cliente, ...vehiculo }))).toBe("trabajo");
    expect(pasoInicial(ficha({ ...cliente, ...vehiculo, motivo: "Vibra al frenar" }))).toBe("revisar");
  });
});

describe("qué se ve primero en el historial", () => {
  const ver = (tipo: TipoEvento, texto = "x") => esImportante({ tipo, texto });

  it("notas, trabajos, cobros, ingresos, estados y tiempos", () => {
    expect([ver("nota"), ver("trabajo"), ver("cobro")]).toEqual([true, true, true]);
    for (const t of ["Orden creada y vehículo recibido. Motivo: ruido", "Vehículo recibido", "Estado: Recibido → Terminado", "Estado: Recibido → En reparación", "Inicio del trabajo: sin dato → 1 dic", "Término del trabajo: sin dato → 1 dic"]) {
      expect(ver("cambio", t), t).toBe(true);
    }
  });

  it("los dictados y las correcciones quedan como detalle", () => {
    expect([ver("voz", "Estado: listo"), ver("cambio", "Vehículo. Color: sin dato → Rojo"), ver("cambio", "Cliente. Teléfono: 1 → 2"), ver("cambio", "Foto agregada")]).toEqual([false, false, false, false]);
  });
});
