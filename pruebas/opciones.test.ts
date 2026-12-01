import { describe, expect, it } from "vitest";
import { filtrarOpciones, opcionExacta } from "../src/lib/opciones";

const lista = (...textos: string[]) => textos.map((texto) => ({ valor: texto, texto }));
const buscar = (opciones: ReturnType<typeof lista>, q: string) => filtrarOpciones(opciones, q).map((o) => o.texto);

describe("listas con búsqueda", () => {
  const marcas = lista("Acadian", "Citroën", "Great Wall", "Mazda", "Mercedes-Benz", "Suzuki", "Toyota");

  it("ignora mayúsculas, tildes, espacios y guiones", () => {
    expect(buscar(marcas, "CITROEN")).toEqual(["Citroën"]);
    expect(buscar(marcas, "mercedes benz")).toEqual(["Mercedes-Benz"]);
    expect(buscar(lista("CX-30", "CX-5"), "cx5")).toEqual(["CX-5"]);
    expect(buscar(lista("BT50", "Wingle5"), "wingle 5")).toEqual(["Wingle5"]);
  });

  it("muestra primero lo más parecido", () => {
    expect(buscar(lista("Grand Vitara", "Vitara GLX", "Vitara"), "vitara")).toEqual(["Vitara", "Vitara GLX", "Grand Vitara"]);
    expect(buscar(marcas, "wall")).toEqual(["Great Wall"]);
    expect(buscar(marcas, "")).toHaveLength(marcas.length);
    expect(buscar(marcas, "zzz")).toEqual([]);
  });

  it("busca versiones con varias palabras en cualquier orden", () => {
    const versiones = lista("2.4 MT SR · 2400 cc · Diésel · 4x2", "2.4 MT · 2400 cc · Diésel · 4x4 / AWD", "2.7 MT SR · 2700 cc · Bencina · 4x2");
    expect(buscar(versiones, "diesel 4x4")).toEqual(["2.4 MT · 2400 cc · Diésel · 4x4 / AWD"]);
    expect(buscar(versiones, "bencina 2.7")).toEqual(["2.7 MT SR · 2700 cc · Bencina · 4x2"]);
  });

  it("reconoce solo lo escrito completo", () => {
    expect(opcionExacta(marcas, "toyota")?.valor).toBe("Toyota");
    expect(opcionExacta(marcas, "toy")).toBeUndefined();
    expect(opcionExacta(marcas, "")).toBeUndefined();
  });
});
