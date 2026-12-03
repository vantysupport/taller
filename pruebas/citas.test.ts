import { describe, expect, it } from "vitest";
import {
  archivoCalendario, claveAviso, clienteLlamado, leerCita, leerNombre, mismaHora, momentoAviso, numeroWhatsApp, personaDe, pideCambiarCita, pideCita, porAvisar,
  respondeCitas, resumenCita, claveRecordatorio, enlaceCalendario, enlaceWhatsApp, mensajeRecordatorio, momentoRecordatorio, porRecordar, recordatorioPendiente, textoRespuesta,
} from "../src/lib/citas";
import { aFecha, leerCuando, textoCuando, textoFalta } from "../src/lib/cuando";
import { calendarioCliente, enlaceGoogle, esEnlace, fechaChile, type CitaPublica } from "../src/lib/citaCliente";
import { completarDatos, quitarEnCascada } from "../src/lib/repo";
import { PERFIL_INICIAL, type Cita, type Cliente, type Datos, type Vehiculo } from "../src/lib/tipos";

// Martes 1 de diciembre de 2026, a las 16:00.
const AHORA = new Date(2026, 11, 1, 16).getTime();
const en = (dia: number, hora: number, min = 0) => new Date(2026, 11, dia, hora, min).toISOString();
const clientes = [["ana", "Ana Soto", "912345678"], ["ana2", "Ana Rojas", "923456789"], ["julio", "Julio Pérez", "+56 9 3333 4444"]].map(([id, nombre, telefono]) => ({ id, nombre, telefono })) as Cliente[];
const vehiculos = [["swift", "ana", "BBCL45", "Suzuki", "Swift"], ["hilux", "julio", "KKLL22", "Toyota", "Hilux"]].map(([id, cliente_id, placa, marca, modelo]) => ({ id, cliente_id, placa, marca, modelo })) as Vehiculo[];
const base: Cita = {
  id: "c", fecha: en(2, 10), cliente_id: null, vehiculo_id: null, nombre: "Pedro Díaz", telefono: "", vehiculo: "", motivo: "", aviso_min: 60, estado: "pendiente",
  creado_en: en(1, 9), editado_en: null,
};
const d = (citas: Cita[] = []) => ({ clientes, vehiculos, citas });

