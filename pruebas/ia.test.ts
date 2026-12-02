import { describe, expect, it } from "vitest";
import type { Accion, Contexto } from "../src/lib/acciones";
import { convertir, convieneIA, seDijo, vieneDelDictado } from "../src/lib/ia";
import { esPregunta, interpretar } from "../src/lib/interprete";
import { contextoParaIA, type SalidaIA } from "../src/lib/protocolo";

const otra: Contexto = { pantalla: "otra", orden: null, faltantes: [], taller: [{ numero: 9, vehiculo: "Kia Morning", estado: "recibido" }] };
const ficha: Contexto = { ...otra, pantalla: "ficha" };
const orden: Contexto = {
  ...otra,
  pantalla: "orden",
  orden: {
    numero: 12, vehiculo: "Suzuki Swift", estado: "recibido", motivo: "Ruido",
    trabajos: [
      { id: "uuid-a", titulo: "Cambiar pastillas delanteras", estado: "pendiente", piezas: [] },
      { id: "uuid-b", titulo: "Revisar batería", estado: "pendiente", piezas: [] },
    ],
  },
};

type Cambios = Partial<Omit<SalidaIA, "ficha">> & { ficha?: Partial<SalidaIA["ficha"]> };
const salida = ({ ficha: f, ...c }: Cambios = {}): SalidaIA => ({
  respuesta: "", trabajos: [], hechos: [], en_proceso: [], estado_orden: "", diagnostico: "", nota: "", internet: "", buscar: "", consulta: { tema: "", sobre: "" }, ...c,
  ficha: { nombre: "", telefono: "", tipo: "", marca: "", modelo: "", anio: "", placa: "", vin: "", color: "", km: "", combustible: "", transmision: "", motor: "", motivo: "", ...f },
});
const trabajo = (titulo: string, detalle = "", urgente = false) => ({ titulo, detalle, urgente });
const de = <T extends Accion["tipo"]>(acciones: Accion[] | undefined, tipo: T) => acciones?.find((a) => a.tipo === tipo) as Extract<Accion, { tipo: T }> | undefined;

describe("cuándo se usa la IA", () => {
  const conviene = (texto: string, c: Contexto) => convieneIA(texto, interpretar(texto, c));

  it("las órdenes claras se resuelven en el equipo", () => {
    expect(conviene("Cambiar pastillas delanteras", orden)).toBe(false);
    expect(conviene("Guardar", ficha)).toBe(false);
    expect(conviene("¿Qué autos tengo?", otra)).toBe(false);
    expect(conviene("Muéstrame dónde está la falla que tiene este auto en la parte de adelante por favor", orden)).toBe(false);
  });

  it("la IA ayuda si no se entiende, la frase es larga o es una pregunta", () => {
    expect(conviene("Ponle eso que te dije", orden)).toBe(true);
    expect(conviene("¿Por qué vibra al frenar?", orden)).toBe(true);
    expect(conviene("Mira llegó la señora Ana con su auto y dice que le vibra cuando frena fuerte en bajada", otra)).toBe(true);
  });

  it("no se envían otras órdenes ni los identificadores internos", () => {
    const enviado = JSON.stringify(contextoParaIA(orden));
    expect(enviado).not.toContain("uuid");
    expect(enviado).not.toContain("Kia");
  });
});

describe("preguntas", () => {
  it("distingue preguntas de pedidos y síntomas", () => {
    for (const t of ["¿Por qué vibra al frenar?", "por qué vibra al frenar", "qué puede ser si se calienta", "¿Puede ser la culata?", "cómo reviso el alternador"]) expect(esPregunta(t), t).toBe(true);
    for (const t of ["Vibra al frenar", "Cuando frena vibra", "¿Puedes cambiar las pastillas?", "¿Me puedes agregar un trabajo?", "porque vibra al frenar", "como que suena atrás"]) expect(esPregunta(t), t).toBe(false);
  });

  it("sin IA muestra zonas posibles y no crea trabajos", () => {
    for (const c of [orden, ficha, otra]) {
      const r = interpretar("¿Por qué vibra al frenar?", c);
      expect(r.acciones).toEqual([]);
      expect(r.respuesta).toContain("No es un diagnóstico");
    }
  });

  it("una pregunta nunca cambia la orden, aunque la IA lo proponga", () => {
    const r = convertir(salida({ respuesta: "Puede ser por varias causas.", trabajos: [trabajo("Vibra al frenar")], hechos: [1], estado_orden: "terminado" }), "¿Por qué vibra al frenar?", orden);
    expect(r).toMatchObject({ acciones: [], ia: true });
    expect(r?.respuesta).toContain("no muevas el vehículo");
    expect(r?.respuesta).not.toMatch(/orientación|confírmala/);
  });

  it("quita torques, presiones, capacidades e intervalos", () => {
    for (const dato of ["Aprieta a 110 Nm.", "Usa 32 psi.", "Lleva 4,5 litros.", "Usa aceite 5W-30.", "Cámbialo cada 10.000 km.", "Debe dar 12,6 V.", "Entre 100 y 120 N·m."]) {
      const r = convertir(salida({ respuesta: `Revisa el manual. ${dato}` }), "¿Cuánto torque lleva?", orden);
      expect(r?.respuesta, dato).not.toMatch(/\d/);
      expect(r?.respuesta).toContain("manual del fabricante");
    }
    expect(convertir(salida({ respuesta: "Hay 2 causas posibles." }), "¿Qué puede ser?", orden)?.respuesta).toContain("2 causas");
  });
});

