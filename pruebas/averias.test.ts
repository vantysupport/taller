import { describe, expect, it } from "vitest";
import { piezasParaTrabajo, zonasPosibles } from "../src/lib/averias";
import { PIEZA_POR_ID, piezasEnTexto } from "../src/lib/piezas";

describe("piezas y síntomas", () => {
  it("reconoce la pieza cuando se nombra", () => {
    expect(piezasParaTrabajo("Cambiar radiador")).toEqual(["radiador"]);
    expect(piezasParaTrabajo("Cambiar amortiguador trasero derecho")).toEqual(["amortiguador-td"]);
    expect(piezasParaTrabajo("Ruido en el alternador")).toEqual(["alternador"]);
    expect(piezasParaTrabajo("Cambiar frenos delanteros")).toEqual(["pastillas-di", "pastillas-dd"]);
  });

  it("con un síntoma muestra zonas posibles, sin dar ninguna pieza por mala", () => {
    for (const [sintoma, esperada] of [
      ["Vibra al frenar", "disco-di"], ["Se calienta en el taco", "radiador"], ["No parte en frío", "bateria"], ["Fuga de aceite", "carter"],
      ["Ruido atrás al pasar lomos de toro", "amortiguador-ti"], ["Suena al doblar", "palier-di"], ["Pierde fuerza", "filtro-aire"],
      ["Suenan los frenos", "pastillas-di"], ["No entran los cambios", "embrague"], ["Zumba en carretera", "rodaje-di"], ["Luz de motor encendida", "computadora"],
    ] as const) {
      expect(piezasParaTrabajo(sintoma), sintoma).toEqual([]);
      expect(zonasPosibles(sintoma), sintoma).toContain(esperada);
      expect(zonasPosibles(sintoma).every((z) => PIEZA_POR_ID.has(z)), sintoma).toBe(true);
    }
  });

  it("respeta la posición y no inventa zonas", () => {
    const atras = zonasPosibles("Ruido atrás al pasar lomos de toro").filter((id) => id.startsWith("amortiguador"));
    expect(atras).toEqual(["amortiguador-ti", "amortiguador-td"]);
    // Ninguna zona delantera si el ruido viene de atrás.
    expect(zonasPosibles("Ruido atrás al pasar lomos de toro")).toEqual(atras);
    expect(zonasPosibles("Ruido adelante al pasar lomos de toro")).toContain("barra");
    expect(zonasPosibles("Vibra al frenar").every((id) => /-d[id]$/.test(id))).toBe(true);
    expect(zonasPosibles("ya no vibra al frenar")).toEqual([]);
    expect(zonasPosibles("cliente pasa a las cinco")).toEqual([]);
    expect(zonasPosibles("Mantención de 70.000 km")).toEqual([]);
  });

  it("el líquido que se pierde no es la pieza mala, pero la pieza nombrada sí cuenta", () => {
    expect(piezasEnTexto("pierde aceite por la caja de cambios")).toEqual(["caja"]);
    expect(piezasEnTexto("fuga de refrigerante")).toEqual([]);
    expect(piezasEnTexto("cambio de aceite")).toEqual(["carter"]);
  });
});
