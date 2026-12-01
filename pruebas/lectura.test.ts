import { describe, expect, it } from "vitest";
import { aplicarSugerencias, AVISO_FOTO, describirPropuesta, proponer } from "../src/lib/lectura";
import { leerFoto, type LecturaFoto } from "../src/lib/protocolo";

const lectura = (l: Partial<LecturaFoto> = {}): LecturaFoto => ({ placa: "", vin: "", marca: "", modelo: "", color: "", km: "", tipo: "", probables: [], danos: [], ...l });
const valores = (l: Partial<LecturaFoto>, conocidos = {}, trabajos: string[] = [], conDatos = true) =>
  Object.fromEntries(proponer(lectura(l), conocidos, trabajos, conDatos).sugerencias.map((s) => [s.campo ?? s.id, s.valor]));

describe("lo que la IA ve en una foto", () => {
  it("se propone con los nombres de la app. El vehículo se pregunta aparte", () => {
    expect(valores({ placa: "BBCL 45", marca: "SUZUKI", modelo: "SWIFT", color: "roja", km: "98.500 km" })).toEqual({
      placa: "BBCL·45", color: "Rojo", km: "98500",
    });
  });

  it("descarta datos incompletos o imposibles", () => {
    expect(valores({ placa: "BBC?", vin: "123", km: "0", color: "bonito", modelo: "Swift" })).toEqual({});
  });

  it("no reemplaza lo escrito: solo avisa la diferencia", () => {
    const p = proponer(lectura({ placa: "BBCL45", marca: "Kia", modelo: "Rio" }), { placa: "XXYZ11", marca: "Suzuki" }, []);
    expect(p.sugerencias).toEqual([]);
    expect(p.diferencias).toHaveLength(2);
    expect(describirPropuesta(p)).toContain("No lo cambié");
    expect(proponer(lectura({ placa: "BBCL 45" }), { placa: "bbcl45" }, [])).toEqual({ sugerencias: [], diferencias: [] });
  });

  it("los daños son trabajos por revisar, sin pieza señalada ni repetidos", () => {
    const p = proponer(lectura({ danos: ["Abolladura en la puerta.", "Revisar abolladura en la puerta", "Neumático gastado"] }), {}, ["Revisar neumático gastado"]);
    expect(p.sugerencias.map((s) => s.trabajo)).toEqual([{ titulo: "Revisar abolladura en la puerta", detalle: AVISO_FOTO, piezas: [], urgente: false }]);
    expect(describirPropuesta(p)).toBe("Posible daño: abolladura en la puerta. ¿Lo agrego?");
  });

  it("dentro de una orden solo propone trabajos", () => {
    expect(valores({ placa: "BBCL45", color: "Rojo", danos: ["Óxido en el chasis"] }, {}, [], false)).toEqual({ "dano-0": "Revisar óxido en el chasis" });
  });

  it("solo aplica lo elegido", () => {
    const { sugerencias } = proponer(lectura({ placa: "BBCL45", marca: "Kia", modelo: "Rio", danos: ["Foco roto"] }), {}, []);
    const elegir = (...ids: string[]) => sugerencias.filter((s) => ids.includes(s.id));
    const r = aplicarSugerencias(elegir("placa"));
    expect([r.datos.placa, r.datos.marca, r.trabajos]).toEqual(["BBCL45", null, []]);
  });

  it("si no ve nada, no asegura que el vehículo esté bien", () => {
    expect(describirPropuesta(proponer(lectura(), {}, []))).toContain("no significa que no haya fallas");
  });
});

describe("respuesta de la IA sobre la foto", () => {
  it("limpia los campos y quita el lado del vehículo", () => {
    expect(leerFoto({ placa: "No visible", marca: null, km: 98500, color: "N/A", danos: ["Abolladura en puerta trasera izquierda", "Foco roto del lado derecho", 5, ""], borrar: true })).toEqual(
      lectura({ km: "98500", danos: ["Abolladura en puerta trasera", "Foco roto"] }),
    );
  });

  it("limita los vehículos probables y descarta carrocerías inventadas", () => {
    const p = leerFoto({ tipo: "nave", probables: [{ marca: "Toyota", modelo: "Hilux", tipo: "pickup", precio: 1 }, { modelo: "Navara" }, "Kia", { marca: "Kia", modelo: "N/A", tipo: "x" }, { marca: "A" }, { marca: "B" }] });
    expect(p?.tipo).toBe("");
    expect(p?.probables).toEqual([{ marca: "Toyota", modelo: "Hilux", tipo: "pickup" }, { marca: "Kia", modelo: "", tipo: "" }, { marca: "A", modelo: "", tipo: "" }]);
    expect(leerFoto({ probables: "Toyota" })?.probables).toEqual([]);
  });

  it("rechaza lo que no tiene la forma esperada y limita los daños", () => {
    for (const x of [null, "texto", [], 3]) expect(leerFoto(x)).toBeNull();
    expect(leerFoto({ danos: Array.from({ length: 20 }, (_, i) => `Daño número ${i}`) })?.danos).toHaveLength(5);
  });
});
