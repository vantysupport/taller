import { describe, expect, it } from "vitest";
import { BORRADOR_VACIO, guiaDeBorrador } from "../src/componentes/Guias";
import {
  agregarDato, agregarPasos, buscarGuias, esGeneral, nombreDeDato, valorDeRespuesta, guiasPara, lecturaDeGuia, leerAnio, marcasDeGuias, paraQuien, pasosDe, pasosDictados, responderConGuias, textoDeGuia, textoTiempo,
} from "../src/lib/guias";
import type { Guia } from "../src/lib/tipos";

const guia = (c: Partial<Guia>): Guia => ({
  id: "g", titulo: "Guía", categoria: null, marca: null, modelo: null, anio_desde: null, anio_hasta: null, tipo: null, motor: null, pasos: "", datos: [],
  repuestos: null, herramientas: null, tiempo_min: null, fotos: [], archivos: [], zona: null, fijada: false, creado_en: "2026-12-01T12:00:00.000Z", editado_en: null, ...c,
});

describe("pasos", () => {
  it("un paso por línea, sin la numeración escrita y con los avisos aparte", () => {
    const pasos = pasosDe("1. Soltar la batería\n\n2) Sacar la rueda\nOjo: el perno se corta fácil\n- Apretar a 110 Nm");
    expect(pasos).toEqual([
      { texto: "Soltar la batería", aviso: false, numero: 1 },
      { texto: "Sacar la rueda", aviso: false, numero: 2 },
      { texto: "Ojo: el perno se corta fácil", aviso: true, numero: 0 },
      { texto: "Apretar a 110 Nm", aviso: false, numero: 3 },
    ]);
  });

  it("no confunde una palabra que empieza igual con un aviso", () => {
    expect(pasosDe("Ojal de la correa")[0].aviso).toBe(false);
    expect(pasosDe("IMPORTANTE: usar torquímetro")[0].aviso).toBe(true);
  });

  it("lo dictado queda con una oración por paso", () => {
    expect(pasosDictados("sacar las ruedas. soltar la pinza! revisar el disco")).toBe("Sacar las ruedas.\nSoltar la pinza!\nRevisar el disco");
    expect(agregarPasos("Paso uno\n", "Paso dos")).toBe("Paso uno\nPaso dos");
    expect(agregarPasos("", "Paso dos")).toBe("Paso dos");
  });
});

describe("para qué vehículo", () => {
  it("describe el vehículo o dice que sirve para todos", () => {
    expect(paraQuien(guia({}))).toBe("Todos los vehículos");
    expect(paraQuien(guia({ marca: "Kia", modelo: "Morning", anio_desde: 2011, anio_hasta: 2020 }))).toBe("Kia Morning 2011–2020");
    expect(paraQuien(guia({ tipo: "camion" }))).toBe("Todos los camión");
    expect(paraQuien(guia({ marca: "Toyota", anio_desde: 2016, motor: "2.4 diésel" }))).toBe("Toyota desde 2016 · Motor 2.4 diésel");
    expect(esGeneral(guia({ motor: "1.6" }))).toBe(true);
    expect(esGeneral(guia({ marca: "Kia" }))).toBe(false);
  });

  it("en la ficha muestra las que calzan, de la más a la menos específica", () => {
    const hilux = { marca: "Toyota", modelo: "Hilux Revo", anio: 2021, tipo: "pickup" as const };
    const guias = [
      guia({ id: "general", titulo: "Purga de frenos" }),
      guia({ id: "marca", titulo: "Escáner Toyota", marca: "TOYOTA" }),
      guia({ id: "modelo", titulo: "Embrague Hilux", marca: "Toyota", modelo: "Hilux", anio_desde: 2016 }),
      guia({ id: "viejo", titulo: "Hilux antigua", marca: "Toyota", modelo: "Hilux", anio_hasta: 2015 }),
      guia({ id: "otra", titulo: "Kia", marca: "Kia" }),
      guia({ id: "tipo", titulo: "Pickups", tipo: "pickup" }),
      guia({ id: "camion", titulo: "Camiones", tipo: "camion" }),
    ];
    expect(guiasPara(hilux, guias).map((g) => g.id)).toEqual(["modelo", "marca", "tipo"]);
    // Sin año conocido, no se descarta por año.
    expect(guiasPara({ ...hilux, anio: null }, guias).map((g) => g.id)).toEqual(["modelo", "viejo", "marca", "tipo"]);
  });
});

