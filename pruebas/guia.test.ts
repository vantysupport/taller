import { describe, expect, it } from "vitest";
import {
  afinarModelo, afirma, fichaIniciada, leerAnio, leerKm, leerPatente, leerRespuesta, patenteEnFrase, modeloEnTexto, niega, omitible, pregunta, siguientePaso, termina,
  type Entorno, type Hecho, type Paso, leerRespuestaConRuido,
} from "../src/lib/guia";
import { DATOS_VACIOS } from "../src/lib/lectura";
import type { ModeloSII } from "../src/lib/sii";
import { FICHA_VACIA, type Ficha } from "../src/lib/tipos";

const entorno: Entorno = { registrado: null, conocido: null, carrocerias: [], fotos: 0 };
const ficha = (f: Partial<Ficha> = {}): Ficha => ({ ...FICHA_VACIA, ...f });
const datos = (paso: Paso, texto: string, f = ficha(), e = entorno) => {
  const r = leerRespuesta(paso, texto, f, e);
  return r.tipo === "datos" ? Object.fromEntries(Object.entries(r.datos).filter(([, v]) => v !== null && v !== false)) : r.tipo;
};
const modelo = (nombre: string): ModeloSII => ({ nombre, versiones: [] });

describe("qué se pregunta", () => {
  it("pide solo lo que falta, en orden, y termina confirmando", () => {
    const hechos = new Set<Hecho>();
    const f = ficha();
    const pasos: Paso[] = [];
    const avanzar = (cambios: Partial<Ficha>, hecho?: Hecho) => {
      pasos.push(siguientePaso(f, hechos, entorno));
      Object.assign(f, cambios);
      if (hecho) hechos.add(hecho);
    };
    avanzar({ cliente_tipo: "nuevo" });
    avanzar({}, "placa");
    avanzar({ nombre: "Ana Soto" });
    avanzar({ telefono: "987654321" });
    avanzar({ marca: "Suzuki", modelo: "Swift" });
    avanzar({}, "anio");
    avanzar({ tipo: "hatchback" });
    avanzar({}, "km");
    avanzar({}, "trabajos");
    pasos.push(siguientePaso(f, hechos, entorno));
    expect(pasos).toEqual(["tipo", "placa", "cliente", "cliente", "vehiculo", "vehiculo", "carroceria", "km", "trabajos", "confirmar"]);
  });

  it("si la patente ya existe, pregunta antes de usar sus datos", () => {
    const e = { ...entorno, registrado: "Toyota Hilux de Ana" };
    expect(siguientePaso(ficha({ placa: "PBCL45" }), new Set(), e)).toBe("registrado");
    expect(pregunta("registrado", ficha({ placa: "PBCL45" }), new Set(), e)).toContain("Toyota Hilux de Ana");
  });

  it("la pregunta cambia según lo que falta", () => {
    expect(pregunta("cliente", ficha({ nombre: "Ana Soto" }), new Set(), entorno)).toBe("¿Cuál es el teléfono de Ana?");
    expect(pregunta("carroceria", ficha(), new Set(), { ...entorno, carrocerias: ["sedan", "hatchback"] })).toBe("¿Es sedán o hatchback?");
    expect(pregunta("trabajos", ficha({ motivo: "Vibra" }), new Set(), entorno)).toContain("¿Algo más?");
  });

  it("solo deja en blanco lo que no hace falta", () => {
    expect([omitible("placa", ficha()), omitible("km", ficha())]).toEqual(["placa", "km"]);
    expect(omitible("vehiculo", ficha({ marca: "Kia", modelo: "Rio" }))).toBe("anio");
    for (const p of ["cliente", "vehiculo", "carroceria", "confirmar"] as const) expect(omitible(p, ficha()), p).toBeNull();
  });

  it("reconoce un borrador sin guardar", () => {
    expect([fichaIniciada(ficha()), fichaIniciada(ficha({ placa: "BBCL45" }))]).toEqual([false, true]);
  });
});

