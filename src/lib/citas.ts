import { buscarModelo } from "./catalogo";
import { pideDato } from "./consultas";
import { aFecha, leerCuando, textoCuando } from "./cuando";
import { diaDe } from "./historial";
import { datosDictados } from "./interprete";
import { capitalizar, nombrePropio, normalizar, placaBonita, placaLimpia, soloDigitos, soloHora } from "./texto";
import type { Cita, Cliente, Datos, Perfil, Vehiculo } from "./tipos";

/* Citas programadas y sus avisos. Aquí no se guarda nada. */

export const MAX_MOTIVO = 300;
export const AVISO_INICIAL = 60;
/** Cuánto antes se avisa, en minutos. */
export const AVISOS: [number | null, string][] = [
  [0, "A la hora de la cita"], [15, "15 minutos antes"], [30, "30 minutos antes"], [60, "1 hora antes"], [120, "2 horas antes"], [1440, "1 día antes"], [null, "Sin aviso"],
];
export const textoAviso = (min: number | null) => AVISOS.find(([m]) => m === min)?.[1] ?? `${min} minutos antes`;

type Registrados = Pick<Datos, "clientes" | "vehiculos">;

/** Si el cliente está registrado, se muestran su nombre y teléfono actuales. */
export function personaDe(c: Pick<Cita, "cliente_id" | "nombre" | "telefono">, clientes: Cliente[]): { nombre: string; telefono: string } {
  const cliente = clientes.find((x) => x.id === c.cliente_id);
  return { nombre: cliente?.nombre ?? c.nombre, telefono: cliente?.telefono ?? c.telefono };
}

export const textoVehiculo = (v: Pick<Vehiculo, "marca" | "modelo" | "placa">) => [v.placa && placaBonita(v.placa), `${v.marca} ${v.modelo}`].filter(Boolean).join(" · ");
export const vehiculoDe = (c: Pick<Cita, "vehiculo_id" | "vehiculo">, vehiculos: Vehiculo[]) => {
  const v = vehiculos.find((x) => x.id === c.vehiculo_id);
  return v ? textoVehiculo(v) : c.vehiculo;
};

const cuando = (c: Pick<Cita, "fecha">) => Date.parse(c.fecha);
export const pendientes = (citas: Cita[]) => citas.filter((c) => c.estado === "pendiente").sort((a, b) => cuando(a) - cuando(b));

// --- Avisos ---

/** Después de este tiempo ya no se avisa: la cita queda en «Ya pasó la hora». */
const MARGEN = 3_600_000;

/** Cuándo corresponde avisar. Si ese momento ya había pasado al guardar la cita, se avisa a la hora de la cita. */
export function momentoAviso(c: Pick<Cita, "fecha" | "aviso_min" | "estado" | "creado_en" | "editado_en">): number | null {
  if (c.estado !== "pendiente" || c.aviso_min === null) return null;
  const antes = cuando(c) - c.aviso_min * 60_000;
  return antes <= Date.parse(c.editado_en ?? c.creado_en) ? cuando(c) : antes;
}

/** Si se cambia la fecha o el aviso, se vuelve a avisar. */
export const claveAviso = (c: Pick<Cita, "id" | "fecha" | "aviso_min">) => `${c.id}|${cuando(c)}|${c.aviso_min}`;

export function porAvisar(citas: Cita[], ahora: number, avisadas: ReadonlySet<string>): Cita[] {
  return pendientes(citas).filter((c) => {
    const momento = momentoAviso(c);
    return momento !== null && momento <= ahora && ahora < cuando(c) + MARGEN && !avisadas.has(claveAviso(c));
  });
}

/** Otra cita pendiente a la misma hora. */
export const mismaHora = (citas: Cita[], fecha: number, propia?: string) => citas.find((c) => c.estado === "pendiente" && c.id !== propia && Math.abs(cuando(c) - fecha) < 60_000);

// --- Para compartir ---

/** Un número con «+» o que ya trae el código del país no se vuelve a completar. Vacío si no sirve. */
export function numeroWhatsApp(telefono: string, perfil: Pick<Perfil, "prefijo_pais">): string {
  const digitos = soloDigitos(telefono);
  if (digitos.length < 7) return "";
  const completo = telefono.trim().startsWith("+") || (digitos.startsWith(perfil.prefijo_pais) && digitos.length > 9);
  return completo ? digitos : perfil.prefijo_pais + digitos;
}