describe("fecha y hora de una cita", () => {
  const leer = (t: string) => {
    const r = leerCuando(t, AHORA);
    return `${r.dia?.slice(5) ?? "-"} ${r.hora ?? "-"}${r.rara ? " rara" : ""}`;
  };

  it.each([
    ["mañana a las 10", "12-02 10:00"],
    ["mañana a las 10 de la mañana", "12-02 10:00"],
    ["mañana en la mañana a las 9:30", "12-02 09:30"],
    ["Mañana a las diez y media.", "12-02 10:30"],
    ["pasado mañana a las 4", "12-03 16:00"],
    ["hoy a las 6 de la tarde", "12-01 18:00"],
    ["hoy a las 18:30", "12-01 18:30"],
    ["esta tarde a las 5 y cuarto", "12-01 17:15"],
    ["el viernes a las 3 de la tarde", "12-04 15:00"],
    ["para el viernes a las 11", "12-04 11:00"],
    ["el martes a las 9", "12-08 09:00"],
    ["el próximo lunes a las 8:30 a.m.", "12-07 08:30"],
    ["el lunes de la próxima semana a las 9", "12-07 09:00"],
    ["el jueves de la próxima semana a las 9", "12-10 09:00"],
    ["el 15 de diciembre a las 10:30", "12-15 10:30"],
    ["el viernes 4 de diciembre a las 10", "12-04 10:00"],
    ["el viernes 4 a las 10", "12-04 10:00"],
    ["el día 20 a las 12", "12-20 12:00"],
    ["el 5/12 a las 15:00", "12-05 15:00"],
    ["en 3 días a las 10", "12-04 10:00"],
    ["en una semana a las 10", "12-08 10:00"],
    ["en 20 minutos", "12-01 16:20"],
    ["en una hora y media", "12-01 17:30"],
    ["dentro de media hora", "12-01 16:30"],
    ["el sábado al mediodía", "12-05 12:00"],
    ["mañana a las 3 pm", "12-02 15:00"],
    ["mañana 10 am", "12-02 10:00"],
    ["mañana a las 15 horas", "12-02 15:00"],
    ["lunes", "12-07 -"],
    ["mañana en la tarde", "12-02 -"],
    ["a las 10", "- 10:00"],
    ["a la 1", "- 13:00"],
    ["mañana a las 7 de la mañana", "12-02 07:00"],
    ["nada de fechas", "- -"],
  ])("«%s»", (dicho, esperado) => expect(leer(dicho)).toBe(esperado));

  it("el año siguiente, si ese día ya pasó", () => {
    expect(leerCuando("el 10 de enero a las 9", AHORA).dia).toBe("2027-01-10");
    expect(leerCuando("el 3 de noviembre", AHORA).dia).toBe("2027-11-03");
  });

  it.each([
    "el 31 de febrero a las 10", "el viernes 5 de diciembre a las 10", "mañana a las 25", "la próxima semana a las 10", "mañana a las 10 o a las 11", "mañana a las 10 o 11",
    "mañana después de las 10", "mañana entre las 10 y las 12", "el lunes o el martes a las 10", "un cuarto para las 10 mañana", "mañana a las 10 menos cuarto", "ayer a las 10",
    "mañana a las 12 de la noche",
  ])("no adivina «%s»", (t) => expect(leerCuando(t, AHORA).rara).toBe(true));

  it("un nombre no es una fecha", () => {
    expect(leer("con Domingo Pérez mañana a las 10")).toBe("12-02 10:00");
    expect(leer("Julio Pérez trae una Hilux 2018")).toBe("- -");
    expect(leer("Mazda 3 con 2 ruedas malas")).toBe("- -");
  });

  it("muestra la fecha de forma clara", () => {
    expect(textoCuando(en(1, 18), AHORA)).toBe("hoy a las 18:00");
    expect(textoCuando(en(2, 9, 5), AHORA)).toBe("mañana a las 09:05");
    expect(textoCuando(en(4, 10), AHORA)).toBe("el viernes 4 de diciembre a las 10:00");
    expect(textoCuando(en(2, 10), AHORA, false)).toBe("el miércoles 2 de diciembre a las 10:00");
    expect([textoFalta(AHORA + 3_600_000, AHORA), textoFalta(AHORA, AHORA), textoFalta(AHORA - 300_000, AHORA), textoFalta(AHORA + 86_400_000, AHORA)]).toEqual(["en 1 hora", "ahora", "hace 5 minutos", "en 1 día"]);
    expect([aFecha("2026-12-02", "10:00"), aFecha("2026-12-02", null), aFecha("", "10:00")]).toEqual([Date.parse(en(2, 10)), null, null]);
  });
});

