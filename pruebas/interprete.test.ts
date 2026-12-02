import { describe, expect, it } from "vitest";
import type { Accion, Contexto } from "../src/lib/acciones";
import { interpretar } from "../src/lib/interprete";
import { piezasEnTexto, PIEZAS, resumenPiezas } from "../src/lib/piezas";

const base: Contexto = { pantalla: "otra", orden: null, faltantes: [], taller: [] };
const ficha: Contexto = { ...base, pantalla: "ficha" };
const orden: Contexto = {
  ...base,
  pantalla: "orden",
  orden: {
    numero: 12,
    vehiculo: "Toyota Hilux",
    estado: "recibido",
    trabajos: [
      { id: "t1", titulo: "Cambiar pastillas delanteras", estado: "pendiente", piezas: ["pastillas-di", "pastillas-dd"] },
      { id: "t2", titulo: "Revisar fuga de radiador", estado: "pendiente", piezas: ["radiador"] },
    ],
  },
};

function primera<T extends Accion["tipo"]>(texto: string, contexto: Contexto, tipo: T) {
  const r = interpretar(texto, contexto);
  const accion = r.acciones[0];
  expect(accion?.tipo, r.respuesta).toBe(tipo);
  return accion as Extract<Accion, { tipo: T }>;
}

describe("piezas", () => {
  it("no repite identificadores y arma bien los nombres", () => {
    expect(new Set(PIEZAS.map((p) => p.id)).size).toBe(PIEZAS.length);
    const nombre = (id: string) => PIEZAS.find((p) => p.id === id)?.nombre;
    expect(nombre("pastillas-di")).toBe("Pastillas de freno delanteras izquierdas");
    expect(nombre("faro-dd")).toBe("Foco delantero derecho");
    expect(nombre("luz-trasera-izq")).toBe("Foco trasero izquierdo");
    expect(resumenPiezas(["pastillas-di", "pastillas-dd"])).toBe("Pastillas de freno (adelante, ×2)");
  });

  it("distingue posición y no duplica piezas contenidas en otras", () => {
    expect(piezasEnTexto("pastillas de freno delanteras")).toEqual(["pastillas-di", "pastillas-dd"]);
    expect(piezasEnTexto("foco delantero izquierdo")).toEqual(["faro-di"]);
    expect(piezasEnTexto("amortiguador trasero derecho")).toEqual(["amortiguador-td"]);
    expect(piezasEnTexto("bomba de freno")).toEqual(["bomba-freno"]);
    expect(piezasEnTexto("motor de partida")).toEqual(["arranque"]);
    expect(piezasEnTexto("filtro de aceite")).toEqual(["filtro-aceite"]);
    expect(piezasEnTexto("puerta del copiloto adelante")).toEqual(["puerta-dd"]);
  });
});