// --- Recordatorios al cliente por WhatsApp ---

/** «agendada» va al guardar o cambiar la cita, con el enlace al calendario. Los números son minutos antes. */
export type TipoRecordatorio = "agendada" | 1440 | 60;
export const RECORDATORIOS: [TipoRecordatorio, string][] = [["agendada", "Al agendar"], [1440, "1 día antes"], [60, "1 hora antes"]];

type ParaRecordar = Pick<Cita, "fecha" | "estado" | "creado_en" | "editado_en" | "recordados"> & Partial<Pick<Cita, "respuesta">>;

/** Incluye la fecha: si la cita cambia de hora, se vuelve a recordar. */
export const claveRecordatorio = (c: Pick<Cita, "fecha">, tipo: TipoRecordatorio) => `${tipo}|${cuando(c)}`;
export const recordado = (c: Pick<Cita, "fecha" | "recordados">, tipo: TipoRecordatorio) => (c.recordados ?? []).includes(claveRecordatorio(c, tipo));

/** Cuándo corresponde. null si la cita se agendó dentro de ese plazo: el cliente acaba de saberlo. */
export function momentoRecordatorio(c: ParaRecordar, tipo: TipoRecordatorio): number | null {
  const base = Date.parse(c.editado_en ?? c.creado_en);
  if (tipo === "agendada") return base;
  const momento = cuando(c) - tipo * 60_000;
  return momento <= base ? null : momento;
}

/** El recordatorio que toca ahora. Si ya pasó el momento de uno más nuevo, el anterior ya no se envía. */
export function recordatorioPendiente(c: ParaRecordar, ahora: number): TipoRecordatorio | null {
  // Si el cliente avisó que no viene, no se le recuerda: hay que llamarlo para buscar otro día.
  if (c.estado !== "pendiente" || cuando(c) <= ahora || c.respuesta === "no_viene") return null;
  const tocan = RECORDATORIOS.map(([t]) => t).filter((t) => {
    const m = momentoRecordatorio(c, t);
    return m !== null && m <= ahora;
  });
  const ultimo = tocan.at(-1);
  return ultimo === undefined || recordado(c, ultimo) ? null : ultimo;
}

/** Las citas con un WhatsApp por enviar al cliente, la más próxima primero. Sin un teléfono que sirva, no se recuerda. */
export function porRecordar(citas: Cita[], clientes: Cliente[], perfil: Pick<Perfil, "prefijo_pais">, ahora: number): { cita: Cita; tipo: TipoRecordatorio }[] {
  return pendientes(citas).flatMap((cita) => {
    const tipo = recordatorioPendiente(cita, ahora);
    return tipo !== null && numeroWhatsApp(personaDe(cita, clientes).telefono, perfil) ? [{ cita, tipo }] : [];
  });
}

/** Lo que respondió el cliente, para mostrarlo en la app. */
export const textoRespuesta = (r: Cita["respuesta"]) => (r === "confirmada" ? "Confirmó que viene" : r === "no_viene" ? "Avisó que no viene" : "Sin respuesta del cliente");

/**
 * El texto del WhatsApp. Lo envía la persona del taller.
 * Con el enlace, el cliente confirma o avisa que no viene con un toque, y la app lo ve sola.
 * WhatsApp muestra en negrita lo que va entre asteriscos.
 * Sin emojis: WhatsApp en el computador los cambia por «�» cuando llegan desde un enlace.
 * El enlace va solo en su línea, al final, para que WhatsApp muestre la vista previa con la cita.
 */