describe("datos del cliente y del vehículo", () => {
  const dictado = "Mira, llegó la señora Ana Prueba, su número es 9 1234 5678, anda en un Susuki Suift del 2018, patente ABCD12, dice que le vibra cuando frena";

  it("completa lo dictado y pide revisar la marca y el modelo que corrigió", () => {
    const r = convertir(salida({
      ficha: { nombre: "Ana Prueba", telefono: "+56912345678", marca: "Suzuki", modelo: "Swift", anio: "2018", placa: "ABCD12" },
      trabajos: [trabajo("Vibra al frenar", "Cliente indica vibración al frenar")],
    }), dictado, ficha);
    const a = de(r?.acciones, "completar_ficha");
    expect(a?.datos).toMatchObject({ nombre: "Ana Prueba", telefono: "912345678", marca: "Suzuki", modelo: "Swift", anio: "2018", placa: "ABCD12" });
    // Es un síntoma: no se marca ninguna pieza como mala.
    expect(a?.trabajos).toMatchObject([{ titulo: "Vibra al frenar", piezas: [] }]);
    expect(r?.respuesta).toContain("Revisa la marca y el modelo: entendí Suzuki Swift");
  });

  it("descarta los datos que no se dijeron y lo avisa", () => {
    const r = convertir(salida({
      ficha: { nombre: "Pedro Inventado", telefono: "999999999", placa: "ZZZZ99", vin: "JSAZC72S001234567", anio: "2020", km: "45000", color: "Rojo", combustible: "Diésel", motor: "1.4 L", marca: "Suzuki", modelo: "Swift" },
    }), "El cliente trae un Suzuki Swift", ficha);
    expect(de(r?.acciones, "completar_ficha")?.datos).toMatchObject({
      nombre: null, telefono: null, placa: null, vin: null, anio: null, km: null, color: null, combustible: null, motor: null, marca: "Suzuki", modelo: "Swift",
    });
    expect(r?.respuesta).toContain("el teléfono");
    expect(r?.respuesta).toContain("la patente");
    expect(r?.respuesta).toContain("el VIN");
  });

  it("la IA no abre un ingreso desde una orden si no se pidió", () => {
    const datos = salida({ ficha: { nombre: "Ana Soto", marca: "Kia", modelo: "Morning" } });
    expect(convertir(datos, "Ana Soto tiene un Kia Morning", orden)).toBeNull();
    expect(de(convertir(datos, "Nueva orden para Ana Soto con un Kia Morning", orden)?.acciones, "completar_ficha")).toBeDefined();
  });

  it("reconoce los datos con espacios y signos, pero no dentro de otros", () => {
    expect(seDijo("patente AB-CD 12", "ABCD12")).toBe(true);
    expect(seDijo("teléfono 9 8765-4321", "987654321")).toBe(true);
    expect(seDijo("teléfono 9987654321", "987654321")).toBe(false);
    expect(seDijo("cualquier cosa", "")).toBe(false);
  });
});