describe("cliente nuevo o antiguo", () => {
  const tipo = (t: string) => {
    const r = leerRespuesta("tipo", t, ficha(), entorno);
    return r.tipo === "cliente" ? r.valor : r.tipo;
  };

  it("entiende la respuesta", () => {
    for (const t of ["Nuevo", "Es nuevo.", "Cliente nueva", "Es su primera vez", "No ha venido"]) expect(tipo(t), t).toBe("nuevo");
    for (const t of ["Antiguo", "Es cliente antigua", "Ya es cliente", "No es nuevo", "Ya vino antes"]) expect(tipo(t), t).toBe("antiguo");
    expect([tipo("Omitir"), tipo("Cancelar"), tipo("Repite"), tipo("eh")]).toEqual(["omitir", "terminar", "repetir", "nada"]);
  });

  it("aprovecha otros datos, sin tomar «nuevo» como nombre", () => {
    expect(leerRespuesta("tipo", "Es nuevo, se llama Juan Pérez, 9 8765 4321", ficha(), entorno)).toMatchObject({ tipo: "cliente", valor: "nuevo", datos: { nombre: "Juan Pérez", telefono: "987654321" } });
    for (const t of ["Cliente nuevo", "El cliente es antiguo"]) expect(leerRespuesta("tipo", t, ficha(), entorno), t).toMatchObject({ datos: null });
  });

  it("si encuentra un cliente con ese nombre, pregunta antes de usarlo", () => {
    const f = ficha({ cliente_tipo: "antiguo", nombre: "Ana Soto" });
    const e = { ...entorno, conocido: "Ana Soto, con su Suzuki Swift" };
    expect(siguientePaso(f, new Set(["placa"]), e)).toBe("conocido");
    expect(pregunta("conocido", f, new Set(), e)).toBe("Encontré a Ana Soto, con su Suzuki Swift. ¿Es el mismo cliente?");
    expect([leerRespuesta("conocido", "Sí", f, e).tipo, leerRespuesta("conocido", "No", f, e).tipo, leerRespuesta("conocido", "tal vez", f, e).tipo]).toEqual(["si", "no", "nada"]);
    // Al decir que no, sigue con las preguntas normales.
    expect(siguientePaso(f, new Set(["placa", "conocido"]), e)).toBe("cliente");
  });

  it("no lo pregunta si ya se eligió", () => {
    expect(siguientePaso(ficha({ cliente_id: "c" }), new Set(), entorno)).toBe("placa");
    expect(siguientePaso(ficha({ cliente_tipo: "nuevo" }), new Set(), entorno)).toBe("placa");
    expect(omitible("tipo", ficha())).toBe("tipo");
  });
});

