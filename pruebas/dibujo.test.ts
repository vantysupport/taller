import { describe, expect, it } from "vitest";
import { dondeMarcar, leerDisposicion, leerPieza, NOMBRE_DISPOSICION, PIEZAS } from "../src/lib/dibujo";
import { explicarSubtipo, subtipoDe, textoSubtipo } from "../src/lib/subtipos";
import { leerAnalisis, sinCifrasInventadas } from "../src/lib/escaner";

describe("subtipo del código", () => {
  it("lee el subtipo con guion, dos puntos o pegado", () => {
    expect(subtipoDe("U2510-63")).toBe("63");
    expect(subtipoDe("b1a2f:13")).toBe("13");
    expect(subtipoDe("P0301")).toBe("");
  });
  it("explica el subtipo y da una pista", () => {
    const i = explicarSubtipo("U1262-63")!;
    expect(i.significado).toMatch(/tiempo de protecci/i);
    expect(i.pista).toMatch(/componente/);
    expect(explicarSubtipo("P0301-00")).toBeNull();
    expect(textoSubtipo("B1A2F-13")).toMatch(/^Subtipo -13: Circuito abierto/);
  });
  it("un subtipo desconocido de una categoría conocida dice la categoría", () => {
    expect(explicarSubtipo("U0100-8C")?.categoria).toMatch(/red/);
  });
});

describe("dibujo de la pieza", () => {
  it("acepta la clave o el nombre de la IA", () => {
    expect(leerPieza("maf")).toBe("maf");
    expect(leerPieza(PIEZAS.sonda_despues.nombre)).toBe("sonda_despues");
    expect(leerPieza("Otra o ninguna")).toBeNull();
    expect(leerDisposicion(NOMBRE_DISPOSICION.longitudinal)).toBe("longitudinal");
    expect(leerDisposicion("No sé")).toBeNull();
  });
  it("una pieza fija va en su lugar, y cambia con el motor longitudinal", () => {
    expect(dondeMarcar("maf", null, "transversal")).toMatchObject({ vista: "motor", punto: [300, 100] });
    expect(dondeMarcar("maf", null, "longitudinal")?.punto).toEqual([266, 64]);
    expect(dondeMarcar("sonda_despues", "bajo_escape")).toMatchObject({ vista: "bajo", punto: [198, 182] });
  });
  it("una pieza que cambia de lugar (PCM) se marca en la zona indicada", () => {
    expect(dondeMarcar("pcm", "tablero_acompanante")).toMatchObject({ vista: "cabina" });
    expect(dondeMarcar("pcm", null)?.vista).toBe("motor");
  });
  it("solo la zona, o nada", () => {
    expect(dondeMarcar(null, "maleta")?.vista).toBe("auto");
    expect(dondeMarcar(null, null)).toBeNull();
  });
});

describe("análisis más preciso", () => {
  const base = { resumen: "x", pasos: [], ojo: [] };
  it("lee la pieza, la certeza, la probabilidad, la primera prueba y el motor", () => {
    const a = leerAnalisis({
      ...base, empezar: "Medir alimentación y masa del PCM.", disposicion: NOMBRE_DISPOSICION.transversal,
      causas: [{ causa: "PCM sin masa", por_que: "", revisar: "", origen: "general", probabilidad: "Alta", pieza: "Masa del PCM", componente: PIEZAS.pcm.nombre, certeza: "No estoy seguro para este modelo" }],
    })!;
    expect(a).toMatchObject({ empezar: "Medir alimentación y masa del PCM.", disposicion: "transversal" });
    expect(a.causas[0]).toMatchObject({ probabilidad: "alta", pieza: "Masa del PCM", componente: "pcm", certeza: "no_segura" });
  });
  it("descarta valores que no son de la lista", () => {
    const a = leerAnalisis({ ...base, disposicion: "No sé", causas: [{ causa: "X", por_que: "", revisar: "", origen: "general", probabilidad: "segura", componente: "Otra o ninguna", certeza: "?", pieza: "N/A" }] })!;
    expect(a.disposicion).toBeUndefined();
    expect(a.causas[0]).toEqual({ causa: "X", por_que: "", revisar: "", origen: "general" });
  });
  it("la primera prueba también pasa por el filtro de cifras", () => {
    const a = leerAnalisis({ ...base, empezar: "Mide la masa del PCM: debe marcar menos de 0,2 V.", causas: [] })!;
    expect(sinCifrasInventadas(a, "").empezar).toBe("");
  });
});