describe("buscar", () => {
  const guias = [
    guia({ id: "a", titulo: "Cambio de embrague", marca: "Toyota", modelo: "Hilux", categoria: "transmision", creado_en: "2026-12-01T00:00:00Z" }),
    guia({ id: "b", titulo: "Purga de frenos", categoria: "frenos", pasos: "Usar líquido DOT 4", creado_en: "2026-12-03T00:00:00Z" }),
    guia({ id: "c", titulo: "Correa de distribución", marca: "Kia", fijada: true, datos: [{ nombre: "Torque polea", valor: "160 Nm" }], creado_en: "2026-11-01T00:00:00Z" }),
  ];
  const sin = { texto: "", categoria: "" as const, marca: "" };

  it("las fijadas primero y después las más nuevas", () => {
    expect(buscarGuias(guias, sin).map((g) => g.id)).toEqual(["c", "b", "a"]);
  });

  it("busca en todo, sin tildes y con las palabras en cualquier orden", () => {
    expect(buscarGuias(guias, { ...sin, texto: "hilux embrague" }).map((g) => g.id)).toEqual(["a"]);
    expect(buscarGuias(guias, { ...sin, texto: "liquido dot" }).map((g) => g.id)).toEqual(["b"]);
    expect(buscarGuias(guias, { ...sin, texto: "160" }).map((g) => g.id)).toEqual(["c"]);
    expect(buscarGuias(guias, { ...sin, texto: "caja embrague" }).map((g) => g.id)).toEqual(["a"]);
  });

  it("filtra por categoría, marca o las generales", () => {
    expect(buscarGuias(guias, { ...sin, categoria: "frenos" }).map((g) => g.id)).toEqual(["b"]);
    expect(buscarGuias(guias, { ...sin, marca: "toyota" }).map((g) => g.id)).toEqual(["a"]);
    expect(buscarGuias(guias, { ...sin, marca: "general" }).map((g) => g.id)).toEqual(["b"]);
    expect(marcasDeGuias([...guias, guia({ marca: "KIA" })])).toEqual(["Kia", "Toyota"]);
  });
});

describe("guardar", () => {
  it("todo el vehículo es opcional", () => {
    const g = guiaDeBorrador({ ...BORRADOR_VACIO, titulo: "  Purga de frenos ", pasos: "Paso 1  \nPaso 2\n\n" });
    expect(g).toMatchObject({ titulo: "Purga de frenos", marca: null, modelo: null, tipo: null, anio_desde: null, pasos: "Paso 1\nPaso 2", datos: [] });
  });

  it("pide un título y revisa años y minutos", () => {
    expect(guiaDeBorrador(BORRADOR_VACIO)).toBe("Escribe un título para la guía.");
    expect(guiaDeBorrador({ ...BORRADOR_VACIO, titulo: "X", anio_desde: "15" })).toMatch(/años/);
    expect(guiaDeBorrador({ ...BORRADOR_VACIO, titulo: "X", tiempo: "0" })).toMatch(/minutos/);
  });

  it("ordena los años, quita el modelo sin marca y limpia los datos vacíos", () => {
    const g = guiaDeBorrador({
      ...BORRADOR_VACIO, titulo: "X", anio_desde: "2020", anio_hasta: "2011", modelo: "Morning", tiempo: "90 min",
      datos: [{ nombre: "", valor: "" }, { nombre: " Aceite ", valor: "4 L" }, { nombre: "", valor: "110 Nm" }],
    });
    expect(g).toMatchObject({ anio_desde: 2011, anio_hasta: 2020, modelo: null, tiempo_min: 90, datos: [{ nombre: "Aceite", valor: "4 L" }, { nombre: "Dato", valor: "110 Nm" }] });
  });
});

describe("textos", () => {
  const g = guia({ titulo: "Purga", pasos: "Abrir el purgador\nOjo: no vaciar el depósito\nCerrar", datos: [{ nombre: "Líquido", valor: "DOT 4" }], tiempo_min: 90 });

  it("para enviar por WhatsApp", () => {
    expect(textoDeGuia(g)).toBe("*Purga*\n\nTodos los vehículos\n\nLíquido: DOT 4\n\nTiempo aproximado: 1 h 30 min\n\n1. Abrir el purgador\n⚠️ Ojo: no vaciar el depósito\n2. Cerrar");
  });

  it("para leer en voz alta", () => {
    expect(lecturaDeGuia(g)).toBe("Purga. Líquido: DOT 4. Paso 1. Abrir el purgador Atención: no vaciar el depósito Paso 2. Cerrar");
  });

  it("tiempo y años", () => {
    expect(textoTiempo(45)).toBe("45 min");
    expect(textoTiempo(120)).toBe("2 h");
    expect(leerAnio("2015")).toBe(2015);
    expect(leerAnio("15")).toBeNull();
  });
});

