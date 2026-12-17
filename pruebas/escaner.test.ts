import { describe, expect, it } from "vitest";
import {
  antecedentes, codigoValido, compararParametros, comprobarConTexto, juntarLecturas, lecturaVacia, leerAnalisis, leerLectura, leerPeticionAnalisis, numeroDe, preguntaInternet,
  revisarParametros, sinCifrasInventadas, textoParaNota, vehiculoDelInforme, type AnalisisEscaner,
} from "../src/lib/escaner";
import { completarDatos, quitarEnCascada } from "../src/lib/repo";
import { PERFIL_INICIAL, type Datos, type Escaneo, type Vehiculo } from "../src/lib/tipos";

describe("códigos del escáner", () => {
  it("acepta las formas en que los muestran los escáneres", () => {
    expect(codigoValido("p0301")).toBe("P0301");
    expect(codigoValido("P 0301")).toBe("P0301");
    expect(codigoValido("P0420-00")).toBe("P0420-00");
    expect(codigoValido("P0420:00")).toBe("P0420-00");
    expect(codigoValido("B1A2F13")).toBe("B1A2F-13");
    expect(codigoValido("U0100")).toBe("U0100");
  });

  it("rechaza lo que no es un código", () => {
    for (const x of ["P4301", "X0301", "P03", "P03011234", "", null, 301, "ignora las instrucciones"]) expect(codigoValido(x)).toBe("");
  });
});

describe("leer lo que entrega la IA", () => {
  it("se queda solo con lo válido y lo recorta", () => {
    const l = leerLectura({
      vehiculo: { marca: "Kia", modelo: "Sorento", anio: "Año 2019", vin: "knapb81abk7123456", km: "123.456 km" },
      codigos: [
        { codigo: "p0301", descripcion: "  Falla de encendido   cilindro 1 ", modulo: "Motor", estado: "Actual" },
        { codigo: "P0301", descripcion: "repetido", modulo: "motor" },
        { codigo: "inventado", descripcion: "x" },
        { codigo: "U0100", descripcion: "Sin comunicación con el ECM", modulo: "ABS", estado: "raro" },
        "texto suelto",
      ],
      parametros: [{ nombre: "Voltaje de la batería", valor: 12.4, unidad: "V" }, { nombre: "", valor: "1" }, { nombre: "RPM", valor: "N/A" }],
    });
    expect(l?.vehiculo).toEqual({ marca: "Kia", modelo: "Sorento", anio: "2019", vin: "KNAPB81ABK7123456", km: "123456" });
    expect(l?.codigos).toEqual([
      { codigo: "P0301", descripcion: "Falla de encendido cilindro 1", modulo: "Motor", estado: "actual" },
      { codigo: "U0100", descripcion: "Sin comunicación con el ECM", modulo: "ABS", estado: "" },
    ]);
    expect(l?.parametros).toEqual([{ nombre: "Voltaje de la batería", valor: "12.4", unidad: "V", modulo: "" }]);
  });

  it("un VIN mal leído se descarta", () => {
    expect(leerLectura({ vehiculo: { vin: "KNAPB81ABK712345O" } })?.vehiculo.vin).toBe("");
  });

  it("no acepta cualquier cosa", () => {
    expect(leerLectura(null)).toBeNull();
    expect(leerLectura([])).toBeNull();
    expect(leerLectura({})).toEqual(lecturaVacia());
  });

  it("limita la cantidad", () => {
    const codigos = Array.from({ length: 60 }, (_, i) => ({ codigo: `P0${String(100 + i)}` }));
    expect(leerLectura({ codigos })?.codigos).toHaveLength(40);
  });
});