describe("ingreso por voz", () => {
  it("llena una ficha completa en un solo dictado", () => {
    const a = primera(
      "Nueva orden, cliente Juan Pérez, teléfono 9 8765 4321, Toyota Hilux 2018 color blanco, patente BBCL-45, 85 mil kilómetros, diésel, cambiar pastillas de freno delanteras y revisar el alternador",
      base,
      "completar_ficha",
    );
    expect(a.datos).toMatchObject({
      nombre: "Juan Pérez", telefono: "987654321", marca: "Toyota", modelo: "Hilux", tipo: "pickup", anio: "2018",
      color: "Blanco", placa: "BBCL45", km: "85000", combustible: "Diésel",
    });
    expect(a.trabajos.map((t) => t.titulo)).toEqual(["Cambiar pastillas de freno delanteras", "Revisar el alternador"]);
    expect(a.trabajos[0].piezas).toEqual(["pastillas-di", "pastillas-dd"]);
    expect(a.trabajos[1].piezas).toEqual(["alternador"]);
  });

  it("entiende un dictado sin puntuación, como lo entrega el micrófono", () => {
    const a = primera(
      "nuevo cliente maría del carmen soto celular 999 888 777 trae un hyundai accent gris del 2015 patente g h j k 4 5 tiene una fuga de aceite",
      base,
      "completar_ficha",
    );
    expect(a.datos).toMatchObject({ nombre: "María del Carmen Soto", telefono: "999888777", marca: "Hyundai", modelo: "Accent", anio: "2015", color: "Gris", placa: "GHJK45" });
    expect(a.trabajos).toHaveLength(1);
    expect(a.trabajos[0]).toMatchObject({ titulo: "Fuga de aceite", piezas: [] });
  });

  it("separa patente y kilometraje seguidos y no pierde trabajos", () => {
    const a = primera(
      "nueva orden cliente Ana Soto teléfono 9 8765 4321 Suzuki Swift 2020 color rojo patente LGKT 52 45 mil kilómetros cambiar pastillas y discos delanteros y revisar la batería",
      base,
      "completar_ficha",
    );
    expect(a.datos).toMatchObject({ nombre: "Ana Soto", telefono: "987654321", placa: "LGKT52", km: "45000", modelo: "Swift", color: "Rojo" });
    expect(a.trabajos.map((t) => t.titulo)).toEqual(["Cambiar pastillas", "Cambiar discos delanteros", "Revisar la batería"]);
    expect(a.trabajos[0].piezas).toEqual(["pastillas-di", "pastillas-dd"]);
    const otro = primera("patente AB 12 34 el auto suena adelante", ficha, "completar_ficha");
    expect(otro.datos.placa).toBe("AB1234");
    const sinVerbo = primera("suena el amortiguador y la rótula", orden, "agregar_trabajos");
    expect(sinVerbo.trabajos.flatMap((t) => t.piezas)).toContain("brazo-di");
  });

  it("convierte números dictados como palabras", () => {
    expect(primera("el teléfono es nueve ocho siete seis cinco cuatro tres dos uno", ficha, "completar_ficha").datos.telefono).toBe("987654321");
  });

  it("no confunde síntomas con datos del vehículo", () => {
    const humo = primera("bota humo negro por el escape", ficha, "completar_ficha");
    expect(humo.datos.color).toBeNull();
    expect(humo.trabajos[0].piezas).toEqual(["silenciador"]);
    const bomba = primera("cambiar la bomba de bencina", ficha, "completar_ficha");
    expect(bomba.datos.combustible).toBeNull();
    expect(bomba.trabajos[0].piezas).toEqual(["bomba-combustible"]);
    const dice = primera("el cliente dice que no parte", ficha, "completar_ficha");
    expect(dice.datos.nombre).toBeNull();
    expect(dice.trabajos[0].titulo).toBe("No parte");
  });

  it("distingue Ford Escape del tubo de escape", () => {
    const a = primera("Ford Escape 2017 cambiar el tubo de escape", ficha, "completar_ficha");
    expect(a.datos).toMatchObject({ marca: "Ford", modelo: "Escape", tipo: "suv", anio: "2017" });
    expect(a.trabajos[0].piezas).toEqual(["silenciador"]);
  });

  it("acepta modelos fuera del catálogo y patentes antiguas", () => {
    expect(primera("Toyota Tercel 1998 patente AB 1234", ficha, "completar_ficha").datos).toMatchObject({ marca: "Toyota", modelo: "Tercel", anio: "1998", placa: "AB1234" });
    expect(primera("es un mazda 3 rojo", ficha, "completar_ficha").datos).toMatchObject({ marca: "Mazda", modelo: "Mazda3", color: "Rojo" });
    expect(primera("camión volvo fh motor 12.8 caja manual", ficha, "completar_ficha").datos).toMatchObject({ marca: "Volvo", modelo: "FH", tipo: "camion", transmision: "Manual", motor: "12.8 L" });
  });

  it("reconoce el VIN y guarda cuando se pide", () => {
    expect(primera("el VIN es 1HGCM82633A004352", ficha, "completar_ficha").datos).toMatchObject({ vin: "1HGCM82633A004352", telefono: null });
    primera("guardar", ficha, "guardar_ficha");
    primera("listo, guardar la orden", ficha, "guardar_ficha");
  });
});

