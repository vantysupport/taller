import { describe, expect, it } from "vitest";
import { datosPid, empaquetar, escanear, grabarVivo, pidsVivo, type Elm } from "../src/lib/elmWeb";
import { leerResultadoElm } from "../src/lib/obd";

/** Un auto simulado detrás del ELM327 (CAN 11 bits): contesta lo que un auto real contestaría. */
const AUTO: Record<string, string> = {
  ATZ: "ELM327 v1.5", ATRV: "12.4V", ATDPN: "A6",
  "0100": "7E8 06 41 00 98 18 80 13", "0101": "7E8 06 41 01 81 07 65 00", "03": "7E8 04 43 01 01 33",
  "0105": "7E8 03 41 05 5A", "010C": "7E8 04 41 0C 0B B8", "0104": "7E8 03 41 04 40", "010D": "7E8 03 41 0D 00",
  "020200": "7E8 05 42 02 00 01 33", "0600": "7E8 06 46 00 00 00 00 00",
  "0902": "7E8 10 14 49 02 01 4B 4D 46\n7E8 21 57 42 58 37 48 41 45\n7E8 22 55 31 32 33 34 35 36",
};
function autoSimulado(): Elm & { enviados: string[] } {
  const enviados: string[] = [];
  return {
    enviados,
    canal: { nombre: "prueba", escribir: async () => undefined, cerrar: async () => undefined },
    cmd: async (c) => {
      enviados.push(c);
      if (c.startsWith("AT")) return AUTO[c] ?? "OK";
      if (c === "3E00") return "NO DATA";
      return AUTO[c] ?? "NO DATA";
    },
  };
}

describe("leer con el ELM327 desde el navegador", () => {
  it("lee todo y lo entrega como la app de Android", async () => {
    const elm = autoSimulado();
    const r = await escanear(elm, () => undefined, new AbortController().signal);
    // Solo comandos de lectura: nunca el 04 (borrar) ni rutinas.
    expect(elm.enviados.some((c) => c === "04" || /^(31|2E|2F|10|27)/.test(c))).toBe(false);
    expect(r._soportados).toContain("010C");
    expect(elm.enviados).toContain("020500"); // cuadro congelado completo
    const l = leerResultadoElm(empaquetar(r))!;
    expect(l.app).toBe("web-1.3.0");
    expect(l.lectura.codigos.map((c) => c.codigo)).toContain("P0133");
    expect(l.lectura.vehiculo.vin).toBe("KMFWBX7HAEU123456");
    expect(l.lectura.parametros.find((p) => p.nombre === "RPM del motor")?.valor).toBe("750");
  });

  it("si el ELM327 se corta en las pruebas (broken pipe), entrega lo leído", async () => {
    const elm = autoSimulado();
    const normal = elm.cmd;
    let cortado = false;
    elm.cmd = async (c, ms) => {
      if (c === "0600" || cortado) { cortado = true; throw new Error("broken pipe"); }
      return normal(c, ms);
    };
    const r = await escanear(elm, () => undefined, new AbortController().signal);
    expect(r.corte).toBe("pruebas");
    const l = leerResultadoElm(empaquetar(r))!;
    expect(l.corte).toBe("pruebas");
    expect(l.lectura.codigos.map((c) => c.codigo)).toContain("P0133");
    expect(l.lectura.parametros.length).toBeGreaterThan(3);
  });

  it("datos en vivo: graba y se entiende", async () => {
    const elm = autoSimulado();
    const parar = new AbortController();
    let vueltas = 0;
    const g = await grabarVivo(elm, pidsVivo(["010C", "0105"]), "A6", () => { if (++vueltas >= 3) parar.abort(); }, parar.signal);
    expect(g.pids).toEqual(["0C", "05"]);
    expect(g.m["0C"][0]).toBe("0BB8");
    const l = leerResultadoElm(empaquetar({ v: 1, app: "web-1.3.0", elm: "", bateria: "", protocolo: "6", obd: [{ c: "0100", r: AUTO["0100"] }], _soportados: [], vivo: g }))!;
    expect(l.vivo?.[0].v[0]).toBe(750);
    expect(datosPid("7E9 04 41 0C 00 00\n7E8 04 41 0C 0B B8", 0x0c)).toBe("0BB8");
  });
});