describe("cita dicha por voz", () => {
  const leer = (t: string) => leerCita(t, d(), AHORA);
  const corta = (t: string) => {
    const c = leer(t);
    return [c.nombre, c.cliente_id, `${c.dia?.slice(5)} ${c.hora}`, c.motivo];
  };

  it("reconoce cuándo se pide", () => {
    for (const t of [
      "Agenda una cita para mañana a las 10 con Ana Soto", "Nueva cita", "Agenda a Juan Pérez para el viernes", "Anota una cita de Ana", "Quiero agendar una cita", "Cita con Pedro mañana a las 10",
      "Tengo una cita con Pedro mañana a las 10", "Reserva una hora para Ana Soto", "Por favor, crea una cita", "Agéndame una revisión para mañana", "Programar cita para el lunes a las 9",
    ]) expect([t, pideCita(t)]).toEqual([t, true]);
    for (const t of [
      "¿Qué citas tengo hoy?", "Citas de hoy", "Agenda de mañana", "Cambié el aceite", "Cancela la cita de Ana", "¿Puedo agendar una cita?", "Muéstrame las citas", "Próxima cita", "Anota que falta una hora de trabajo", "Da una hora de trabajo",
      "El cliente pidió una cita para la otra semana",
    ]) expect([t, pideCita(t)]).toEqual([t, false]);
    for (const t of ["Cancela la cita de Ana", "Cambia la cita de mañana", "Mueve la cita a las 11"]) expect([t, pideCambiarCita(t)]).toEqual([t, true]);
    for (const t of ["Agenda una cita para cambio de aceite", "Cambié el aceite", "Cita para cambiar el aceite", "Agenda una cita por cambio de frenos"]) expect([t, pideCambiarCita(t)]).toEqual([t, false]);
  });

  it("saca el cliente, la fecha y el motivo", () => {
    expect(corta("Agenda una cita para mañana a las 10 con Ana Soto por cambio de aceite")).toEqual(["Ana Soto", "ana", "12-02 10:00", "Cambio de aceite"]);
    expect(corta("Agenda a Juan Muñoz para el viernes a las 3 de la tarde para revisar los frenos.")).toEqual(["Juan Muñoz", null, "12-04 15:00", "Revisar los frenos"]);
    expect(corta("Nueva cita de Pedro Díaz, mañana a las 9:30, por ruido en el motor")).toEqual(["Pedro Díaz", null, "12-02 09:30", "Ruido en el motor"]);
    expect(corta("Agenda una cita por frenos con Julio Pérez el lunes a las 11")).toEqual(["Julio Pérez", "julio", "12-07 11:00", "Frenos"]);
    expect(corta("Agenda una cita para Domingo Vera mañana a las 10")).toEqual(["Domingo Vera", null, "12-02 10:00", ""]);
    expect(corta("Agenda una revisión de frenos para Pedro Díaz mañana a las 10")).toEqual(["Pedro Díaz", null, "12-02 10:00", "Revisión de frenos"]);
    expect(corta("Agenda una cita")).toEqual(["", null, "undefined null", ""]);
    expect(corta("Agenda una cita para cambio de aceite mañana a las 10")).toEqual(["", null, "12-02 10:00", "Cambio de aceite"]);
  });

  it("si el nombre puede ser de dos clientes, no elige", () => {
    expect([clienteLlamado("Ana", clientes), clienteLlamado("Julio", clientes)?.id, clienteLlamado("ana soto", clientes)?.id]).toEqual([null, "julio", "ana"]);
    expect([leer("Cita con Ana mañana a las 10").nombre, leer("Cita con Ana mañana a las 10").cliente_id]).toEqual(["Ana", null]);
  });

  it("reconoce el teléfono, el vehículo y la patente registrada", () => {
    const c = leer("Cita con Pedro Díaz, teléfono 9 8765 4321, trae un Toyota Yaris, mañana a las 10");
    expect([c.nombre, c.telefono, c.vehiculo, c.hora]).toEqual(["Pedro Díaz", "987654321", "Toyota Yaris", "10:00"]);
    const p = leer("Agenda una cita para la patente KKLL 22 mañana a las 10");
    expect([p.nombre, p.vehiculo_id, p.hora, p.telefono]).toEqual(["Julio Pérez", "hilux", "10:00", "+56 9 3333 4444"]);
    expect(leer("Cita con Ana Soto por su Suzuki mañana a las 10").vehiculo_id).toBe("swift");
    const otro = leer("Cita con Ana Soto, patente KKLL22, mañana a las 10");
    expect([otro.cliente_id, otro.vehiculo_id, otro.vehiculo]).toEqual(["ana", null, "KKLL·22"]);
  });

  it("lee el nombre cuando se pregunta", () => {
    expect(["Es Ana Soto", "a nombre de Pedro Díaz.", "para don Luis", "María José Vera", "No", "Mañana a las 10"].map(leerNombre)).toEqual(["Ana Soto", "Pedro Díaz", "Luis", "María José Vera", "", ""]);
  });

  it("resume todo antes de guardar, con el día exacto", () => {
    expect(resumenCita(leer("Agenda una cita para mañana a las 10 con Ana Soto por cambio de aceite"), AHORA)).toBe("Cita de Ana Soto, el miércoles 2 de diciembre a las 10:00. Motivo: Cambio de aceite");
  });
});