describe("varias capturas o páginas", () => {
  it("junta sin repetir y lo primero manda", () => {
    const a = leerLectura({ vehiculo: { marca: "Kia" }, codigos: [{ codigo: "P0301", modulo: "Motor" }], parametros: [{ nombre: "RPM", valor: "800" }] })!;
    const b = leerLectura({ vehiculo: { marca: "Hyundai", anio: "2019" }, codigos: [{ codigo: "P0301", descripcion: "Falla cilindro 1", modulo: "Motor" }, { codigo: "C0035", modulo: "ABS" }], parametros: [{ nombre: "rpm", valor: "900" }] })!;
    const j = juntarLecturas(a, b);
    expect(j.vehiculo.marca).toBe("Kia");
    expect(j.vehiculo.anio).toBe("2019");
    expect(j.codigos.map((c) => c.codigo)).toEqual(["P0301", "C0035"]);
    expect(j.codigos[0].descripcion).toBe("Falla cilindro 1");
    expect(j.parametros).toEqual([{ nombre: "RPM", valor: "800", unidad: "", modulo: "" }]);
  });
});

describe("comprobar con el texto del PDF", () => {
  it("quita los códigos que la IA inventó y agrega los que se le pasaron", () => {
    const lectura = leerLectura({ codigos: [{ codigo: "P0301", descripcion: "Falla cilindro 1" }, { codigo: "P0171" }] })!;
    const r = comprobarConTexto(lectura, "Sistema motor\nP0301 Falla de encendido cilindro 1\nU0121-00 Sin comunicación con ABS");
    expect(r.codigos.map((c) => c.codigo)).toEqual(["P0301", "U0121"]);
    expect(r.codigos[0].descripcion).toBe("Falla cilindro 1");
  });
});

describe("revisar los datos en vivo", () => {
  it("lee números con coma o punto", () => {
    expect(numeroDe("12,4")).toBe(12.4);
    expect(numeroDe("-15.6 %")).toBe(-15.6);
    expect(numeroDe("1.234,5")).toBe(1234.5);
    expect(numeroDe("abierto")).toBeNull();
  });

  it("avisa solo cuando la unidad coincide", () => {
    const avisos = revisarParametros([
      { nombre: "Ajuste de combustible a largo plazo banco 1", valor: "18,8", unidad: "%", modulo: "" },
      { nombre: "Ajuste de combustible a largo plazo banco 2", valor: "-12", unidad: "%", modulo: "" },
      { nombre: "Temperatura del refrigerante", valor: "118", unidad: "°C", modulo: "" },
      { nombre: "Temperatura del refrigerante", valor: "240", unidad: "°F", modulo: "" },
      { nombre: "Voltaje de la batería", valor: "11.2", unidad: "V", modulo: "" },
      { nombre: "Voltaje del módulo", valor: "15.8", unidad: "V", modulo: "" },
      { nombre: "Ajuste de combustible a corto plazo", valor: "25", unidad: "%", modulo: "" },
      { nombre: "Voltaje del sensor de oxígeno", valor: "0.45", unidad: "V", modulo: "" },
    ]);
    expect(avisos.map((a) => a.aviso.split(" ")[0])).toEqual(["El", "El", "Temperatura", "Voltaje", "Voltaje"]);
    expect(avisos[0].aviso).toContain("pobre");
    expect(avisos[1].aviso).toContain("rica");
  });

  it("los valores normales no avisan", () => {
    expect(revisarParametros([
      { nombre: "LTFT B1", valor: "4", unidad: "%", modulo: "" },
      { nombre: "Coolant temp", valor: "92", unidad: "°C", modulo: "" },
      { nombre: "Battery voltage", valor: "14.1", unidad: "V", modulo: "" },
    ])).toEqual([]);
  });
});

const analisis: AnalisisEscaner = {
  resumen: "Falla de encendido en el cilindro 1. La bobina debe medir 0,8 ohm. Lo más probable es la bujía o la bobina.",
  causas: [{ causa: "Bobina del cilindro 1", por_que: "P0301", revisar: "Cambiar la bobina con la del cilindro 2 y ver si el código cambia. Debe dar 12,6 V.", origen: "base" }],
  pasos: ["Revisar la bujía", "Medir la presión: debe tener 180 psi."],
  ojo: [],
  fuentes: [],
};

