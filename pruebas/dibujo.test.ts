import { describe, expect, it } from "vitest";
import { dondeMarcar, leerDisposicion, leerPieza, NOMBRE_DISPOSICION, PIEZAS } from "../src/lib/dibujo";
import { explicarSubtipo, subtipoDe, textoSubtipo } from "../src/lib/subtipos";
import { datosDelPaso, leerAnalisis, sinCifrasInventadas } from "../src/lib/escaner";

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

describe("pasos explicados", () => {
  const base = { resumen: "x", causas: [], ojo: [] };
  it("lee cada paso con su detalle y deja la acción en pasos", () => {
    const a = leerAnalisis({ ...base, pasos: [
      { accion: "1. Medir alimentación y masa en el conector del BCM", herramienta: "Multímetro", dato: "", como: ["Poner el contacto", "2) Punta negra a masa del chasis"], pieza: "Conector del BCM", componente: PIEZAS.modulo_carroceria.nombre, zona: "Bajo el tablero, lado del conductor", certeza: "Ubicación habitual en este tipo de vehículo", ubicacion: "Bajo el tablero, a la izquierda de la columna", taller: -1, si_bien: "Seguir con el paso 2.", si_mal: "Reparar la masa." },
      { accion: "Borrar códigos y probar", herramienta: "", dato: "N/A", como: [], pieza: "", componente: "Otra o ninguna", zona: "Ninguna", certeza: "Ubicación habitual en este tipo de vehículo", ubicacion: "", taller: -1, si_bien: "", si_mal: "" },
    ] })!;
    expect(a.pasos).toEqual(["Medir alimentación y masa en el conector del BCM", "Borrar códigos y probar"]);
    expect(a.detalle![0]).toMatchObject({ herramienta: "Multímetro", como: ["Poner el contacto", "Punta negra a masa del chasis"], componente: "modulo_carroceria", zona: "tablero_conductor", pieza: "Conector del BCM", si_mal: "Reparar la masa." });
    expect(a.detalle![0].dato).toBeUndefined();
    expect(a.detalle![1]).toEqual({ accion: "Borrar códigos y probar", como: [], certeza: "habitual" });
  });
  it("los análisis antiguos, con pasos en texto, siguen igual", () => {
    const a = leerAnalisis({ ...base, pasos: ["1. Revisar la batería; 2. Medir la masa"] })!;
    expect(a.pasos).toEqual(["Revisar la batería", "Medir la masa"]);
    expect(a.detalle).toBeUndefined();
  });
  it("las cifras inventadas se quitan también de los pasos", () => {
    const a = leerAnalisis({ ...base, pasos: [{ accion: "Medir la masa", como: ["Debe marcar 0,1 V o menos.", "Con el contacto puesto."], dato: "O2 B1S2: 0,04 V", si_mal: "Si marca más de 0,3 V, reparar la masa." }] })!;
    const limpio = sinCifrasInventadas(a, "0.04");
    expect(limpio.detalle![0]).toMatchObject({ como: ["Con el contacto puesto."], dato: "O2 B1S2: 0,04 V" });
    expect(limpio.detalle![0].si_mal).toBeUndefined();
  });
  it("encuentra los datos en vivo que nombra el paso", () => {
    const comparacion = [
      { nombre: "O2 Sensor Voltage B1S2", valor: "0.04 V", normal: "Entre 0,5 y 0,8 V", estado: "revisar" as const },
      { nombre: "Engine Speed", valor: "780 rpm", normal: "600 a 1000 rpm", estado: "bien" as const },
    ];
    expect(datosDelPaso("O2 Sensor Voltage B1S2: 0,04 V; normal entre 0,5 y 0,8 V", comparacion).map((c) => c.nombre)).toEqual(["O2 Sensor Voltage B1S2"]);
    expect(datosDelPaso(undefined, comparacion)).toEqual([]);
  });
});

