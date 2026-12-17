/*
 * Traduce lo que la app de Android leyó del auto con el ELM327 (respuestas OBD2 y UDS en texto)
 * a códigos, datos en vivo y la lista de módulos de la red.
 * Solo interpreta respuestas: los comandos son una lista fija de lectura dentro de la app.
 */
import { normalizar } from "@/lib/texto";
import type { CodigoLeido, EstadoCodigo, LecturaEscaner, ParametroLeido } from "@/lib/escaner";

export interface ModuloLeido {
  /** Dirección en la red, por ejemplo «7E0». */
  direccion: string;
  nombre: string;
  /** El nombre salió de una tabla por marca, no del propio módulo. */
  probable: boolean;
  /** Número de pieza o versión, si el módulo lo dice. */
  pieza: string;
  fallas: number;
  /** El módulo no dejó leer sus fallas (contestó, pero no a esa pregunta). */
  sinLectura: boolean;
}

export interface RedLeida {
  protocolo: string;
  nombreRed: string;
  bateria: string;
  adaptador: string;
  /** Se buscaron todos los módulos (solo en redes CAN de 11 bits). */
  buscoModulos: boolean;
  modulos: ModuloLeido[];
  /** Si se pidió borrar los códigos del motor: si el auto lo aceptó y qué códigos había antes. */
  borrado?: { aceptado: boolean; antes: string[]; volvieron: string[] };
}

export interface LecturaObd {
  lectura: LecturaEscaner;
  red: RedLeida;
  /** El auto no contestó (contacto apagado, adaptador mal enchufado…). */
  sinRespuesta: boolean;
}

interface Par { c: string; r: string }
interface ModuloCrudo { id: string; presente?: string; nombre?: string; pieza?: string; dtc?: string; dtc_kwp?: string }
interface Crudo { v?: number; elm?: string; bateria?: string; protocolo?: string; obd?: Par[]; sin_respuesta?: boolean; modulos?: ModuloCrudo[]; borrado?: boolean; despues?: Par[] }

const PROTOCOLOS: Record<string, string> = {
  "1": "SAE J1850 PWM",
  "2": "SAE J1850 VPW",
  "3": "ISO 9141-2 (línea K)",
  "4": "ISO 14230 KWP2000 (línea K)",
  "5": "ISO 14230 KWP2000 rápido (línea K)",
  "6": "CAN 11 bits, 500 kbps",
  "7": "CAN 29 bits, 500 kbps",
  "8": "CAN 11 bits, 250 kbps",
  "9": "CAN 29 bits, 250 kbps",
};

/** «A6» (automático, protocolo 6) → «6». */
export function numeroProtocolo(t: string): string {
  const s = t.trim().toUpperCase().replace(/[^0-9A-C]/g, "");
  return s.length === 2 && s[0] === "A" ? s[1] : s.slice(-1);
}
export const esCan = (p: string) => ["6", "7", "8", "9"].includes(p);

export interface Trama { ecu: string; datos: number[] }

