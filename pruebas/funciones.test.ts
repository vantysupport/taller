import { describe, expect, it } from "vitest";
import { FUNCIONES, funcionPorId, leerPeticionFuncion, leerProcedimiento, pasosParaGuia, sinAManoSiEsDelicada } from "../src/lib/funciones";

const respuesta = {
  aplica: "si", explicacion: "El Yaris 2012 tiene aviso de mantención.", antes: ["Contacto puesto, motor apagado"],
  a_mano: ["Poner el odómetro en TRIP A", "Apagar el contacto", "Mantener apretado el botón y dar contacto"], a_mano_seguro: true,
  con_escaner: ["Entrar a Mantenimiento", "Elegir Reset de aceite"], comprobar: ["El aviso se apaga"], cuidado: [],
  pieza: "Tablero", componente: "Tablero de instrumentos (cluster)", zona: "Ninguna", certeza: "Ubicación habitual en este tipo de vehículo", ubicacion: "",
};

describe("funciones especiales", () => {
  it("la pieza del catálogo manda y la IA no puede decir «confirmada»", async () => {
    const { piezaDeFuncion } = await import("../src/lib/funciones");
    const p = leerProcedimiento({ ...respuesta, componente: "PCM o ECU (computador del motor)", pieza: "ECU", certeza: "confirmada", ubicacion: "Bajo el tablero" })!;
    expect(p.certeza).toBe("habitual");
    expect(piezaDeFuncion(funcionPorId("aceite")!, p)).toMatchObject({ componente: "tablero_instrumentos", pieza: "", ubicacion: "" });
  });
  it("catálogo sin ids repetidos", () => {
    expect(new Set(FUNCIONES.map((f) => f.id)).size).toBe(FUNCIONES.length);
  });
  it("lee la petición y rechaza funciones que no existen", () => {
    expect(leerPeticionFuncion({ funcion: "aceite", vehiculo: { marca: "Toyota", modelo: "Yaris", anio: "2012" } })?.vehiculo.marca).toBe("Toyota");
    expect(leerPeticionFuncion({ funcion: "llaves", vehiculo: { marca: "Toyota" } })).toBeNull();
    expect(leerPeticionFuncion({ funcion: "aceite", vehiculo: { marca: "" } })).toBeNull();
  });
  it("lee la respuesta de la IA", () => {
    const p = leerProcedimiento(respuesta)!;
    expect(p.a_mano).toHaveLength(3);
    expect(p.componente).toBe("tablero_instrumentos");
    expect(p.zona).toBeNull();
  });
  it("las funciones delicadas no se hacen a mano", () => {
    const p = sinAManoSiEsDelicada(funcionPorId("abs")!, leerProcedimiento(respuesta)!);
    expect(p.a_mano).toEqual([]);
    expect(p.a_mano_seguro).toBe(false);
  });
  it("la guía guardada tiene avisos, pasos y comprobación", () => {
    const texto = pasosParaGuia(funcionPorId("aceite")!, leerProcedimiento({ ...respuesta, cuidado: ["No hacerlo con el motor andando"] })!);
    expect(texto.split("\n")[0]).toBe("Ojo: No hacerlo con el motor andando");
    expect(texto).toContain("Nota: con el escáner (OIL)");
    expect(texto).toContain("Comprobar: El aviso se apaga");
  });
});
