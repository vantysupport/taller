import { describe, expect, it } from "vitest";
import { aBytes, aHex, aTexto, juntar, textoResultado, veredicto } from "../src/lib/bluetooth";

const b = (t: string) => new TextEncoder().encode(t);

describe("prueba del escáner por Bluetooth", () => {
  it("las preguntas terminan en retorno de carro", () => {
    expect(aHex(aBytes("ATI"))).toBe("41 54 49 0D");
    expect(aHex(aBytes("0100"))).toBe("30 31 30 30 0D");
  });

  it("muestra lo legible y marca lo demás", () => {
    expect(aTexto(new Uint8Array([0x45, 0x4c, 0x4d, 0x0d, 0x3e, 0x00, 0xff]))).toBe("ELM⏎>··");
    expect(juntar([b("EL"), b("M")])).toEqual(b("ELM"));
  });

  it("reconoce un ELM327", () => {
    expect(veredicto([b("ELM327 v1.5\r\r>")])).toBe("estandar");
    expect(veredicto([b(""), b("41 00 BE 3F A8 13 \r>")])).toBe("estandar");
    expect(veredicto([b("SEARCHING...\rUNABLE TO CONNECT\r>")])).toBe("estandar");
  });

  it("distingue un idioma propio y el silencio", () => {
    expect(veredicto([new Uint8Array([0x55, 0xaa, 0xf0, 0xf8, 0x00, 0x02])])).toBe("propio");
    expect(veredicto([new Uint8Array(), new Uint8Array()])).toBe("mudo");
    expect(veredicto([])).toBe("mudo");
  });

  it("el resultado para copiar", () => {
    expect(textoResultado([["Fabricante", "X"]], [{ pregunta: "ATI", bytes: b("OK") }, { pregunta: "0100", bytes: new Uint8Array() }]))
      .toBe("Prueba ThinkDiag\nFabricante: X\nATI → 4F 4B | OK\n0100 → (sin respuesta)\nResultado: estandar");
  });
});