describe("cambios en una orden", () => {
  it("marca trabajos, agrega los nuevos y omite los repetidos", () => {
    const r = convertir(
      salida({ hechos: [1, 8], en_proceso: [1, 2], trabajos: [trabajo("Revisar batería"), trabajo("Cambiar filtro de aire", "", true)] }),
      "Las pastillas ya quedaron puestas y ahora estoy viendo lo de la batería, aparte hay que cambiarle el filtro de aire", orden,
    );
    expect(r?.acciones).toMatchObject([
      { tipo: "estado_trabajos", ids: ["uuid-a"], estado: "hecho" },
      { tipo: "estado_trabajos", ids: ["uuid-b"], estado: "en_proceso" },
      { tipo: "agregar_trabajos", trabajos: [{ titulo: "Cambiar filtro de aire", piezas: ["filtro-aire"], urgente: false }] },
    ]);
  });

  it("no agrega piezas ni causas que no se nombraron", () => {
    expect(convertir(salida({ trabajos: [trabajo("Cambiar radiador"), trabajo("Cambiar empaquetadura de culata")] }), "El auto se calienta en subida", orden)).toBeNull();
    expect(vieneDelDictado("cambia los frenos", "Cambiar pastillas de freno")).toBe(false);
    expect(vieneDelDictado("le vibra cuando frena", "Vibra al frenar")).toBe(true);
  });

  it("no marca como listo algo que se negó", () => {
    expect(convertir(salida({ hechos: [1], estado_orden: "terminado" }), "El auto todavía no está listo porque no han llegado las pastillas", orden)).toBeNull();
    expect(convertir(salida({ estado_orden: "terminado" }), "Falta revisar la batería para que esté listo", orden)).toBeNull();
    expect(convertir(salida({ estado_orden: "terminado" }), "El auto quedó listo para que lo retiren", orden)?.acciones).toEqual([{ tipo: "cambiar_estado", estado: "terminado" }]);
  });

  it("la nota conserva las palabras exactas", () => {
    const dicho = "La dueña pidió que la llamemos en la tarde.";
    expect(convertir(salida({ nota: "Llamar a la dueña en la tarde" }), dicho, orden)?.acciones).toEqual([{ tipo: "nota", texto: dicho }]);
  });

  it("solo vuelve a Recibido si se pide", () => {
    const terminada = { ...orden, orden: { ...orden.orden!, estado: "terminado" } };
    expect(convertir(salida({ estado_orden: "recibido" }), "El auto está en reparación", terminada)).toBeNull();
    expect(convertir(salida({ estado_orden: "recibido" }), "Vuelve a dejar la orden como recibida", terminada)?.acciones).toEqual([{ tipo: "cambiar_estado", estado: "recibido" }]);
  });

  it("un diagnóstico sin confirmar queda como nota", () => {
    const texto = "El disco delantero está deformado";
    expect(convertir(salida({ diagnostico: texto }), "Parece que el disco delantero está deformado", orden)?.acciones).toEqual([{ tipo: "nota", texto: "Parece que el disco delantero está deformado" }]);
    expect(convertir(salida({ diagnostico: texto }), "Comprobé que el disco delantero está deformado", orden)?.acciones).toEqual([{ tipo: "diagnostico", texto }]);
  });

  it("busca solo lo que se dijo y sin mezclarlo con otros cambios", () => {
    expect(convertir(salida({ buscar: "Ana Soto" }), "Necesito ver lo de Ana Soto", otra)?.acciones).toEqual([{ tipo: "buscar", consulta: "Ana Soto" }]);
    expect(convertir(salida({ buscar: "Pedro Rojas" }), "Necesito ver lo de Ana Soto", otra)).toBeNull();
  });

  it("si la IA no entiende nada, se usa el modo básico", () => {
    expect(convertir(salida(), "bla bla", orden)).toBeNull();
  });
});

describe("conversación", () => {
  it("si la IA solo conversa, se usa su respuesta", () => {
    expect(convertir(salida({ respuesta: "¡Ánimo! ¿En qué te ayudo?" }), "estoy cansado hoy", otra)).toEqual({ respuesta: "¡Ánimo! ¿En qué te ayudo?", acciones: [], ia: true });
  });

  it("una pregunta dicha sin signos se responde igual", () => {
    expect(convertir(salida({ internet: "¿Qué hora es en Chile?" }), "que hora es", otra)?.afuera).toBe("¿Qué hora es en Chile?");
  });

  it("si hay un cambio, no se reemplaza por la conversación", () => {
    const r = convertir(salida({ respuesta: "¡Listo!", trabajos: [trabajo("Cambiar amortiguadores")] }), "Agrega cambiar amortiguadores", orden);
    expect(r?.acciones.length).toBeGreaterThan(0);
    expect(r?.respuesta).not.toContain("¡Listo!");
  });
});