describe("respuestas cortas", () => {
  it("entiende la patente dictada o deletreada", () => {
    for (const t of ["BBCL 45", "B-B-C-L-4-5.", "Es la BBCL45", "be be ce ele cuatro cinco", "B, B, C, L, 45", "La patente es BB CL 45, por favor"]) expect(leerPatente(t), t).toBe("BBCL45");
    expect(leerPatente("doble ve equis y griega zeta 12")).toBe("WXYZ12");
    expect(leerPatente("AB 12 34")).toBe("AB1234");
    for (const t of ["no sé", "BBC 4", "Toyota Hilux", ""]) expect(leerPatente(t), t).toBeNull();
    expect(leerPatente("be be ce ele cuarenta y cinco")).toBe("BBCL45");
    expect(leerPatente("a be doce treinta y cuatro")).toBe("AB1234");
  });

  it("encuentra la patente dicha de cualquier forma", () => {
    for (const t of ["la matrícula es BBCL45", "mi patente es bbcl 45", "tiene patente BBCL-45", "BBCL45 es la patente", "el auto es BBCL 45, creo", "dominio BBCL45", "el auto tiene la mátricula be be ce ele cuarenta y cinco"]) {
      expect(patenteEnFrase(t), t).toBe("BBCL45");
      expect(datos("placa", t), t).toEqual({ placa: "BBCL45" });
    }
    // Si hay dos, no se elige ninguna.
    expect(patenteEnFrase("BBCL45 o KKLL22")).toBeNull();
    expect(patenteEnFrase("no la tengo")).toBeNull();
  });

  it("entiende el nombre y el teléfono, juntos o por separado", () => {
    expect(datos("cliente", "Juan Pérez")).toEqual({ nombre: "Juan Pérez" });
    // Un comentario no es un nombre: queda para la IA.
    for (const t of ["uf estoy súper apurado hoy", "no sé cómo se llama", "ya po, qué más"]) expect(datos("cliente", t), t).toBe("nada");
    expect(datos("cliente", "María de los Ángeles Soto")).toEqual({ nombre: "María de los Ángeles Soto" });
    expect(datos("cliente", "Se llama Ana Soto")).toEqual({ nombre: "Ana Soto" });
    expect(datos("cliente", "Juan Pérez, 9 8765 4321")).toEqual({ nombre: "Juan Pérez", telefono: "987654321" });
    expect(datos("cliente", "Juan Pérez, teléfono 987654321.")).toEqual({ nombre: "Juan Pérez", telefono: "987654321" });
    const conNombre = ficha({ nombre: "Ana" });
    for (const t of ["9 8765 4321", "987654321.", "Es el 9-8765-4321", "9.8765.4321", "nueve ocho siete seis cinco cuatro tres dos uno"]) expect(datos("cliente", t, conNombre), t).toEqual({ telefono: "987654321" });
    expect(datos("cliente", "no me acuerdo bien", conNombre)).toBe("nada");
  });

  it("entiende el vehículo completo o la parte que falta", () => {
    expect(datos("vehiculo", "Toyota Hilux 2021")).toMatchObject({ marca: "Toyota", modelo: "Hilux", anio: "2021" });
    expect(datos("vehiculo", "Swift del 2018", ficha({ marca: "Suzuki" }))).toMatchObject({ marca: "Suzuki", modelo: "Swift", anio: "2018" });
    expect(datos("vehiculo", "Es del 18", ficha({ marca: "Suzuki", modelo: "Swift" }))).toMatchObject({ anio: "2018" });
    expect([leerAnio("2009"), leerAnio("98"), leerAnio("el 50"), leerAnio("tiene 18 mil")]).toEqual(["2009", "1998", null, null]);
  });

  it("solo acepta una carrocería que ese modelo tenga", () => {
    const e: Entorno = { ...entorno, carrocerias: ["sedan", "hatchback"] };
    expect(datos("carroceria", "Es sedán", ficha(), e)).toMatchObject({ tipo: "sedan", tipoDicho: true });
    expect(datos("carroceria", "Hatchback", ficha(), e)).toMatchObject({ tipo: "hatchback" });
    expect(datos("carroceria", "Un camión", ficha(), e)).toBe("nada");
    expect(datos("carroceria", "Camioneta pickup")).toMatchObject({ tipo: "pickup" });
  });

  it("entiende el kilometraje", () => {
    for (const [t, km] of [["45 mil", "45000"], ["como 120.500 kilómetros", "120500"], ["98 000", "98000"], ["tiene 7300", "7300"]]) expect(leerKm(t), t).toBe(km);
    expect(datos("km", "ochenta y algo")).toBe("nada");
  });

  it("si se dicen varios datos de una vez, los aprovecha todos", () => {
    const r = leerRespuesta("vehiculo", "Es un Toyota Hilux 2021 y hay que cambiar las pastillas delanteras", ficha(), entorno);
    expect(r).toMatchObject({ tipo: "datos", datos: { marca: "Toyota", modelo: "Hilux", anio: "2021" } });
    expect(r.tipo === "datos" && r.trabajos).toHaveLength(1);
  });

  it("encuentra en la nómina los modelos de varias palabras", () => {
    const modelos = ["SONG", "SONG PLUS", "YUAN", "CX-5"].map(modelo);
    expect(modeloEnTexto(modelos, "es un BYD Song Plus del 2023")).toBe("SONG PLUS");
    expect(modeloEnTexto(modelos, "la cx 5")).toBe("CX-5");
    expect(modeloEnTexto(modelos, "un canción")).toBeNull();
    expect(afinarModelo({ ...DATOS_VACIOS, marca: "BYD", modelo: "Song" }, modelos.slice(1), "Song Plus").modelo).toBe("SONG PLUS");
    expect(afinarModelo({ ...DATOS_VACIOS, marca: "Toyota", modelo: "Hilux" }, [modelo("HILUX REVO")], "hilux revo").modelo).toBe("Hilux");
  });
});