export function mensajeRecordatorio(
  tipo: TipoRecordatorio, c: Pick<Cita, "fecha" | "editado_en"> & Partial<Pick<Cita, "motivo" | "respuesta">>, nombre: string,
  perfil: Pick<Perfil, "nombre_taller" | "direccion">, enlace: string, ahora = Date.now(), vehiculo = "",
): string {
  const hola = `Hola ${nombre.trim().split(/\s+/)[0] || ""}`.trim();
  const taller = `*${perfil.nombre_taller.trim() || "el taller"}*`;
  const direccion = perfil.direccion.trim() && `Dirección: ${perfil.direccion.trim()}`;
  const confirmada = c.respuesta === "confirmada";
  const responder = enlace
    ? confirmada ? `Si algo cambia, avísanos aquí:\n${enlace}` : `*¿Vienes?* Confírmalo con un toque aquí:\n${enlace}`
    : confirmada ? "" : "Responde *SÍ* para confirmar o *NO* si no puedes venir.";
  if (tipo === "agendada") {
    return [
      `${hola},`,
      `${c.editado_en ? `Cambiamos tu cita en ${taller}. Ahora es el` : `Tu cita en ${taller} quedó agendada para el`} *${textoCuando(c.fecha, ahora, false).replace(/^el /, "")}*.`,
      [vehiculo && `Vehículo: ${vehiculo}`, c.motivo?.trim() && `Motivo: ${c.motivo.trim()}`, direccion].filter(Boolean).join("\n"),
      responder,
    ].filter(Boolean).join("\n\n");
  }
  if (tipo === 1440) {
    return [
      `${hola},`,
      confirmada ? `Te esperamos *${textoCuando(c.fecha, ahora)}* en ${taller}. ¡Gracias por confirmar!` : `Te recordamos tu cita en ${taller}: *${textoCuando(c.fecha, ahora)}*.`,
      direccion, responder,
    ].filter(Boolean).join("\n\n");
  }
  return [`${hola},`, `Tu cita en ${taller} es *${textoCuando(c.fecha, ahora)}*. ¡Te esperamos!`, direccion].filter(Boolean).join("\n\n");
}