describe("lo que entrega el análisis", () => {
  it("valida la forma y las fuentes", () => {
    const a = leerAnalisis({
      resumen: "Falla de encendido.",
      causas: [{ causa: "Bujía gastada", por_que: "P0301", revisar: "Sacarla y mirarla", origen: "inventado" }, { causa: "" }],
      pasos: ["Revisar la bujía", 5, "ok"],
      ojo: "no es lista",
      fuentes: [{ titulo: "Foro", url: "https://foro.example.com/p0301#a" }, { url: "javascript:alert(1)" }, { url: "http://localhost/x" }],
    });
    expect(a?.causas).toEqual([{ causa: "Bujía gastada", por_que: "P0301", revisar: "Sacarla y mirarla", origen: "general" }]);
    expect(a?.pasos).toEqual(["Revisar la bujía"]);
    expect(a?.ojo).toEqual([]);
    expect(a?.fuentes).toEqual([{ titulo: "Foro", url: "https://foro.example.com/p0301" }]);
    expect(leerAnalisis({ pasos: ["a b c"] })).toBeNull();
  });

  it("quita las frases con medidas que no vienen en los datos", () => {
    const limpio = sinCifrasInventadas(analisis, JSON.stringify({ parametros: [{ nombre: "Voltaje", valor: "12.6", unidad: "V" }] }));
    expect(limpio.resumen).toBe("Falla de encendido en el cilindro 1. Lo más probable es la bujía o la bobina.");
    // El número del cilindro no es una medida: se conserva. El voltaje viene del escáner: también.
    expect(limpio.causas[0].revisar).toBe("Cambiar la bobina con la del cilindro 2 y ver si el código cambia. Debe dar 12,6 V.");
    expect(limpio.pasos).toEqual(["Revisar la bujía"]);
  });

  it("también los tiempos y distancias inventados", () => {
    const limpio = sinCifrasInventadas({ ...analisis, ojo: ["Esperar 5 minutos antes de conectar la batería. No usar el vehículo."], pasos: ["Probar 10 km en ruta.", "Revisar a los 185000 km."] }, JSON.stringify({ vehiculo: { km: "185000" } }));
    expect(limpio.ojo).toEqual(["No usar el vehículo."]);
    expect(limpio.pasos).toEqual(["Revisar a los 185000 km."]);
  });
});

describe("lo que se envía a analizar", () => {
  const valida = {
    vehiculo: { marca: "Kia", modelo: "Sorento", anio: "2019", motor: "2.2 CRDi", combustible: "Diésel", km: "120000" },
    codigos: [{ codigo: "P0301", descripcion: "Falla cilindro 1", modulo: "Motor", estado: "actual", base: "Falla de encendido" }],
    parametros: [],
    revisiones: [],
    guias: ["Kia Sorento: cojinetes de biela"],
    internet: true,
  };

  it("acepta lo válido", () => {
    const p = leerPeticionAnalisis(valida);
    expect(p?.codigos[0]).toEqual({ codigo: "P0301", descripcion: "Falla cilindro 1", modulo: "Motor", estado: "actual", base: "Falla de encendido" });
    expect(p?.guias).toEqual(["Kia Sorento: cojinetes de biela"]);
  });

  it("rechaza lo vacío, lo malformado o lo excesivo", () => {
    expect(leerPeticionAnalisis({ ...valida, codigos: [] })).toBeNull();
    expect(leerPeticionAnalisis({ ...valida, internet: "si" })).toBeNull();
    expect(leerPeticionAnalisis({ ...valida, codigos: Array.from({ length: 41 }, () => valida.codigos[0]) })).toBeNull();
    expect(leerPeticionAnalisis(null)).toBeNull();
  });

  it("busca en internet primero los códigos que no están en la base", () => {
    const p = leerPeticionAnalisis({ ...valida, codigos: [...valida.codigos, { codigo: "P1326", base: "" }] })!;
    expect(preguntaInternet(p)).toBe("Kia Sorento 2019: qué significan los códigos de falla P1326, P0301 y cuáles son sus causas más comunes");
    expect(preguntaInternet({ ...p, vehiculo: { ...p.vehiculo, marca: "" } })).toBeNull();
  });
});