describe("el asistente responde con las guías", () => {
  const guias = [
    guia({ id: "purga", titulo: "Purga de frenos", categoria: "frenos", pasos: "Llenar el depósito\nOjo: no dejar que se vacíe\nPurgar desde la rueda más lejana" }),
    guia({ id: "pastillas", titulo: "Cambio de pastillas delanteras", marca: "Toyota", modelo: "Hilux", datos: [{ nombre: "Torque pernos pinza", valor: "110 Nm" }], pasos: "Sacar la rueda\nSacar la pinza" }),
    guia({ id: "morning", titulo: "Cambio de aceite", marca: "Kia", modelo: "Morning", datos: [{ nombre: "Aceite", valor: "3,2 L 5W-30" }] }),
    guia({ id: "embrague", titulo: "Cambio de embrague", marca: "Toyota", modelo: "Hilux" }),
  ];
  const hilux = { marca: "Toyota", modelo: "Hilux", anio: 2021, tipo: "pickup" as const };
  const morning = { marca: "Kia", modelo: "Morning", anio: 2018, tipo: "hatchback" as const };

  it("lee los pasos cuando se pregunta cómo se hace", () => {
    const r = responderConGuias("¿Cómo purgo los frenos?", guias, null);
    expect(r?.ruta).toBe("/guias?id=purga");
    expect(r?.respuesta).toBe("Según tu guía «Purga de frenos»: Paso 1: Llenar el depósito. Ojo: no dejar que se vacíe. Paso 2: Purgar desde la rueda más lejana.");
  });

  it("responde un dato, como un torque", () => {
    expect(responderConGuias("¿Cuál es el torque de la pinza?", guias, hilux)).toEqual({
      respuesta: "Torque pernos pinza: 110 Nm. Según tu guía «Cambio de pastillas delanteras», para Toyota Hilux.",
      ruta: "/guias?id=pastillas",
    });
    expect(responderConGuias("qué aceite lleva el morning", guias, null)?.respuesta).toMatch(/^Aceite: 3,2 L 5W-30/);
  });

  it("abre la guía que se pide", () => {
    expect(responderConGuias("abre la guía de embrague", guias, null)?.ruta).toBe("/guias?id=embrague");
    expect(responderConGuias("busca la guía de la correa", guias, null)?.ruta).toBe("/guias");
    expect(responderConGuias("abre la guía", guias, null)?.respuesta).toMatch(/de qué trabajo/);
  });

  it("con un vehículo abierto no usa las guías de otro modelo", () => {
    expect(responderConGuias("¿Cómo cambio el embrague?", guias, morning)).toBeNull();
    expect(responderConGuias("¿Cómo cambio el embrague?", guias, hilux)?.ruta).toBe("/guias?id=embrague");
    expect(responderConGuias("¿Cómo cambio el embrague de la Hilux?", guias, morning)?.ruta).toBe("/guias?id=embrague");
  });

  it("si varias calzan igual, las muestra para elegir", () => {
    const dos = [...guias, guia({ id: "purga2", titulo: "Purga de frenos ABS" })];
    expect(responderConGuias("¿cómo se hace la purga de frenos?", dos, null)?.ruta).toBe("/guias?id=purga");
    const iguales = [guia({ id: "x", titulo: "Purga de frenos" }), guia({ id: "y", titulo: "Purga de frenos" })];
    expect(responderConGuias("¿cómo purgo los frenos?", iguales, null)?.respuesta).toBe("Encontré 2 guías que calzan. Elige una en pantalla.");
  });

  it("deja pasar lo demás al asistente de siempre", () => {
    for (const frase of ["¿Cómo va el embrague de la Hilux?", "¿Cuánto cobré por cambiar pastillas?", "cambiar pastillas delanteras", "¿Cómo está el Kia de Juan?", "¿Cómo cambio la correa de distribución?", "¿Cuál es el torque de la culata?"]) {
      expect(responderConGuias(frase, guias, null), frase).toBeNull();
    }
  });
});