/** Abre WhatsApp con el mensaje escrito. Vacío si el número no sirve. */
export function enlaceWhatsApp(telefono: string, mensaje: string, perfil: Pick<Perfil, "prefijo_pais">): string {
  const numero = numeroWhatsApp(telefono, perfil);
  return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}` : "";
}

/** Dónde el cliente confirma su cita y la agrega a su calendario. Solo existe con la app en la nube. */
export const enlaceCalendario = (c: Pick<Cita, "enlace">, origen: string) => (c.enlace ? `${origen.replace(/\/+$/, "")}/cita/${c.enlace}` : "");

export const escapar = (t: string) => t.replace(/[\\;,]/g, (x) => `\\${x}`).replace(/\r?\n/g, "\\n");
export const enUTC = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, "");
/** Las líneas de un calendario tienen hasta 75 bytes. */
export function plegar(linea: string): string {
  const bytes = new TextEncoder();
  const partes: string[] = [];
  let actual = "";
  for (const letra of linea) {
    if (bytes.encode(actual + letra).length > 74) {
      partes.push(actual);
      actual = " ";
    }
    actual += letra;
  }
  return [...partes, actual].join("\r\n");
}

/** Archivo para el calendario del teléfono o del computador, que avisa aunque la app esté cerrada. */
export function archivoCalendario(c: Cita, d: Registrados & Pick<Datos, "perfil">, ahora = Date.now()): string {
  const { nombre, telefono } = personaDe(c, d.clientes);
  const vehiculo = vehiculoDe(c, d.vehiculos);
  const detalle = [vehiculo, c.motivo, telefono && `Teléfono: ${telefono}`].filter(Boolean).join("\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//repar.mecanic//Citas//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${c.id}@repar.mecanic`, `DTSTAMP:${enUTC(ahora)}`, `DTSTART:${enUTC(cuando(c))}`, `DTEND:${enUTC(cuando(c) + 3_600_000)}`,
    `SEQUENCE:${c.editado_en ? Math.max(0, Math.floor((Date.parse(c.editado_en) - Date.parse(c.creado_en)) / 1000)) : 0}`,
    `SUMMARY:${escapar(`Cita: ${nombre}`)}`, ...(detalle ? [`DESCRIPTION:${escapar(detalle)}`] : []),
    ...(c.aviso_min === null ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapar(`Cita: ${nombre}`)}`, `TRIGGER:-PT${c.aviso_min}M`, "END:VALARM"]),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(plegar).join("\r\n");
}

// --- Por voz o dictado ---

export interface CitaDicha {
  cliente_id: string | null;
  vehiculo_id: string | null;
  nombre: string;
  telefono: string;
  vehiculo: string;
  motivo: string;
  dia: string | null;
  hora: string | null;
  /** La fecha o la hora no están claras: se preguntan. */
  rara: boolean;
}

const CORTESIA = "(?:(?:por favor|oye|hola|ok|bueno|ya|quiero|quisiera|necesito|puedes|podrias)[\\s,]+)*";
const PIDE_CITA = new RegExp(
  `^[^a-z0-9]*${CORTESIA}(?:` +
    "(?:(?:agenda|agendar|agendame|programa|programar|programame|reserva|reservar|anota|anotar|anotame|crea|crear|registra|registrar|guarda|guardar|pon|poner|haz|hacer|agrega|agregar|da|dar|dale|tengo)\\s+)?(?:una\\s+|la\\s+|otra\\s+)?(?:nueva\\s+)?cita(?:\\s+nueva)?(?=\\s*[,.:]|\\s+(?:con|para|de|del|a|al|el|hoy|manana|pasado|por|en)\\b|\\s*$)" +
    "|(?:agendar|agendame|agenda)(?=\\s+(?:a|al|con|para|un|una)\\b)(?:\\s+una\\s+hora\\b)?" +
    "|(?:reserva|reservar|aparta|apartar|da|dar|dale|anota|anotar)\\s+(?:una\\s+)?hora(?=\\s+(?:a|al|para|con)\\b))",
);
const MUEVE_CITA = /\b(?:cancel|cambi|muev|mover|borr|elimin|reprogram|corrig|correg|posterg|adelant|atras)\w*\b.*\bcitas?\b/;

/** Pide anotar una cita. «Citas de hoy» es una pregunta. */
export function pideCita(texto: string): boolean {
  return !/[¿?]/.test(texto) && !pideCambiarCita(texto) && PIDE_CITA.test(normalizar(texto)) && leerPreguntaCitas(texto) === null;
}
export const pideCambiarCita = (texto: string) => !/[¿?]/.test(texto) && MUEVE_CITA.test(normalizar(texto).slice(0, 60)) && !/\bcambi\w* (?:de|el|la|las|los) (?!citas?\b|hora|fecha|dia)/.test(normalizar(texto));

const palabras = (t: string) => normalizar(t).split(/[^a-z0-9]+/).filter(Boolean);
const contiene = (texto: string, frase: string) => Boolean(frase) && ` ${palabras(texto).join(" ")} `.includes(` ${palabras(frase).join(" ")} `);

/** El cliente registrado con ese nombre. Si puede ser más de uno, no se elige. */
export function clienteLlamado(nombre: string, clientes: Cliente[]): Cliente | null {
  const suyas = palabras(nombre);
  if (!suyas.length) return null;
  const iguales = clientes.filter((c) => palabras(c.nombre).join(" ") === suyas.join(" "));
  if (iguales.length) return iguales.length === 1 ? iguales[0] : null;
  const parecidos = clientes.filter((c) => suyas.every((p) => palabras(c.nombre).includes(p)));
  return parecidos.length === 1 ? parecidos[0] : null;
}

const CORTE = /[,.;:]|\b(?:por|porque|para|en|su|sus|con|el|la|los|las|al?|que|y|telefono|celular|fono|numero|trae|traera|viene|vehiculo|auto|carro|camioneta|camion|patente|placa|un|una|motivo)\b|\d/;
const NO_ES_NOMBRE = /^(?:cita|hora|nueva|otra|cliente|clienta|revis\w*|cambi\w*|manten\w*|repar\w*|arregl\w*|fren\w*|aceite|motor|diagnostico|alineacion|balanceo|afinamiento|ver|hacer|poner|instalar|hoy|manana|pasado|taller|si|no|omitir|lunes|martes|miercoles|jueves|viernes|sabado)$/;
const TRATO = "(?:(?:el|la|don|dona|senor|senora|sr|sra|client[ea])\\.? +)*";

/** El nombre al comienzo del texto, hasta la primera palabra que ya no es parte de él. */
function nombreEn(texto: string): string {
  const inicio = new RegExp(`^[^a-z]*${TRATO}`).exec(normalizar(texto))?.[0].length ?? 0;
  const desde = texto.slice(inicio);
  const fin = CORTE.exec(normalizar(desde))?.index ?? desde.length;
  const partes = desde.slice(0, fin).trim().split(/\s+/).filter(Boolean).slice(0, 4);
  return partes.length && !NO_ES_NOMBRE.test(normalizar(partes[0])) && partes[0].length > 1 ? nombrePropio(partes.join(" ")) : "";
}

/** «Ana Soto», «es para Ana Soto» o «a nombre de Ana». */
export const leerNombre = (texto: string) => nombreEn(texto.replace(/^[\s¡!.,]*(?:(?:es|a nombre|seria|se llama|para|con|de|del)\s+)+/i, "")).slice(0, 120);

/** Saca de lo dicho todo lo que sirve para la cita. Lo que no está claro queda vacío y se pregunta. */
export function leerCita(dicho: string, d: Registrados, ahora = Date.now()): CitaDicha {
  let texto = dicho.normalize("NFC").replace(/\s+/g, " ").trim();
  const pedido = PIDE_CITA.exec(normalizar(texto));
  if (pedido) texto = texto.slice(pedido[0].length);

  let telefono = "";
  const tel = /(?:\b(?:telefono|celular|fono|numero|cel)\b(?: (?:es|el|de))*[\s:]*)?(\+?(?:56[\s-]?)?9(?:[\s-]?\d){8})(?!\d)/.exec(normalizar(texto));
  if (tel) {
    telefono = (tel[1].startsWith("+") ? "+" : "") + soloDigitos(tel[1]);
    texto = `${texto.slice(0, tel.index)} ${texto.slice(tel.index + tel[0].length)}`;
  }

  // Solo se busca una patente si se nombra o si ya está registrada: «para 10» no es una.
  let placa = "";
  const suya = /(?:\bpatente|\bplaca)\s+([a-z]{4}[\s·.-]*\d{2}|[a-z]{2}[\s·.-]*\d{4})(?![a-z0-9])/.exec(normalizar(texto));
  const posibles = suya ? [suya] : [...normalizar(texto).matchAll(/(?<![a-z0-9])([a-z]{4}[\s·.-]?\d{2}|[a-z]{2}[\s·.-]?\d{4})(?![a-z0-9:])/g)];
  const hallada = posibles.find((m) => m === suya || d.vehiculos.some((v) => v.placa === placaLimpia(m[1])));
  if (hallada) {
    placa = placaLimpia(hallada[1]);
    texto = `${texto.slice(0, hallada.index)} ${texto.slice(hallada.index + hallada[0].length)}`;
  }

  const { dia, hora, rara, resto } = leerCuando(texto, ahora);
  let libre = resto;

  // Primero el motivo: suele ir al final y puede nombrar piezas.
  let motivo = "";
  const por = /(?:^|[\s,])(?:por|porque|motivo:?|para (?=(?:una?|el|la|los|las|que|cambi\w*|revis\w*|hacer\w*|arregl\w*|ver|manten\w*|repar\w*|poner\w*|instal\w*|limpi\w*|aline\w*|balanc\w*|diagn\w*|afin\w*)\b))\s*(.+)$/.exec(normalizar(libre));
  if (por) {
    const desde = por.index + por[0].length - por[1].length;
    const trozo = libre.slice(desde);
    // «Para el cliente Ana» dice quién, no por qué.
    if (!/^(?:el|la) (?:client|senor|don)/.test(normalizar(trozo))) {
      motivo = trozo;
      libre = libre.slice(0, por.index);
    }
  }
  // Puede quedar «… por frenos con Ana Soto».
  const conAlguien = /\s(?:con|a nombre del?)\s+(.+)$/.exec(motivo);

  const registrado = d.clientes.filter((c) => contiene(libre, c.nombre) || contiene(conAlguien?.[1] ?? "", c.nombre)).sort((a, b) => b.nombre.length - a.nombre.length)[0];
  let nombre = registrado?.nombre ?? "";
  if (!nombre) {
    const norma = normalizar(libre);
    for (const m of norma.matchAll(/(?:^\s*(?:de|a|al)|\bcon|\ba nombre del?|\bpara|\ba)\s+/g)) {
      nombre = nombreEn(libre.slice(m.index + m[0].length));
      if (nombre) break;
    }
  }
  if (!nombre && conAlguien) nombre = nombreEn(conAlguien[1]);
  if (conAlguien && nombre && contiene(conAlguien[1], nombre)) motivo = motivo.slice(0, conAlguien.index);

  const auto = d.vehiculos.find((v) => placa && v.placa === placa);
  const cliente = (registrado ? clienteLlamado(registrado.nombre, d.clientes) : clienteLlamado(nombre, d.clientes)) ?? (nombre ? null : (d.clientes.find((c) => c.id === auto?.cliente_id) ?? null));
  const datos = datosDictados(`${libre} ${motivo}`);
  const modelo = datos.marca && datos.modelo ? (buscarModelo(datos.marca, datos.modelo)?.modelo ?? "") : "";
  const suyos = cliente && datos.marca ? d.vehiculos.filter((v) => v.cliente_id === cliente.id && normalizar(v.marca) === normalizar(datos.marca!) && (!modelo || normalizar(v.modelo) === normalizar(modelo))) : [];
  // Si la patente es de otra persona, no se unen: puede traer un auto ajeno.
  const vehiculo = auto && (!cliente || auto.cliente_id === cliente.id) ? auto : suyos.length === 1 && !placa ? suyos[0] : null;

  if (!motivo) {
    // «Una revisión de frenos para Ana».
    const nota = /^\s*(?:una?|la|el)\s+([^,]+?)(?=\s+(?:para|con|a nombre|a|al)\s|\s*[,.]|\s*$)/.exec(libre);
    if (nota && !contiene(nota[1], nombre || " ") && !/\b(?:cita|hora)\b/i.test(nota[1])) motivo = nota[1];
  }
  return {
    cliente_id: cliente?.id ?? null,
    vehiculo_id: vehiculo?.id ?? null,
    nombre: cliente?.nombre ?? nombre,
    telefono: telefono || (cliente?.telefono ?? ""),
    vehiculo: vehiculo ? textoVehiculo(vehiculo) : [placa && placaBonita(placa), datos.marca && `${datos.marca}${modelo ? ` ${modelo}` : ""}`].filter(Boolean).join(" · "),
    motivo: capitalizar(motivo.replace(/^[\s,.:]+|[\s,.:]+$/g, "")).slice(0, MAX_MOTIVO),
    dia, hora, rara,
  };
}

/** «Cita de Ana Soto, mañana a las 10:00. Vehículo: … Motivo: …» */
export function resumenCita(c: CitaDicha, ahora = Date.now()): string {
  const fecha = aFecha(c.dia, c.hora);
  return [`Cita de ${c.nombre}, ${fecha ? textoCuando(fecha, ahora, false) : ""}`, c.vehiculo && `Vehículo: ${c.vehiculo}`, c.motivo && `Motivo: ${c.motivo}`].filter(Boolean).join(". ");
}

// --- Preguntas ---

const PREGUNTA = /^(?:(?:ver|mostrar|muestrame|abre|abrir|lee|leeme|dime|dame)\s+(?:(?:mis|las|la)\s+)?(?:citas|agenda)|(?:mis |las )?citas\b(?!\s+con\s)|(?:mi |la )?agenda (?:de|del|para|hoy|esta)\b(?!\s+(?:client|don|dona))|(?:(?:la|mi) )?(?:proxima|siguiente) cita\b|(?:hay|tengo|tenemos|quedan) (?:alguna |mas )?(?:citas?)\b(?=\W*(?:para )?(?:hoy|manana|el|esta|pendientes?|agendadas?|programadas?)?\W*$))/;
const RELLENO = new Set(
  ("que cual cuales cuando cuanto cuantas cuantos quien quienes a al con de del desde el la los las lo le me mi mis nos para por en es son hay tengo tenemos tiene tienen viene vienen toca tocan cita citas agenda agendada agendadas agendado " +
    "agendados programada programadas pendiente pendientes proxima proximas proximo siguiente siguientes hora horas dia dias semana esta este todas todos todo muestrame muestra mostrar ver abre abrir lee leeme dime dame quiero saber " +
    "taller y o se mas quedan queda anotada anotadas ahora cliente clientes clienta una un alguna").split(" "),
);

/** Lo que se pregunta sobre las citas, o null si no es una pregunta sobre ellas. */
function leerPreguntaCitas(texto: string): string | null {
  const norma = normalizar(texto).replace(/[¿?¡!.,;]/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:(?:oye|hola|ok|bueno|por favor)\s+)+/, "");
  if (!/\bcitas?\b|\bagenda(?:d[oa]s?)?\b/.test(norma)) return null;
  return PREGUNTA.test(norma) || (pideDato(texto) && !(PIDE_CITA.test(norma) && !/[¿?]/.test(texto))) ? norma : null;
}

const MAXIMO = 6;

/** Responde con las citas guardadas, sin la IA. null si no se pregunta por ellas. */
export function respondeCitas(texto: string, d: Registrados & Pick<Datos, "citas">, ahora = Date.now()): string | null {
  const norma = leerPreguntaCitas(texto);
  if (norma === null) return null;
  if (/\b(?:ayer|anteayer|pasad[oa]s?|anterior(?:es)?|canceladas?|atendidas?|hubo|tuve|tuvimos)\b/.test(norma.replace(/\bpasado manana\b/g, ""))) return "Aquí busco las citas pendientes. Las anteriores están en Citas.";

  const hoy = new Date(ahora);
  const alDia = (n: number) => diaDe(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n).getTime());
  const alLunes = 7 - ((hoy.getDay() + 6) % 7);
  let rango: [string, string, string] | null = null;
  let resto = norma;
  const semana = /\b(?:la |esta )?(?:(proxima|otra) semana|semana (que viene|siguiente)|(esta semana|la semana))\b/.exec(norma);
  if (semana) {
    rango = /\besta semana\b/.test(norma) || semana[3] ? [alDia(0), alDia(alLunes - 1), "esta semana"] : [alDia(alLunes), alDia(alLunes + 6), "la próxima semana"];
    resto = norma.replace(semana[0], " ");
  } else {
    const leido = leerCuando(norma, ahora);
    if (leido.rara) return "No entendí esa fecha. Puedes decir «hoy», «mañana», «el viernes» o «esta semana».";
    if (leido.dia) rango = [leido.dia, leido.dia, textoCuando(`${leido.dia}T12:00:00`, ahora).replace(/ a las? .*$/, "")];
    resto = leido.resto;
  }
  const buscado = palabras(resto).filter((p) => !RELLENO.has(p) && !/^\d+$/.test(p));

  const todas = pendientes(d.citas);
  const vistas = todas.filter((c) => {
    const dia = diaDe(c.fecha);
    const suyas = palabras(`${personaDe(c, d.clientes).nombre} ${vehiculoDe(c, d.vehiculos)}`);
    return (rango ? dia >= rango[0] && dia <= rango[1] : cuando(c) >= ahora) && buscado.every((p) => suyas.includes(p));
  });
  const atrasadas = rango || buscado.length ? 0 : todas.filter((c) => cuando(c) < ahora).length;
  const aparte = atrasadas ? ` ${atrasadas === 1 ? "Además, hay 1 cita que ya pasó y sigue pendiente." : `Además, hay ${atrasadas} citas que ya pasaron y siguen pendientes.`}` : "";
  const con = buscado.length ? ` con «${buscado.join(" ")}»` : "";
  if (!vistas.length) return `${rango ? `No hay citas pendientes ${rango[2]}` : "No hay próximas citas"}${con}.${aparte}`;

  const una = (c: Cita) => {
    const dicho = rango && rango[0] === rango[1] ? `a las ${soloHora(c.fecha)}` : textoCuando(c.fecha, ahora);
    return [`${dicho}, ${personaDe(c, d.clientes).nombre}`, vehiculoDe(c, d.vehiculos), c.motivo && `motivo: ${c.motivo}`].filter(Boolean).join(", ");
  };
  if (/\b(?:proxima|siguiente) cita\b/.test(norma)) return `La próxima cita${rango ? ` ${rango[2]}` : ""} es ${una(vistas[0])}.`;
  const sobran = vistas.length - MAXIMO;
  return `${capitalizar(rango ? `${rango[2]} hay` : "hay")} ${vistas.length === 1 ? "1 cita" : `${vistas.length} citas`}${con}: ${vistas.slice(0, MAXIMO).map(una).join("; ")}.${sobran > 0 ? ` Y ${sobran} más, que están en Citas.` : ""}${aparte}`;
}