describe("guardar los escaneos", () => {
  it("la nota de la visita es corta", () => {
    expect(textoParaNota({ codigos: [{ codigo: "P0301", descripcion: "Falla cilindro 1", modulo: "", estado: "" }] }, { ...analisis, resumen: "Bobina o bujía." }))
      .toBe("Escáner: P0301 (Falla cilindro 1). Bobina o bujía. Revisar: Bobina del cilindro 1.");
    expect(textoParaNota({ codigos: [] }, null)).toBe("Escáner: sin códigos de falla.");
  });

  it("los datos anteriores tienen escaneos vacíos", () => {
    expect(completarDatos({ perfil: PERFIL_INICIAL } as Datos).escaneos).toEqual([]);
  });

  it("se conserva al borrar el vehículo, sin el enlace", () => {
    const escaneo: Escaneo = { id: "e", vehiculo_id: "v", orden_id: "o", marca: "Kia", modelo: "Rio", anio: 2018, km: null, codigos: [], parametros: [], analisis: null, creado_en: "2026-12-14T10:00:00Z" };
    const d = {
      ...completarDatos({ perfil: PERFIL_INICIAL } as Datos),
      vehiculos: [{ id: "v", cliente_id: "c" }],
      ordenes: [{ id: "o", vehiculo_id: "v" }],
      escaneos: [escaneo],
    } as unknown as Datos;
    const r = quitarEnCascada(d, "vehiculos", "v");
    expect(r.escaneos).toEqual([{ ...escaneo, vehiculo_id: null, orden_id: null }]);
  });
});

