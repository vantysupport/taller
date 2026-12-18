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
  let cabecera = "7DF";
  return {
    enviados,
    canal: { nombre: "prueba", escribir: async () => undefined, cerrar: async () => undefined },
    cmd: async (c) => {
      enviados.push(c);
      if (c.startsWith("ATSH")) cabecera = c.slice(4);
      if (c.startsWith("AT")) return AUTO[c] ?? "OK";
      // El motor contesta a todo; un ABS antiguo (760) no contesta a 3E00 pero sí dice «no sé» a 22F190.
      if (cabecera === "7E0" && c === "3E00") return "7E8 02 7E 00";
      if (cabecera === "760" && c === "22F190") return "768 03 7F 22 11";
      if (cabecera === "760" && c === "1902FF") return "768 03 7F 19 11";
      if (cabecera === "760" && c === "1800FF00") return "768 05 58 01 41 41 E0";
      if (/^(3E00|22F1|1902|1800)/.test(c)) return "NO DATA";
      return AUTO[c] ?? "NO DATA";
    },
  };
}

describe("red CAN de 29 bits", () => {
  it("encuentra los módulos con la dirección 18DA y los nombra", async () => {
    const enviados: string[] = [];
    let cab = "";
    const elm: Elm = {
      canal: { nombre: "prueba", escribir: async () => undefined, cerrar: async () => undefined },
      cmd: async (c) => {
        enviados.push(c);
        if (c.startsWith("ATSH")) cab = c.slice(4);
        if (c === "ATZ") return "ELM327 v1.5";
        if (c === "ATDPN") return "A7";
        if (c.startsWith("AT")) return "OK";
        if (c === "0100") return "18 DA F1 10 06 41 00 98 18 80 13";
        if (c === "03") return "18 DA F1 10 04 43 01 01 01";
        if (cab === "DA10F1" && c === "3E00") return "18 DA F1 10 02 7E 00";
        if (cab === "DA28F1" && c === "3E00") return "18 DA F1 28 02 7E 00";
        if (cab === "DA28F1" && c === "1902FF") return "18 DA F1 28 07 59 02 FF 41 41 00 09";
        return "NO DATA";
      },
    };
    const r = await escanear(elm, () => undefined, new AbortController().signal);
    expect(enviados).toContain("ATCP18");
    const l = leerResultadoElm(empaquetar(r))!;
    expect(l.red.modulos.map((m) => [m.direccion, m.nombre])).toEqual([["18DA10F1", "Motor (PCM/ECM)"], ["18DA28F1", "Módulo 28"]]);
    expect(l.lectura.codigos.map((c) => c.codigo)).toEqual(["P0101", "C0141"]);
  });
});

describe("leer con el ELM327 desde el navegador", () => {
  it("lee todo y lo entrega como la app de Android", async () => {
    const elm = autoSimulado();
    const r = await escanear(elm, () => undefined, new AbortController().signal);
    // Solo comandos de lectura: nunca el 04 (borrar) ni rutinas.
    expect(elm.enviados.some((c) => c === "04" || /^(31|2E|2F|10|27)/.test(c))).toBe(false);
    expect(r._soportados).toContain("010C");
    expect(elm.enviados).toContain("020500"); // cuadro congelado completo
    const l = leerResultadoElm(empaquetar(r))!;
    expect(l.app).toBe("web-1.3.9");
    expect(l.lectura.codigos.map((c) => c.codigo)).toContain("P0133");
    expect(l.lectura.vehiculo.vin).toBe("KMFWBX7HAEU123456");
    expect(l.lectura.parametros.find((p) => p.nombre === "RPM del motor")?.valor).toBe("750");
    // El ABS antiguo se encontró aunque no contestó a la primera pregunta, con su falla.
    expect(l.red.modulos.map((m) => m.direccion)).toEqual(["7E0", "760"]);
    expect(l.lectura.codigos.some((c) => c.codigo.startsWith("C0141"))).toBe(true);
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
    const l = leerResultadoElm(empaquetar({ v: 1, app: "web-1.3.9", elm: "", bateria: "", protocolo: "6", obd: [{ c: "0100", r: AUTO["0100"] }], _soportados: [], vivo: g }))!;
    expect(l.vivo?.[0].v[0]).toBe(750);
    expect(datosPid("7E9 04 41 0C 00 00\n7E8 04 41 0C 0B B8", 0x0c)).toBe("0BB8");
  });
});

describe("escaneo en vivo", () => {
  it("avisa cada paso y cada módulo apenas contesta", async () => {
    const { aplicarEvento, VISTA_INICIAL } = await import("@/componentes/EscaneoEnVivo");
    let cab = "";
    const elm: Elm = {
      canal: { nombre: "prueba", escribir: async () => undefined, cerrar: async () => undefined },
      cmd: async (c) => {
        if (c.startsWith("ATSH")) cab = c.slice(4);
        if (c === "ATZ") return "ELM327 v1.5";
        if (c === "ATDPN") return "A6";
        if (c.startsWith("AT")) return "OK";
        if (c === "0100") return "7E8 06 41 00 98 18 80 13";
        if (cab === "7E0" && c === "3E00") return "7E8 02 7E 00";
        if (cab === "7D1" && c === "3E00") return "7D9 02 7E 00";
        if (cab === "7D1" && c === "1902FF") return "7D9 07 59 02 FF 41 41 00 09";
        return "NO DATA";
      },
    };
    const pasos: string[] = [];
    let vista = VISTA_INICIAL;
    await escanear(elm, () => undefined, new AbortController().signal, (e) => {
      if (e.tipo === "paso") pasos.push(e.paso);
      vista = aplicarEvento(vista, e);
    });
    expect(pasos).toEqual(["conectar", "protocolo", "datos", "congelado", "modulos", "pruebas"]);
    expect(vista.protocolo).toBe("6");
    expect(vista.modulos.map((m) => m.id)).toEqual(["7E0", "7D1"]);
  });
});

describe("datos que el auto no anota", () => {
  it("pide igual el MAP y el MAF, y si contestan entran a los datos en vivo", async () => {
    const elm: Elm = {
      canal: { nombre: "prueba", escribir: async () => undefined, cerrar: async () => undefined },
      cmd: async (c) => {
        if (c === "ATZ") return "ELM327 v1.5";
        if (c === "ATDPN") return "A6";
        if (c.startsWith("AT")) return "OK";
        // La lista solo dice 0C y 0D, pero el MAF contesta.
        if (c === "0100") return "7E8 06 41 00 00 18 00 00";
        if (c === "010C") return "7E8 04 41 0C 0C 80";
        if (c === "0110") return "7E8 04 41 10 01 90";
        return "NO DATA";
      },
    };
    const r = await escanear(elm, () => undefined, new AbortController().signal);
    expect(r._soportados).toContain("0110");
    expect(r._soportados).not.toContain("010B");
    const l = leerResultadoElm(empaquetar(r))!;
    expect(l.lectura.parametros.find((p) => /MAF/.test(p.nombre))?.valor).toBe("4");
  });
});