describe("datos de internet guardados con su fuente", () => {
  const fuente = "https://www.ejemplo.cl/hilux-culata";
  const nuevo = { marca: "Toyota", modelo: "Hilux", anio: 2021, nombre: "Torque pernos de culata", valor: "85 Nm + 90°", fuente };

  it("crea la ficha del vehículo y después agrega o reemplaza", () => {
    const r = agregarDato([], nuevo)!;
    expect(r.id).toBeUndefined();
    expect(r.guia).toMatchObject({ titulo: "Datos técnicos: Toyota Hilux 2021", categoria: "datos", marca: "Toyota", modelo: "Hilux", anio_desde: 2021, anio_hasta: 2021, datos: [{ nombre: "Torque pernos de culata", valor: "85 Nm + 90°", fuente }] });

    const ficha = guia({ ...r.guia, id: "f1" });
    const otro = agregarDato([ficha], { ...nuevo, marca: "TOYOTA", nombre: "Aceite de motor", valor: "5,5 L 0W-20" })!;
    expect(otro.id).toBe("f1");
    expect(otro.guia.datos.map((d) => d.nombre)).toEqual(["Torque pernos de culata", "Aceite de motor"]);

    const corregido = agregarDato([ficha], { ...nuevo, nombre: "torque pernos de culata", valor: "88 Nm" })!;
    expect(corregido.guia.datos).toEqual([{ nombre: "torque pernos de culata", valor: "88 Nm", fuente }]);

    // Otro año es otra ficha.
    expect(agregarDato([ficha], { ...nuevo, anio: 2015 })!.id).toBeUndefined();
  });

  it("no pasa de 40 datos", () => {
    const llena = guia({ ...agregarDato([], nuevo)!.guia, id: "f1", datos: Array.from({ length: 40 }, (_, i) => ({ nombre: `Dato ${i}`, valor: "1 Nm" })) });
    expect(agregarDato([llena], nuevo)).toBeNull();
    expect(agregarDato([llena], { ...nuevo, nombre: "Dato 3" })?.id).toBe("f1");
  });

  it("propone el nombre y el valor desde la pregunta y la respuesta", () => {
    const hilux = { marca: "Toyota", modelo: "Hilux", anio: 2021 };
    expect(nombreDeDato("¿Cuál es el torque de la culata del Hilux 2021?", hilux)).toBe("Torque de la culata");
    expect(nombreDeDato("cuánto aceite lleva la caja de la toyota hilux", hilux)).toBe("Aceite de la caja");
    expect(nombreDeDato("¿a cuánto van los pernos de rueda?", null)).toBe("Pernos de rueda");
    expect(nombreDeDato("qué aceite usa el motor del hilux", hilux)).toBe("Aceite del motor");
    expect(valorDeRespuesta("Depende del motor. Los pernos de culata se aprietan a 85 Nm y luego 90°. Revisa el manual.")).toBe("85 Nm y luego 90°");
    expect(valorDeRespuesta("No encontré el dato.")).toBe("");
  });

  it("el asistente responde con la ficha solo para ese modelo y año, y dice de dónde salió", () => {
    const ficha = guia({ ...agregarDato([], nuevo)!.guia, id: "f1" });
    expect(responderConGuias("¿cuál es el torque de culata del hilux 2021?", [ficha], null)).toEqual({
      respuesta: "Torque pernos de culata: 85 Nm + 90°. Según tu ficha «Datos técnicos: Toyota Hilux 2021». Lo guardaste de ejemplo.cl.",
      ruta: "/guias?id=f1",
      fuente,
    });
    expect(responderConGuias("¿cuál es el torque de culata del corolla?", [ficha], null)).toBeNull();
    expect(responderConGuias("¿cuál es el torque de culata del hilux 2015?", [ficha], null)).toBeNull();
    expect(responderConGuias("¿cuál es el torque de culata?", [ficha], null)).toBeNull();
    expect(responderConGuias("¿cuál es el torque de culata?", [ficha], { marca: "Toyota", modelo: "Hilux", anio: 2021, tipo: "pickup" })?.ruta).toBe("/guias?id=f1");
  });

  it("al editar la guía se conserva la fuente de cada dato", () => {
    const b = { ...BORRADOR_VACIO, titulo: "Ficha", datos: [{ nombre: "Torque", valor: "85 Nm", fuente }, { nombre: "Aceite", valor: "5 L" }] };
    const r = guiaDeBorrador(b);
    expect(typeof r === "string" ? r : r.datos).toEqual([{ nombre: "Torque", valor: "85 Nm", fuente }, { nombre: "Aceite", valor: "5 L" }]);
  });
});

describe("vehículo nombrado en la pregunta", () => {
  it("marca, modelo más largo y año", async () => {
    const { nombradoEn, anioEn } = await import("../src/lib/guias");
    const q = "busca el torque de los pernos de rueda de la Toyota Hilux 2021";
    expect(nombradoEn(q, ["KIA", "TOYOTA", "TOYO"])).toBe("TOYOTA");
    expect(nombradoEn("aceite del grand vitara", ["VITARA", "GRAND VITARA"])).toBe("GRAND VITARA");
    expect(nombradoEn("aceite del corolla", ["COROLLA CROSS", "HILUX"])).toBeNull();
    expect(anioEn(q)).toBe(2021);
    expect(valorDeRespuesta("El torque recomendado para los pernos de rueda de la Toyota Hilux 2021 es 105 Nm. Esta cifra proviene del manual.")).toBe("105 Nm");
    expect(valorDeRespuesta("La capacidad es de 4,2 litros con filtro.")).toBe("4,2 litros con filtro");
  });
});