describe("avisos de las citas", () => {
  it("avisa en el momento elegido, una sola vez, hasta una hora después", () => {
    const nada = new Set<string>();
    const hay = (hora: number, min: number, avisadas = nada) => porAvisar([base], new Date(2026, 11, 2, hora, min).getTime(), avisadas).length;
    expect([hay(8, 59), hay(9, 0), hay(10, 30), hay(11, 0)]).toEqual([0, 1, 1, 0]);
    expect(hay(9, 30, new Set([claveAviso(base)]))).toBe(0);
  });

  it("si cambia la fecha o el aviso, vuelve a avisar", () => {
    expect(claveAviso({ ...base, fecha: en(2, 11) })).not.toBe(claveAviso(base));
    expect(claveAviso({ ...base, aviso_min: 30 })).not.toBe(claveAviso(base));
    // La base de datos escribe la misma fecha de otra forma.
    expect(claveAviso({ ...base, fecha: base.fecha.replace(".000Z", "+00:00") })).toBe(claveAviso(base));
  });

  it("si ese momento ya había pasado al guardarla, avisa a la hora de la cita", () => {
    expect(momentoAviso({ ...base, fecha: en(1, 9, 30) })).toBe(Date.parse(en(1, 9, 30)));
    expect(momentoAviso({ ...base, editado_en: en(2, 9, 30) })).toBe(Date.parse(en(2, 10)));
    expect(momentoAviso(base)).toBe(Date.parse(en(2, 9)));
  });

  it("no avisa si no corresponde", () => {
    expect([momentoAviso({ ...base, aviso_min: null }), momentoAviso({ ...base, estado: "cancelada" }), momentoAviso({ ...base, estado: "atendida" })]).toEqual([null, null, null]);
  });

  it("encuentra otra cita a la misma hora", () => {
    expect([mismaHora([base], Date.parse(en(2, 10)))?.id, mismaHora([base], Date.parse(en(2, 10)), "c"), mismaHora([{ ...base, estado: "cancelada" }], Date.parse(en(2, 10)))]).toEqual(["c", undefined, undefined]);
  });
});