/** Separa la respuesta del ELM327 (con encabezados, ATH1) en mensajes por módulo, juntando los de varias tramas (ISO-TP). */
export function tramas(respuesta: string, protocolo: string): Trama[] {
  const salida: Trama[] = [];
  const largos = new Map<string, { datos: number[]; largo: number }>();
  const can = esCan(protocolo);
  const ext = protocolo === "7" || protocolo === "9";
  for (const linea of respuesta.toUpperCase().split(/[\r\n]+/)) {
    const t = linea.trim().split(/\s+/).filter(Boolean);
    if (t.length < 2 || !t.every((x) => /^[0-9A-F]{2,3}$/.test(x))) continue;
    if (can) {
      let ecu: string;
      let resto: string[];
      if (t[0].length === 3) [ecu, resto] = [t[0], t.slice(1)];
      else if (ext && t.length > 4) [ecu, resto] = [t.slice(0, 4).join(""), t.slice(4)];
      else continue;
      const b = resto.map((x) => parseInt(x, 16));
      if (!b.length) continue;
      const tipo = b[0] >> 4;
      if (tipo === 0) salida.push({ ecu, datos: b.slice(1, 1 + (b[0] & 0xf)) });
      else if (tipo === 1 && b.length > 1) largos.set(ecu, { datos: b.slice(2), largo: ((b[0] & 0xf) << 8) | b[1] });
      else if (tipo === 2) {
        const p = largos.get(ecu);
        if (!p) continue;
        p.datos.push(...b.slice(1));
        if (p.datos.length >= p.largo) {
          salida.push({ ecu, datos: p.datos.slice(0, p.largo) });
          largos.delete(ecu);
        }
      }
    } else {
      if (t.length < 5) continue;
      const b = t.map((x) => parseInt(x, 16));
      salida.push({ ecu: t[2], datos: b.slice(3, -1) });
    }
  }
  // Si el mensaje largo quedó cortado, igual se usa lo que llegó.
  for (const [ecu, p] of largos) salida.push({ ecu, datos: p.datos });
  return salida;
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

/** Dos bytes de un código de falla → «P0137». */
export function codigoDe(a: number, b: number): string {
  return `${"PCBU"[a >> 6]}${(a >> 4) & 3}${(a & 0xf).toString(16).toUpperCase()}${hex2(b)}`;
}

/** Códigos del modo 03, 07 o 0A. */
export function codigosObd(respuesta: string, protocolo: string, servicio: number): { codigo: string; ecu: string }[] {
  const salida: { codigo: string; ecu: string }[] = [];
  for (const t of tramas(respuesta, protocolo)) {
    if (t.datos[0] !== servicio + 0x40) continue;
    const d = t.datos.slice(esCan(protocolo) ? 2 : 1);
    for (let i = 0; i + 1 < d.length; i += 2) if (d[i] || d[i + 1]) salida.push({ codigo: codigoDe(d[i], d[i + 1]), ecu: t.ecu });
  }
  return salida;
}

/** Códigos de un módulo leídos con UDS (19 02) o KWP2000 (18). */
export function codigosModulo(dtc: string, kwp: string, protocolo: string): { codigo: string; estado: EstadoCodigo }[] {
  const salida: { codigo: string; estado: EstadoCodigo }[] = [];
  for (const t of tramas(dtc, protocolo)) {
    if (t.datos[0] !== 0x59 || t.datos[1] !== 0x02) continue;
    for (let i = 3; i + 3 < t.datos.length; i += 4) {
      const [a, b, sub, st] = t.datos.slice(i, i + 4);
      if (!(st & 0x2d) || (!a && !b)) continue;
      const estado: EstadoCodigo = st & 0x01 ? "actual" : st & 0x04 ? "pendiente" : "historial";
      salida.push({ codigo: codigoDe(a, b) + (sub ? `-${hex2(sub)}` : ""), estado });
    }
  }
  for (const t of tramas(kwp, protocolo)) {
    if (t.datos[0] !== 0x58) continue;
    for (let i = 2; i + 2 < t.datos.length; i += 3) {
      const [a, b, st] = t.datos.slice(i, i + 3);
      if (!a && !b) continue;
      salida.push({ codigo: codigoDe(a, b), estado: (st & 0x60) === 0x60 ? "actual" : "historial" });
    }
  }
  return salida;
}

/** Texto ASCII de una respuesta «62 F1 97 …» (leer dato por identificador). */
export function textoUds(respuesta: string, protocolo: string, did: number): string {
  for (const t of tramas(respuesta, protocolo)) {
    if (t.datos[0] === 0x62 && t.datos[1] === did >> 8 && t.datos[2] === (did & 0xff)) {
      return String.fromCharCode(...t.datos.slice(3).filter((c) => c >= 0x20 && c < 0x7f)).trim();
    }
  }
  return "";
}

type Formula = (a: number, b: number) => number;
const PIDS: Record<number, { nombre: string; unidad: string; f: Formula; decimales?: number }> = {
  0x04: { nombre: "Carga calculada del motor", unidad: "%", f: (a) => (a * 100) / 255 },
  0x05: { nombre: "Temperatura del refrigerante", unidad: "°C", f: (a) => a - 40 },
  0x06: { nombre: "Ajuste de combustible a corto plazo banco 1", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x07: { nombre: "Ajuste de combustible a largo plazo banco 1", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x08: { nombre: "Ajuste de combustible a corto plazo banco 2", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x09: { nombre: "Ajuste de combustible a largo plazo banco 2", unidad: "%", f: (a) => ((a - 128) * 100) / 128, decimales: 1 },
  0x0b: { nombre: "Presión absoluta del múltiple (MAP)", unidad: "kPa", f: (a) => a },
  0x0c: { nombre: "RPM del motor", unidad: "rpm", f: (a, b) => (a * 256 + b) / 4 },
  0x0d: { nombre: "Velocidad del vehículo", unidad: "km/h", f: (a) => a },
  0x0e: { nombre: "Avance del encendido", unidad: "°", f: (a) => a / 2 - 64, decimales: 1 },
  0x0f: { nombre: "Temperatura del aire de admisión", unidad: "°C", f: (a) => a - 40 },
  0x10: { nombre: "Flujo de aire (MAF)", unidad: "g/s", f: (a, b) => (a * 256 + b) / 100, decimales: 2 },
  0x11: { nombre: "Posición de la mariposa", unidad: "%", f: (a) => (a * 100) / 255 },
  0x14: { nombre: "Voltaje sensor O2 B1S1", unidad: "V", f: (a) => a / 200, decimales: 3 },
  0x15: { nombre: "Voltaje sensor O2 B1S2", unidad: "V", f: (a) => a / 200, decimales: 3 },
  0x1f: { nombre: "Tiempo desde el arranque", unidad: "s", f: (a, b) => a * 256 + b },
  0x21: { nombre: "Distancia con la luz de falla encendida", unidad: "km", f: (a, b) => a * 256 + b },
  0x2f: { nombre: "Nivel de combustible", unidad: "%", f: (a) => (a * 100) / 255 },
  0x33: { nombre: "Presión barométrica", unidad: "kPa", f: (a) => a },
  0x42: { nombre: "Voltaje del módulo de control", unidad: "V", f: (a, b) => (a * 256 + b) / 1000, decimales: 2 },
  0x46: { nombre: "Temperatura ambiente", unidad: "°C", f: (a) => a - 40 },
  0x5c: { nombre: "Temperatura del aceite", unidad: "°C", f: (a) => a - 40 },
};

const cifra = (n: number, decimales = 0) => String(Number(n.toFixed(decimales)));

/** El mensaje del motor (7E8 primero) que contesta a ese servicio y PID. */
function respuestaPid(trs: Trama[], servicio: number, pid: number): Trama | null {
  const buenas = trs.filter((t) => t.datos[0] === servicio + 0x40 && t.datos[1] === pid);
  return buenas.find((t) => t.ecu === "7E8" || t.ecu.endsWith("10")) ?? buenas[0] ?? null;
}

/** Nombres habituales por dirección CAN cuando el módulo no dice el suyo. Son probables, no seguros. */
const POR_MARCA: { marcas: RegExp; nombres: Record<string, string> }[] = [
  { marcas: /\b(?:ford|lincoln|mercury)\b/, nombres: { "726": "Carrocería (BCM)", "720": "Tablero (IPC)", "760": "Frenos ABS", "737": "Airbag (RCM)", "730": "Dirección asistida (PSCM)", "716": "Gateway (GWM)", "733": "Climatización (HVAC)", "7A7": "Asiento/puerta", "727": "Audio" } },
  { marcas: /\b(?:toyota|lexus)\b/, nombres: { "7B0": "Frenos ABS / VSC", "780": "Airbag", "7C0": "Tablero", "7A1": "Dirección asistida (EPS)", "7C4": "Aire acondicionado", "750": "Carrocería / gateway" } },
  { marcas: /\b(?:hyundai|kia)\b/, nombres: { "7D1": "Frenos ABS / ESC", "7D2": "Airbag", "7A0": "Carrocería (BCM)", "7C6": "Tablero", "7D4": "Dirección asistida (MDPS)", "7B3": "Aire acondicionado", "7A5": "Llave inteligente" } },
  { marcas: /\b(?:volkswagen|vw|audi|seat|skoda)\b/, nombres: { "710": "Gateway", "713": "Frenos ABS", "715": "Airbag", "70E": "Electrónica central (BCM)", "714": "Tablero", "712": "Dirección asistida" } },
];
const GENERALES: Record<string, string> = { "7E0": "Motor (PCM/ECM)", "7E1": "Transmisión (TCM)", "7E2": "Sistema híbrido", "7E8": "Motor (PCM/ECM)", "7E9": "Transmisión (TCM)" };

export function nombreModulo(direccion: string, marca: string): { nombre: string; probable: boolean } {
  const d = direccion.toUpperCase();
  if (GENERALES[d]) return { nombre: GENERALES[d], probable: false };
  const m = normalizar(marca);
  for (const g of POR_MARCA) if (g.marcas.test(m) && g.nombres[d]) return { nombre: g.nombres[d], probable: true };
  return { nombre: `Módulo ${d}`, probable: false };
}

function leerVin(trs: Trama[]): string {
  const partes = trs.filter((t) => t.datos[0] === 0x49 && t.datos[1] === 0x02);
  if (!partes.length) return "";
  const texto = partes.length === 1
    ? String.fromCharCode(...partes[0].datos.slice(3))
    : partes.sort((x, y) => x.datos[2] - y.datos[2]).map((t) => String.fromCharCode(...t.datos.slice(3))).join("");
  const vin = texto.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
  return vin.length >= 17 ? vin.slice(-17) : "";
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, max = 4000) => (typeof x === "string" ? x.slice(0, max) : "");

/** Lee el resultado que manda la app (#obd=… en base64url). null si no se entiende. */
export function leerResultadoElm(base64: string, marca = ""): LecturaObd | null {
  let crudo: Crudo;
  try {
    const b = base64.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(b + "=".repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0));
    const x: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!esObjeto(x)) return null;
    crudo = x as Crudo;
  } catch {
    return null;
  }
  const protocolo = numeroProtocolo(texto(crudo.protocolo, 20));
  const pares = (Array.isArray(crudo.obd) ? crudo.obd : []).filter(esObjeto).map((p) => ({ c: texto(p.c, 10).toUpperCase(), r: texto(p.r) }));
  const de0 = (c: string) => pares.find((p) => p.c === c)?.r ?? "";
  // Si se borraron los códigos, lo que vale es la lectura de después.
  const despues = (Array.isArray(crudo.despues) ? crudo.despues : []).filter(esObjeto).map((p) => ({ c: texto(p.c, 10).toUpperCase(), r: texto(p.r) }));
  const seBorro = typeof crudo.borrado === "boolean";
  const de = (c: string) => (seBorro && despues.some((p) => p.c === c) ? despues.find((p) => p.c === c)!.r : de0(c));
  const antes = seBorro ? [...new Set([...codigosObd(de0("03"), protocolo, 0x03), ...codigosObd(de0("07"), protocolo, 0x07)].map((c) => c.codigo))] : [];
  const codigos: CodigoLeido[] = [];
  const parametros: ParametroLeido[] = [];
  const base = (c: string) => c.slice(0, 5);
  const agregar = (codigo: string, estado: EstadoCodigo, modulo: string) => {
    const igual = codigos.find((c) => base(c.codigo) === base(codigo) && c.modulo === modulo);
    if (!igual) codigos.push({ codigo, descripcion: "", modulo, estado });
    // El mismo código leído por OBD2 y por el módulo: se queda el que trae el subtipo y el estado más grave.
    else {
      if (codigo.length > igual.codigo.length) igual.codigo = codigo;
      if (estado === "actual") igual.estado = "actual";
    }
  };

  // Los módulos encontrados, con su nombre.
  const crudos = (Array.isArray(crudo.modulos) ? crudo.modulos : []).filter(esObjeto).slice(0, 60)
    .map((m) => ({ m, direccion: texto(m.id, 8).toUpperCase() }))
    .filter(({ direccion }) => /^[0-9A-F]{3}$/.test(direccion))
    .map(({ m, direccion }) => {
      const propio = textoUds(texto(m.nombre), protocolo, 0xf197);
      return { m, direccion, ...(propio ? { nombre: propio, probable: false } : nombreModulo(direccion, marca)) };
    });

  // Motor por OBD2: códigos guardados, pendientes y permanentes. Es el mismo computador que el módulo 7E0 (o 7E1).
  const nombreEcu = (ecu: string) => {
    const transmision = ecu === "7E9" || ecu.endsWith("18");
    return crudos.find((x) => x.direccion === (transmision ? "7E1" : "7E0"))?.nombre ?? (transmision ? "Transmisión (OBD2)" : "Motor (OBD2)");
  };
  for (const { codigo, ecu } of codigosObd(de("03"), protocolo, 0x03)) agregar(codigo, "actual", nombreEcu(ecu));
  for (const { codigo, ecu } of codigosObd(de("07"), protocolo, 0x07)) agregar(codigo, "pendiente", nombreEcu(ecu));
  for (const { codigo, ecu } of codigosObd(de("0A"), protocolo, 0x0a)) agregar(codigo, "historial", nombreEcu(ecu));

  const trs = [...despues.filter((p) => p.c === "0101"), ...pares.filter((p) => p.c.startsWith("01"))].flatMap((p) => tramas(p.r, protocolo));
  const estado = respuestaPid(trs, 0x01, 0x01);
  if (estado && estado.datos.length > 2) {
    const a = estado.datos[2];
    parametros.push({ nombre: "Luz de falla (MIL)", valor: a & 0x80 ? "Encendida" : "Apagada", unidad: "", modulo: "Motor (OBD2)" });
    parametros.push({ nombre: "Códigos que informa el motor", valor: String(a & 0x7f), unidad: "", modulo: "Motor (OBD2)" });
  }
  for (const [pid, p] of Object.entries(PIDS)) {
    const t = respuestaPid(trs, 0x01, Number(pid));
    if (!t || t.datos.length < 3) continue;
    parametros.push({ nombre: p.nombre, valor: cifra(p.f(t.datos[2], t.datos[3] ?? 0), p.decimales), unidad: p.unidad, modulo: "Motor (OBD2)" });
  }
  const bateria = texto(crudo.bateria, 20).match(/\d+(?:\.\d+)?/)?.[0] ?? "";
  if (bateria) parametros.push({ nombre: "Voltaje de batería (en el conector)", valor: bateria, unidad: "V", modulo: "Adaptador" });

  // Cuadro congelado: cómo estaba el motor cuando se guardó la falla.
  const congelado = pares.filter((p) => p.c.startsWith("02")).flatMap((p) => tramas(p.r, protocolo));
  const causante = respuestaPid(congelado, 0x02, 0x02);
  if (causante && causante.datos.length > 4 && (causante.datos[3] || causante.datos[4])) {
    parametros.push({ nombre: "Cuadro congelado: código que lo guardó", valor: codigoDe(causante.datos[3], causante.datos[4]), unidad: "", modulo: "Cuadro congelado" });
  }
  for (const [pid, p] of Object.entries(PIDS)) {
    const t = respuestaPid(congelado, 0x02, Number(pid));
    if (!t || t.datos.length < 4) continue;
    parametros.push({ nombre: `Cuadro congelado: ${p.nombre}`, valor: cifra(p.f(t.datos[3], t.datos[4] ?? 0), p.decimales), unidad: p.unidad, modulo: "Cuadro congelado" });
  }

  // Red: los módulos que contestaron.
  const modulos: ModuloLeido[] = [];
  for (const { m, direccion, nombre, probable } of crudos) {
    const fallas = codigosModulo(texto(m.dtc), texto(m.dtc_kwp), protocolo);
    const sinLectura = !tramas(texto(m.dtc), protocolo).some((t) => t.datos[0] === 0x59) && !tramas(texto(m.dtc_kwp), protocolo).some((t) => t.datos[0] === 0x58);
    for (const f of fallas) agregar(f.codigo, f.estado, nombre);
    modulos.push({ direccion, nombre, probable, pieza: textoUds(texto(m.pieza), protocolo, 0xf187), fallas: 0, sinLectura });
  }
  for (const m of modulos) m.fallas = codigos.filter((c) => c.modulo === m.nombre).length;
  // Sin búsqueda de módulos, igual se muestran los que contestaron por OBD2.
  if (!modulos.length) {
    const ecus = [...new Set(tramas(de("0100"), protocolo).filter((t) => t.datos[0] === 0x41).map((t) => t.ecu))];
    for (const ecu of ecus) {
      const nombre = nombreEcu(ecu);
      modulos.push({ direccion: ecu, nombre, probable: false, pieza: "", fallas: codigos.filter((c) => c.modulo === nombre).length, sinLectura: false });
    }
  }

  const vin = leerVin(tramas(de("0902"), protocolo));
  return {
    lectura: { vehiculo: { marca: "", modelo: "", anio: "", vin, km: "" }, codigos: codigos.slice(0, 40), parametros: parametros.slice(0, 80) },
    red: {
      protocolo,
      nombreRed: PROTOCOLOS[protocolo] ?? "Desconocida",
      bateria,
      adaptador: texto(crudo.elm, 60).replace(/[\r\n>]+/g, " ").trim(),
      buscoModulos: Array.isArray(crudo.modulos),
      modulos,
      ...(seBorro && { borrado: { aceptado: crudo.borrado === true, antes, volvieron: [...new Set([...codigosObd(de("03"), protocolo, 0x03), ...codigosObd(de("07"), protocolo, 0x07)].map((c) => c.codigo))] } }),
    },
    sinRespuesta: crudo.sin_respuesta === true,
  };
}

/** Lo mismo, desde la dirección: «#obd=…». */
export function resultadoEnDireccion(hash: string): string | null {
  const m = /^#obd=([A-Za-z0-9_-]{4,400000})$/.exec(hash);
  return m ? m[1] : null;
}
