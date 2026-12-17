import { describe, expect, it } from "vitest";
import type { Elm } from "../src/lib/elmWeb";
import { detenerVivo, empezarVivo, grabadoHastaAhora } from "../src/lib/vivoPc";

describe("datos en vivo continuos en el computador", () => {
  it("se puede enviar lo grabado sin detener, y siguen hasta «Detener»", async () => {
    let cerrado = false;
    let rpm = 0;
    const elm: Elm = {
      canal: { nombre: "prueba", escribir: async () => undefined, cerrar: async () => { cerrado = true; } },
      cmd: async (c) => {
        await new Promise((r) => setTimeout(r, 1));
        if (c === "010C") { rpm += 4; return `7E8 04 41 0C 0B ${(0xb8 + (rpm % 8)).toString(16).toUpperCase()}`; }
        return "OK";
      },
    };
    empezarVivo(elm, [0x0c], "A6");
    await new Promise((r) => setTimeout(r, 60));
    const foto = grabadoHastaAhora()!;
    expect(foto.t.length).toBeGreaterThan(2);
    expect(cerrado).toBe(false);
    await new Promise((r) => setTimeout(r, 40));
    const fin = await detenerVivo();
    expect(fin!.t.length).toBeGreaterThan(foto.t.length);
    expect(cerrado).toBe(true);
  });
});