describe("dentro de una orden", () => {
  it("agrega trabajos y hereda verbo y posición", () => {
    const a = primera("cambiar pastillas y discos delanteros", orden, "agregar_trabajos");
    expect(a.trabajos.map((t) => t.titulo)).toEqual(["Cambiar pastillas", "Cambiar discos delanteros"]);
    expect(a.trabajos[0].piezas).toEqual(["pastillas-di", "pastillas-dd"]);
    expect(a.trabajos[1].piezas).toEqual(["disco-di", "disco-dd"]);
  });

  it("marca trabajos como hechos", () => {
    expect(primera("ya cambié las pastillas", orden, "estado_trabajos")).toMatchObject({ ids: ["t1"], estado: "hecho" });
    expect(primera("radiador listo", orden, "estado_trabajos")).toMatchObject({ ids: ["t2"], estado: "hecho" });
    expect(primera("empiezo con el radiador", orden, "estado_trabajos")).toMatchObject({ ids: ["t2"], estado: "en_proceso" });
  });

  it("cambia el estado de la orden sin confundirse con negaciones", () => {
    expect(primera("marca el auto como listo", orden, "cambiar_estado").estado).toBe("terminado");
    expect(primera("vehículo entregado", orden, "cambiar_estado").estado).toBe("terminado");
    expect(primera("el auto está terminado", orden, "cambiar_estado").estado).toBe("terminado");
    expect(primera("deja la orden como recibida", orden, "cambiar_estado").estado).toBe("recibido");
    expect(interpretar("el auto todavía no está listo", orden).acciones).toEqual([]);
    expect(interpretar("las pastillas no están listas", orden).acciones).toEqual([]);
  });

  it("la espera queda como nota y no cambia la etapa", () => {
    for (const t of ["Esperando repuestos", "El auto no está listo, faltan repuestos", "Está por aprobar", "El auto está esperando aprobación"]) {
      expect(interpretar(t, orden).acciones, t).toEqual([{ tipo: "nota", texto: t }]);
    }
    for (const t of ["Pago recibido", "El auto está en reparación", "Está en diagnóstico", "El auto no quedó listo"]) {
      expect(interpretar(t, orden).acciones.some((a) => a.tipo === "cambiar_estado"), t).toBe(false);
    }
  });

  it("guarda notas y resume", () => {
    expect(primera("nota: el cliente deja la llave", orden, "nota").texto).toBe("El cliente deja la llave");
    expect(primera("diagnóstico: empaquetadura de culata soplada", orden, "diagnostico").texto).toBe("Empaquetadura de culata soplada");
    expect(interpretar("qué falta", orden).respuesta).toContain("Faltan 2 trabajos");
  });

  it("busca desde cualquier pantalla", () => {
    expect(primera("buscar la patente BBCL 45", orden, "buscar").consulta).toBe("BBCL 45");
    expect(primera("abre la orden de Juan Pérez", base, "buscar").consulta).toBe("Juan Pérez");
  });

  it("no inventa acciones con ruido de fondo", () => {
    expect(interpretar("oye pásame la llave más tarde jaja", base).acciones).toEqual([]);
    expect(interpretar("buenos días cómo estás", orden).acciones).toEqual([]);
  });
});

describe("conversación sin la IA", () => {
  it("responde saludos y agradecimientos al instante", () => {
    for (const t of ["Hola", "Hola, ¿cómo estás?", "buenas tardes", "Muchas gracias", "gracias por la ayuda", "chao"]) {
      const r = interpretar(t, base);
      expect(r.directa, t).toBe(true);
      expect(r.acciones, t).toEqual([]);
      expect(r.respuesta, t).not.toMatch(/no (?:te )?entend/i);
    }
  });

  it("con una patente suelta busca ese vehículo", () => {
    expect(interpretar("La matrícula es BBCL 45", base).acciones).toEqual([{ tipo: "buscar", consulta: "BBCL45" }]);
  });

  it("lo que no entiende queda para la IA", () => {
    expect(interpretar("estoy cansado hoy", base).dudoso).toBe(true);
  });
});

describe("la hora y el día", () => {
  it("se responden con el reloj del equipo", () => {
    expect(interpretar("¿Qué hora es?", base).respuesta).toMatch(/^Son las \d\d:\d\d\.$/);
    expect(interpretar("que dia es hoy", base).respuesta).toMatch(/^Hoy es \S+ \d+ de \S+\.$/);
    expect(interpretar("¿Cuánto lleva el Swift en el taller?", base).respuesta).not.toMatch(/^Son las/);
  });
});