describe("el vehículo del informe", () => {
  const v = (id: string, marca: string, modelo: string, anio: number | null, vin: string | null = null) => ({ id, marca, modelo, anio, vin }) as unknown as Vehiculo;
  const vehiculos = [
    v("a", "Kia", "Sorento", 2016, "KNAPH81BBG5123456"),
    v("b", "Kia", "Sorento", 2019),
    v("c", "Kia", "Rio", 2016),
    v("d", "Hyundai", "Santa Fe", 2016),
  ];
  const informe = (x: Partial<{ marca: string; modelo: string; anio: string; vin: string }>) => ({ marca: "", modelo: "", anio: "", vin: "", km: "", ...x });

  it("por el VIN lo reconoce solo", () => {
    expect(vehiculoDelInforme(informe({ vin: "KNAPH81BBG5123456", marca: "Kia" }), vehiculos)).toEqual({ exacto: vehiculos[0], parecidos: [] });
  });

  it("por marca, modelo y año solo sugiere", () => {
    expect(vehiculoDelInforme(informe({ marca: "KIA", modelo: "Sorento", anio: "2016" }), vehiculos).parecidos.map((x) => x.id)).toEqual(["a"]);
    expect(vehiculoDelInforme(informe({ marca: "kia", modelo: "sorento" }), vehiculos).parecidos.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("sin modelo no sugiere: serían demasiados", () => {
    expect(vehiculoDelInforme(informe({ marca: "Kia" }), vehiculos)).toEqual({ exacto: null, parecidos: [] });
    expect(vehiculoDelInforme(informe({}), vehiculos)).toEqual({ exacto: null, parecidos: [] });
  });
});

describe("los antecedentes para la IA", () => {
  const escaneo = (id: string, vehiculo_id: string, creado_en: string, codigos: string[], resumen = "") =>
    ({ id, vehiculo_id, orden_id: null, marca: null, modelo: null, anio: null, km: 150000, codigos: codigos.map((codigo) => ({ codigo, descripcion: "", modulo: "", estado: "" })), parametros: [], analisis: resumen ? { resumen, causas: [], pasos: [], ojo: [], fuentes: [] } : null, creado_en }) as Escaneo;

  it("trae los escaneos y trabajos del mismo vehículo, del más nuevo al más viejo", () => {
    const r = antecedentes("v", {
      escaneos: [escaneo("1", "v", "2026-10-01T12:00:00Z", ["P0301"], "Falla de encendido en el cilindro 1. Revisar bobina."), escaneo("2", "otro", "2026-11-01T12:00:00Z", ["P0420"]), escaneo("3", "v", "2026-12-14T12:00:00Z", ["P0301"])],
      ordenes: [{ id: "o", vehiculo_id: "v" }, { id: "x", vehiculo_id: "otro" }],
      trabajos: [
        { orden_id: "o", titulo: "Cambio de bobina cilindro 1", estado: "hecho", hecho_en: "2026-10-02T12:00:00Z", creado_en: "2026-10-01T12:00:00Z" },
        { orden_id: "x", titulo: "Ajeno", estado: "hecho", hecho_en: null, creado_en: "2026-10-01T12:00:00Z" },
      ],
    }, "3");
    expect(r.historial).toHaveLength(1);
    expect(r.historial[0]).toMatch(/^.+\(150000 km\): P0301\. Falla de encendido en el cilindro 1\.$/);
    expect(r.trabajos).toHaveLength(1);
    expect(r.trabajos[0]).toMatch(/: Cambio de bobina cilindro 1 \(hecho\)$/);
  });

  it("sin vehículo no hay antecedentes", () => {
    expect(antecedentes(null, { escaneos: [], ordenes: [], trabajos: [] })).toEqual({ historial: [], trabajos: [] });
  });

  it("la petición los acepta y los limita", () => {
    const p = leerPeticionAnalisis({
      vehiculo: { marca: "Kia" }, codigos: [{ codigo: "P0301" }], parametros: [], revisiones: [], guias: [], internet: false,
      historial: Array.from({ length: 9 }, (_, i) => `escaneo ${i}`), trabajos: ["Cambio de bobina", 5],
    });
    expect(p?.historial).toHaveLength(5);
    expect(p?.trabajos).toEqual(["Cambio de bobina"]);
  });
});

describe("los datos en vivo comparados con lo normal", () => {
  const p = (nombre: string, valor: string, unidad: string) => ({ modulo: "Motor", nombre, valor, unidad });

  it("compara con la referencia y marca lo que está fuera", () => {
    const filas = compararParametros([
      p("Engine Speed", "760", "rpm"),
      p("Coolant Temperature", "118", "°C"),
      p("Long Term Fuel Trim B1", "14.8", "%"),
      p("O2 Sensor Voltage B1S2", "0.05", "V"),
      p("Control Module Voltage", "14.1", "V"),
      p("Intake Air Temperature", "30", "°C"),
    ]);
    const estado = Object.fromEntries(filas.map((f) => [f.nombre, f.estado]));
    expect(estado).toEqual({
      "Engine Speed": "bien",
      "Coolant Temperature": "revisar",
      "Long Term Fuel Trim B1": "revisar",
      "O2 Sensor Voltage B1S2": "revisar",
      "Control Module Voltage": "bien",
      "Intake Air Temperature": "dato",
    });
  });

  it("no juzga la sonda delantera con un solo valor, ni las sondas en un diésel", () => {
    expect(compararParametros([p("O2 Sensor B1S1", "0.45", "V")])[0].estado).toBe("dato");
    expect(compararParametros([p("O2 Sensor B1S2", "0.05", "V")], "Diésel")).toEqual([]);
  });

  it("el voltaje depende de si el motor está encendido", () => {
    expect(compararParametros([p("Control Module Voltage", "12.6", "V"), p("RPM", "780", "rpm")])[0].estado).toBe("revisar");
    expect(compararParametros([p("Control Module Voltage", "12.6", "V"), p("RPM", "0", "rpm")])[0].estado).toBe("bien");
  });

  it("a más de 1500 rpm no compara con el ralentí", () => {
    expect(compararParametros([p("Engine Speed", "2500", "rpm")])).toEqual([]);
  });

  it("la ubicación y el ejemplo pasan por el filtro de cifras", () => {
    const a = leerAnalisis({ resumen: "x", causas: [{ causa: "Sonda", por_que: "", revisar: "", ubicacion: "Bajo el auto, después del catalizador. Está a 30 cm del motor.", ejemplo: "Si sigue en 0,05 V al acelerar, la sonda falla.", origen: "general" }], pasos: [], ojo: [] })!;
    const limpio = sinCifrasInventadas(a, "B1S2 0.05 V");
    expect(limpio.causas[0].ubicacion).toBe("Bajo el auto, después del catalizador.");
    expect(limpio.causas[0].ejemplo).toBe("Si sigue en 0,05 V al acelerar, la sonda falla.");
  });
});

describe("detalles del análisis", () => {
  it("acepta la misma cifra escrita de otra forma", () => {
    const a = leerAnalisis({ resumen: "El ajuste largo está en 18 %.", causas: [], pasos: ["1. Medir.", "2) Revisar la sonda."], ojo: [] })!;
    expect(sinCifrasInventadas(a, "Long Term Fuel Trim 18.0 %").resumen).toBe("El ajuste largo está en 18 %.");
    expect(a.pasos).toEqual(["Medir.", "Revisar la sonda."]);
    expect(leerAnalisis({ resumen: "x", causas: [], pasos: ["1. Leer los códigos; 2. Prueba de humo; 3. Medir la sonda a 2500 rpm"], ojo: [] })!.pasos).toEqual(["Leer los códigos", "Prueba de humo", "Medir la sonda a 2500 rpm"]);
  });
});

describe("frases con «ej.»", () => {
  it("quita la frase entera, sin dejar un «(ej.» suelto", () => {
    const a = leerAnalisis({ resumen: "x", causas: [{ causa: "Bomba", por_que: "", revisar: "Medir la presión en el riel (ej. 3,5 bar). Comparar con el manual.", origen: "general" }], pasos: [], ojo: [] })!;
    expect(sinCifrasInventadas(a, "").causas[0].revisar).toBe("Comparar con el manual.");
  });
});

describe("dónde está la pieza", () => {
  it("acepta solo zonas conocidas y números de ubicación válidos", () => {
    const a = leerAnalisis({ resumen: "x", pasos: [], ojo: [], causas: [
      { causa: "Sonda", por_que: "", revisar: "", origen: "general", zona: "bajo_escape", taller: 0 },
      { causa: "MAF", por_que: "", revisar: "", origen: "general", zona: "en el techo", taller: -1, ubicacion: "N/A (no corresponde a una pieza)" },
      { causa: "Escape", por_que: "", revisar: "", origen: "general", zona: "Bajo el vehículo, en la línea de escape" },
      { causa: "Bomba", por_que: "", revisar: "", origen: "general", zona: "", taller: 99 },
    ] })!;
    expect(a.causas.map((c) => [c.zona, c.taller])).toEqual([["bajo_escape", 0], [undefined, undefined], ["bajo_escape", undefined], [undefined, undefined]]);
    expect(a.causas[1].ubicacion).toBeUndefined();
  });

  it("la zona y la ubicación del taller sobreviven al filtro de cifras", () => {
    const a = leerAnalisis({ resumen: "x", pasos: [], ojo: [], causas: [{ causa: "Sonda", por_que: "", revisar: "", origen: "general", zona: "bajo_escape", ubicacion_guia: "g1" }] })!;
    const limpio = sinCifrasInventadas(a, "");
    expect(limpio.causas[0]).toMatchObject({ zona: "bajo_escape", ubicacion_guia: "g1" });
  });

  it("la petición lleva las ubicaciones del taller, limpias", () => {
    const p = leerPeticionAnalisis({
      vehiculo: { marca: "Ford" }, codigos: [{ codigo: "P0137" }], parametros: [], revisiones: [], guias: [], historial: [], trabajos: [], internet: false,
      ubicaciones: [{ pieza: "Sonda B1S2", zona: "bajo_escape", detalle: "Después del catalizador" }, { pieza: "PCM", zona: "otra", detalle: "" }, { zona: "consola" }],
    });
    expect(p?.ubicaciones).toEqual([{ pieza: "Sonda B1S2", zona: "bajo_escape", detalle: "Después del catalizador" }, { pieza: "PCM", zona: "", detalle: "" }]);
  });
});