describe("pasos explicados, ida y vuelta", () => {
  it("un análisis ya leído se vuelve a leer igual (servidor → navegador → guardado)", () => {
    const a = leerAnalisis({ resumen: "x", causas: [], ojo: [], pasos: [{ accion: "Medir la masa del BCM", como: ["Contacto puesto"], herramienta: "Multímetro", zona: "Bajo el tablero, lado del conductor" }] })!;
    const otra = leerAnalisis(JSON.parse(JSON.stringify(a)))!;
    expect(otra).toEqual(a);
    expect(otra.detalle![0]).toMatchObject({ herramienta: "Multímetro", zona: "tablero_conductor" });
  });
});

describe("cifras inventadas en kilo ohmios", () => {
  it("quita «0.5‑2 kΩ» si no viene en los datos", () => {
    const a = leerAnalisis({ resumen: "x", causas: [], ojo: [], pasos: [{ accion: "Medir la sonda", como: ["Comparar con especificación (≈0.5‑2 kΩ)", "Desconectar el conector"] }] })!;
    expect(sinCifrasInventadas(a, "").detalle![0].como).toEqual(["Desconectar el conector"]);
  });
});

describe("pieza nombrada en un paso de guía", () => {
  it("reconoce piezas por su nombre o sigla", async () => {
    const { piezaEnTexto } = await import("../src/lib/dibujo");
    expect(piezaEnTexto("Medir la sonda B1S2 con el motor caliente")).toBe("sonda_despues");
    expect(piezaEnTexto("Desconectar el borne negativo de la batería")).toBe("bateria");
    expect(piezaEnTexto("Limpiar la mariposa con limpiador")).toBe("cuerpo_aceleracion");
    expect(piezaEnTexto("Revisar alimentación en el BCM")).toBe("modulo_carroceria");
    expect(piezaEnTexto("Abrir los calipers con el freno de mano eléctrico en modo servicio")).toBe("freno_estacionamiento");
    expect(piezaEnTexto("Apretar las tuercas de la rueda")).toBeNull();
    expect(piezaEnTexto("Mantén presionado el botón del odómetro")).toBe("tablero_instrumentos");
  });
  it("las piezas de zona entera marcan las ruedas", async () => {
    const { dondeMarcar } = await import("../src/lib/dibujo");
    expect(dondeMarcar("freno_estacionamiento", null)?.vista).toBe("auto");
    expect(dondeMarcar("sensor_abs", null)?.vista).toBe("auto");
  });
});

describe("despiece numerado", () => {
  it("cada vista tiene referencias dentro del dibujo y toda pieza tiene ficha para la lupa", async () => {
    const { referencias } = await import("../src/componentes/DiagramaZona");
    const { FICHA_PIEZA } = await import("../src/componentes/FormaPieza");
    const { PIEZAS } = await import("../src/lib/dibujo");
    for (const vista of ["motor", "bajo", "cabina", "auto"] as const)
      for (const d of ["transversal", "longitudinal"] as const)
        for (const r of referencias(vista, d)) {
          expect(r.b[0]).toBeGreaterThan(0); expect(r.b[0]).toBeLessThan(360);
          expect(r.b[1]).toBeGreaterThan(0); expect(r.b[1]).toBeLessThan(248);
          if (r.id) expect(PIEZAS[r.id], r.id).toBeDefined();
        }
    for (const id of Object.keys(PIEZAS)) expect(FICHA_PIEZA[id as keyof typeof FICHA_PIEZA], id).toBeDefined();
  });
});

describe("silueta según la carrocería", () => {
  it("en un camión de cabina adelantada el motor va bajo la cabina y atrás hay caja de carga", async () => {
    const { referencias } = await import("../src/componentes/DiagramaZona");
    const nombres = referencias("auto", "longitudinal", "camion").map((r) => r.nombre);
    expect(nombres).toContain("Motor (bajo la cabina)");
    expect(nombres).toContain("Caja de carga");
    expect(referencias("auto", "transversal").map((r) => r.nombre)).toContain("Maleta");
  });
});