describe("confirmar, omitir y detener", () => {
  it("crear la orden exige un sí claro", () => {
    for (const t of ["Sí", "Sí, crear orden", "Dale, guárdala", "Sí, está bien.", "Correcto", "Crea la orden"]) expect(leerRespuesta("confirmar", t, ficha(), entorno).tipo, t).toBe("si");
    for (const t of ["Sí, pero el teléfono es otro", "No, es del 2019", "El teléfono es 987654321", "Sí, cambia el nombre", "No sé si está bien"]) expect(leerRespuesta("confirmar", t, ficha(), entorno).tipo, t).toBe("libre");
    for (const t of ["No", "Corregir", "No, todavía no"]) expect(leerRespuesta("confirmar", t, ficha(), entorno).tipo, t).not.toBe("si");
  });

  it("distingue sí, no y las frases con más información", () => {
    expect([afirma("Sí, usarlos"), afirma("Ya, agrégalos"), afirma("si vibra al frenar")]).toEqual([true, true, false]);
    expect([niega("No, gracias"), niega("Nada más."), niega("Eso es todo"), niega("no frena bien"), niega("No parte")]).toEqual([true, true, true, false, false]);
  });

  it("una falla que empieza con «no» no termina la lista de trabajos", () => {
    for (const t of ["No parte en frío", "No frena bien", "No tiene luces", "Para cambiar el aceite", "Pasa aceite"]) expect(leerRespuesta("trabajos", t, ficha(), entorno).tipo, t).toBe("libre");
    for (const t of ["No", "Nada más", "Eso es todo", "Listo"]) expect(leerRespuesta("trabajos", t, ficha(), entorno).tipo, t).toBe("no");
  });

  it("se puede omitir, repetir o detener en cualquier momento", () => {
    for (const t of ["Omitir", "No sé", "No la tengo", "Sin patente", "Después"]) expect(leerRespuesta("placa", t, ficha(), entorno).tipo, t).toBe("omitir");
    expect(leerRespuesta("cliente", "Repite, por favor", ficha(), entorno).tipo).toBe("repetir");
    for (const p of ["placa", "cliente", "trabajos", "confirmar"] as const) expect(leerRespuesta(p, "Cancelar", ficha(), entorno).tipo, p).toBe("terminar");
    expect([termina("Detén las preguntas"), termina("Para cambiar aceite"), termina("Cancela.")]).toEqual([true, false, true]);
  });
});

describe("respuesta con una frase agregada", () => {
  const entorno = { registrado: null, conocido: null, carrocerias: [], fotos: 0 };
  const leer = (paso: Parameters<typeof leerRespuestaConRuido>[0], texto: string) => leerRespuestaConRuido(paso, texto, FICHA_VACIA, entorno).tipo;

  it("entiende la orden del final, pero nunca confirma con un sí suelto", () => {
    expect(leer("placa", "Cuéntanos en los comentarios cómo te sentiste y qué preguntas te confío. Omitir.")).toBe("omitir");
    expect(leer("placa", "Hola a todos, bienvenidos. Cancelar.")).toBe("terminar");
    expect(leer("placa", "Omitir")).toBe("omitir");
    expect(leer("registrado", "Hola a todos, bienvenidos. Sí.")).toBe("nada");
  });
});