describe("calendario y WhatsApp", () => {
  it("crea un archivo de calendario con su aviso", () => {
    const a = archivoCalendario({ ...base, cliente_id: "ana", vehiculo_id: "swift", motivo: "Frenos; aceite, y un ruido\nraro " + "ñ".repeat(80) }, { ...d(), perfil: PERFIL_INICIAL }, AHORA);
    expect(a).toContain(`DTSTART:${base.fecha.replace(/[-:]|\.\d{3}/g, "")}\r\n`);
    expect(a).toContain("TRIGGER:-PT60M\r\n");
    expect(a).toContain("SUMMARY:Cita: Ana Soto\r\n");
    const entero = a.replace(/\r\n /g, "");
    expect(entero).toContain("Frenos\\; aceite\\, y un ruido\\nraro");
    expect(entero).toContain("ñ".repeat(80));
    expect(a.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(a.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(archivoCalendario({ ...base, aviso_min: null }, { ...d(), perfil: PERFIL_INICIAL }, AHORA)).not.toContain("VALARM");
  });

  it("prepara el mensaje solo si hay un teléfono", () => {
    const perfil = { ...PERFIL_INICIAL, prefijo_pais: "56" };
    expect([numeroWhatsApp("912345678", perfil), numeroWhatsApp("+56 9 1234 5678", perfil), numeroWhatsApp("56912345678", perfil), numeroWhatsApp("", perfil)]).toEqual(["56912345678", "56912345678", "56912345678", ""]);
    expect(enlaceWhatsApp("", "Hola", perfil)).toBe("");
    expect(decodeURIComponent(enlaceWhatsApp(personaDe({ ...base, cliente_id: "ana" }, clientes).telefono, "Hola Ana", perfil))).toBe("https://wa.me/56912345678?text=Hola Ana");
  });
});

describe("WhatsApp al cliente", () => {
  const perfil = { ...PERFIL_INICIAL, nombre_taller: "Taller Soto", direccion: "Av. Matta 123" };
  // Agendada el martes a las 9 para el miércoles a las 10.
  const cita: Cita = { ...base, cliente_id: "ana", creado_en: en(1, 9) };
  const toca = (c: Cita, ahora: number) => recordatorioPendiente(c, ahora);
  const hecho = (c: Cita, ...tipos: ("agendada" | 1440 | 60)[]) => ({ ...c, recordados: tipos.map((t) => claveRecordatorio(c, t)) });

  it("primero la confirmación, luego 1 día antes y 1 hora antes", () => {
    expect(toca(cita, new Date(2026, 11, 1, 9, 1).getTime())).toBe("agendada");
    expect(toca(hecho(cita, "agendada"), new Date(2026, 11, 1, 9, 59).getTime())).toBeNull();
    expect(toca(hecho(cita, "agendada"), new Date(2026, 11, 1, 10).getTime())).toBe(1440);
    expect(toca(hecho(cita, "agendada", 1440), new Date(2026, 11, 2, 8, 59).getTime())).toBeNull();
    expect(toca(hecho(cita, "agendada", 1440), new Date(2026, 11, 2, 9).getTime())).toBe(60);
    expect(toca(hecho(cita, "agendada", 1440, 60), new Date(2026, 11, 2, 9, 30).getTime())).toBeNull();
    expect(toca(cita, new Date(2026, 11, 2, 10, 1).getTime())).toBeNull();
    expect(toca({ ...cita, estado: "cancelada" }, new Date(2026, 11, 1, 9, 1).getTime())).toBeNull();
  });

  it("si se olvidó uno, solo pide el que toca ahora", () => {
    expect(toca(cita, new Date(2026, 11, 2, 9, 10).getTime())).toBe(60);
    expect(toca(hecho(cita, 60), new Date(2026, 11, 2, 9, 10).getTime())).toBeNull();
  });

  it("no recuerda lo que el cliente acaba de saber", () => {
    // Agendada 5 horas antes: no hay aviso de 1 día antes.
    const pronto = { ...cita, creado_en: en(2, 5) };
    expect(momentoRecordatorio(pronto, 1440)).toBeNull();
    expect(momentoRecordatorio(pronto, 60)).toBe(new Date(2026, 11, 2, 9).getTime());
    // Agendada 30 minutos antes: solo la confirmación.
    const yaCasi = { ...cita, creado_en: en(2, 9, 30) };
    expect(momentoRecordatorio(yaCasi, 60)).toBeNull();
    expect(toca(yaCasi, new Date(2026, 11, 2, 9, 31).getTime())).toBe("agendada");
  });

  it("si cambia la fecha, empieza de nuevo", () => {
    const antes = hecho(cita, "agendada", 1440);
    const movida = { ...antes, fecha: en(4, 11), editado_en: en(2, 8) };
    expect(toca(movida, new Date(2026, 11, 2, 8, 1).getTime())).toBe("agendada");
    const texto = mensajeRecordatorio("agendada", movida, "Ana Soto", perfil, "", AHORA);
    expect(texto).toMatch(/^Hola Ana,\n\nCambiamos tu cita en \*Taller Soto\*\. Ahora es el \*viernes 4 de diciembre a las 11:00\*\./);
  });

  it("solo a quien tiene un teléfono que sirve", () => {
    const sinTelefono = { ...cita, id: "x", cliente_id: null, telefono: "" };
    const lista = porRecordar([cita, sinTelefono], clientes, perfil, new Date(2026, 11, 1, 9, 1).getTime());
    expect(lista.map((x) => [x.cita.id, x.tipo])).toEqual([["c", "agendada"]]);
  });

  it("escribe mensajes claros, con el enlace al calendario", () => {
    const enlace = enlaceCalendario({ enlace: "0f8e1c2a-1b2c-4d3e-8f9a-0b1c2d3e4f5a" }, "https://taller.cl/");
    expect(enlace).toBe("https://taller.cl/cita/0f8e1c2a-1b2c-4d3e-8f9a-0b1c2d3e4f5a");
    expect(enlaceCalendario({}, "https://taller.cl")).toBe("");
    const agendada = mensajeRecordatorio("agendada", { ...cita, motivo: "Frenos" }, "Ana Soto", perfil, enlace, AHORA, "KXRT·21 · Suzuki Vitara");
    expect(agendada).toBe([
      "Hola Ana,",
      "Tu cita en *Taller Soto* quedó agendada para el *miércoles 2 de diciembre a las 10:00*.",
      "Vehículo: KXRT·21 · Suzuki Vitara\nMotivo: Frenos\nDirección: Av. Matta 123",
      `*¿Vienes?* Confírmalo con un toque aquí:\n${enlace}`,
    ].join("\n\n"));
    // WhatsApp en el computador rompe los emojis que llegan por el enlace: el mensaje no lleva ninguno.
    expect(agendada).not.toMatch(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/u);
    // Sin la app en la nube no hay enlace: el cliente responde por WhatsApp.
    const sinEnlace = mensajeRecordatorio("agendada", cita, "Ana", perfil, "", AHORA);
    expect(sinEnlace).not.toContain("calendario");
    expect(sinEnlace).toContain("Responde *SÍ* para confirmar o *NO* si no puedes venir.");
    const diaAntes = new Date(2026, 11, 1, 10).getTime();
    expect(mensajeRecordatorio(1440, cita, "Ana", perfil, enlace, diaAntes)).toBe(
      `Hola Ana,\n\nTe recordamos tu cita en *Taller Soto*: *mañana a las 10:00*.\n\nDirección: Av. Matta 123\n\n*¿Vienes?* Confírmalo con un toque aquí:\n${enlace}`,
    );
    // Si ya confirmó, se le agradece y no se le vuelve a preguntar.
    const yaConfirmo = mensajeRecordatorio(1440, { ...cita, respuesta: "confirmada" }, "Ana", perfil, enlace, diaAntes);
    expect(yaConfirmo).toContain("Te esperamos *mañana a las 10:00* en *Taller Soto*. ¡Gracias por confirmar!");
    expect(yaConfirmo).toContain(`Si algo cambia, avísanos aquí:\n${enlace}`);
    expect(mensajeRecordatorio(60, cita, "Ana", { ...perfil, direccion: "" }, enlace, new Date(2026, 11, 2, 9).getTime())).toBe("Hola Ana,\n\nTu cita en *Taller Soto* es *hoy a las 10:00*. ¡Te esperamos!");
  });

  it("no recuerda la cita a quien avisó que no viene", () => {
    const noViene = { ...cita, respuesta: "no_viene" as const };
    expect(toca(noViene, new Date(2026, 11, 1, 10).getTime())).toBeNull();
    expect(porRecordar([noViene], clientes, perfil, new Date(2026, 11, 1, 10).getTime())).toEqual([]);
    expect(textoRespuesta("confirmada")).toBe("Confirmó que viene");
    expect(textoRespuesta(null)).toBe("Sin respuesta del cliente");
  });
});

describe("calendario del cliente", () => {
  const c: CitaPublica = {
    enlace: "0f8e1c2a-1b2c-4d3e-8f9a-0b1c2d3e4f5a", fecha: "2026-12-02T13:00:00.000Z", motivo: "Frenos, ruido", estado: "pendiente",
    nombre_taller: "Taller Soto", telefono_taller: "+56 9 1111 2222", direccion: "Av. Matta 123",
  };

  it("avisa 1 día antes y 1 hora antes", () => {
    const a = calendarioCliente(c, AHORA);
    expect(a).toContain("DTSTART:20261202T130000Z\r\n");
    expect(a).toContain("TRIGGER:-P1D\r\n");
    expect(a).toContain("TRIGGER:-PT1H\r\n");
    expect(a).toContain("SUMMARY:Cita en Taller Soto\r\n");
    expect(a).toContain("LOCATION:Av. Matta 123\r\n");
    expect(a.replace(/\r\n /g, "")).toContain("Motivo: Frenos\\, ruido");
    expect(a.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it("muestra la hora de Chile y arma el enlace de Google", () => {
    expect(fechaChile(c.fecha)).toBe("miércoles 2 de diciembre a las 10:00");
    const g = new URL(enlaceGoogle(c));
    expect(g.searchParams.get("dates")).toBe("20261202T130000Z/20261202T140000Z");
    expect(g.searchParams.get("text")).toBe("Cita en Taller Soto");
  });

  it("solo acepta enlaces bien formados", () => {
    expect(esEnlace(c.enlace)).toBe(true);
    expect(esEnlace("../x")).toBe(false);
    expect(esEnlace("")).toBe(false);
  });
});

describe("preguntas sobre las citas", () => {
  const citas: Cita[] = [
    { ...base, id: "1", fecha: en(2, 10), cliente_id: "ana", vehiculo_id: "swift", motivo: "Frenos" },
    { ...base, id: "2", fecha: en(1, 18) },
    { ...base, id: "3", fecha: en(8, 9), cliente_id: "julio", nombre: "Julio Pérez" },
    { ...base, id: "4", fecha: en(2, 12), estado: "cancelada", nombre: "Cancelada" },
  ];
  const r = (t: string, c = citas) => respondeCitas(t, d(c), AHORA);

  it("responde solo con las citas guardadas", () => {
    expect(r("¿Qué citas tengo hoy?")).toBe("Hoy hay 1 cita: a las 18:00, Pedro Díaz.");
    expect(r("¿Qué citas hay mañana?")).toBe("Mañana hay 1 cita: a las 10:00, Ana Soto, BBCL·45 · Suzuki Swift, motivo: Frenos.");
    expect(r("Citas de mañana")).toBe(r("¿Qué citas hay mañana?"));
    expect(r("¿Cuál es la próxima cita?")).toBe("La próxima cita es hoy a las 18:00, Pedro Díaz.");
    expect(r("¿Cuántas citas tengo?")).toMatch(/^Hay 3 citas: hoy a las 18:00, Pedro Díaz; mañana a las 10:00, Ana Soto.*; el martes 8 de diciembre a las 09:00, Julio Pérez\.$/);
    expect(r("¿Qué citas tengo esta semana?")).toMatch(/^Esta semana hay 2 citas/);
    expect(r("¿Qué citas tengo la próxima semana?")).toMatch(/^La próxima semana hay 1 cita: el martes 8/);
    expect(r("¿Cuándo es la cita de Julio?")).toBe("Hay 1 cita con «julio»: el martes 8 de diciembre a las 09:00, Julio Pérez.");
    expect(r("¿Tengo citas el viernes?")).toBe("No hay citas pendientes el viernes 4 de diciembre.");
    expect(r("¿Qué citas tengo?", [])).toBe("No hay próximas citas.");
  });

  it("avisa de las que pasaron y no responde con otra fecha", () => {
    expect(r("¿Qué citas tengo?", [{ ...base, fecha: en(1, 10) }])).toBe("No hay próximas citas. Además, hay 1 cita que ya pasó y sigue pendiente.");
    expect(r("¿Qué citas tuve ayer?")).toContain("están en Citas");
    expect(r("¿Qué citas hay el 31 de febrero?")).toContain("No entendí esa fecha");
  });

  it("no responde por otras cosas", () => {
    for (const t of ["¿Cuánto cobré hoy?", "Agenda una cita con Ana", "¿Cuál fue el último auto recibido?", "Cancela la cita de Ana"]) expect([t, r(t)]).toEqual([t, null]);
  });
});

describe("datos guardados", () => {
  it("los datos anteriores siguen sirviendo, sin citas", () => {
    expect(completarDatos({ perfil: PERFIL_INICIAL } as Datos).citas).toEqual([]);
  });

  it("la cita se borra con su cliente, y se conserva si solo se borra el vehículo", () => {
    const todo = { ...completarDatos({ perfil: PERFIL_INICIAL } as Datos), clientes, vehiculos, citas: [{ ...base, cliente_id: "ana", vehiculo_id: "swift" }, { ...base, id: "libre" }] };
    expect(quitarEnCascada(todo, "clientes", "ana").citas.map((c) => c.id)).toEqual(["libre"]);
    expect(quitarEnCascada(todo, "vehiculos", "swift").citas.map((c) => [c.id, c.vehiculo_id])).toEqual([["c", null], ["libre", null]]);
    expect(quitarEnCascada(todo, "citas", "c").citas.map((c) => c.id)).toEqual(["libre"]);
  });
});
