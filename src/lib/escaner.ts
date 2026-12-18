import { leerDisposicion, leerPieza, type Disposicion, type IdPieza } from "./dibujo";
import type { RedLeida, SerieVivo } from "@/lib/obd";
import { direccionSegura, MAX_FUENTES, type Fuente } from "./fuentes";
import { fechaCorta, normalizar } from "./texto";
import type { Escaneo, Orden, Trabajo, Vehiculo } from "./tipos";
import { leerZona, type Zona } from "./zonas";

/*
 * Escáner automotriz: lo que se lee del informe del escáner (ThinkDiag u otro) y su análisis.
 * La IA lee el informe y analiza, pero nada de lo que entrega se usa sin validarlo aquí.
 */

export const MAX_CODIGOS = 40;
export const MAX_PARAMETROS = 400;
/** Texto del PDF que se envía a la IA. */
export const MAX_TEXTO_INFORME = 30_000;
export const MAX_CAPTURAS = 8;

export const ESTADOS_CODIGO = ["actual", "historial", "pendiente"] as const;
export type EstadoCodigo = (typeof ESTADOS_CODIGO)[number];
export const NOMBRE_ESTADO_CODIGO: Record<EstadoCodigo, string> = { actual: "Actual", historial: "Historial", pendiente: "Pendiente" };

export interface CodigoLeido {
  /** «P0301», o «B1A2F-13» si el escáner da el subtipo. */
  codigo: string;
  /** Lo que dice el escáner, en español. */
  descripcion: string;
  /** Motor, ABS, Airbag… */
  modulo: string;
  estado: EstadoCodigo | "";
}

export interface ParametroLeido {
  nombre: string;
  valor: string;
  unidad: string;
  modulo: string;
}

export interface VehiculoInforme {
  marca: string;
  modelo: string;
  anio: string;
  vin: string;
  km: string;
}

export interface LecturaEscaner {
  vehiculo: VehiculoInforme;
  codigos: CodigoLeido[];
  parametros: ParametroLeido[];
  /** Solo si se leyó directo con el ELM327: la red y sus módulos. */
  red?: RedLeida;
  /** La grabación de datos en vivo del ELM327 (no se guarda: solo para verla y para el análisis). */
  vivo?: SerieVivo[];
}

export const ORIGENES = ["base", "guia", "internet", "general"] as const;
export type Origen = (typeof ORIGENES)[number];
export const NOMBRE_ORIGEN: Record<Origen, string> = {
  base: "Base de códigos",
  guia: "Tus guías y campañas",
  internet: "Internet",
  general: "Conocimiento general",
};

export interface CausaProbable {
  causa: string;
  por_que: string;
  revisar: string;
  /** Dónde está la pieza en el vehículo. Los análisis antiguos no la traen. */
  ubicacion?: string;
  /** Un ejemplo de lo que se verá al comprobarlo. */
  ejemplo?: string;
  /** La zona del vehículo donde está la pieza. */
  zona?: Zona;
  /** Solo en la respuesta de la IA: el número de la ubicación del taller que corresponde a esta causa. */
  taller?: number;
  /** La ubicación de pieza (guía) del taller para esta causa. */
  ubicacion_guia?: string;
  /** La pieza que se marca en el dibujo. */
  componente?: IdPieza;
  /** El nombre corto para el globo del dibujo: «Sonda B1S2». */
  pieza?: string;
  /** Qué tan segura es la ubicación. */
  certeza?: CertezaUbicacion;
  probabilidad?: Probabilidad;
  origen: Origen;
}

/** Dónde está la pieza en la que se trabaja: en una causa o en un paso. */
export interface UbicacionIA {
  ubicacion?: string;
  zona?: Zona;
  componente?: IdPieza;
  pieza?: string;
  certeza?: CertezaUbicacion;
  /** Solo en la respuesta de la IA: el número de la ubicación del taller. */
  taller?: number;
  /** La ubicación de pieza (guía) del taller. */
  ubicacion_guia?: string;
}

/** Un paso del diagnóstico, explicado para hacerlo en el taller. */
export interface PasoDetalle extends UbicacionIA {
  /** Qué hacer: «Medir alimentación y masa en el conector del BCM». */
  accion: string;
  /** Con qué: multímetro, escáner, lámpara de prueba… */
  herramienta?: string;
  /** Qué dato del informe mirar y su referencia. */
  dato?: string;
  /** Cómo hacerlo, en pasos cortos. */
  como: string[];
  si_bien?: string;
  si_mal?: string;
  /** Los cables del conector donde se mide: qué hace cada uno, y su color y pin si se saben. */
  cables?: Cable[];
  /** Qué buscar en Google para ver el diagrama, la ubicación o un video de este paso. */
  buscar?: string[];
}

/** Un cable del conector: lo que hace siempre se sabe; el color y el pin, solo a veces. */
export interface Cable {
  /** Qué hace: alimentación de batería, masa, referencia, señal, CAN-H… */
  cable: string;
  conector?: string;
  pin?: string;
  color?: string;
  /** Qué debería marcar al medirlo. */
  espera?: string;
  /** El color y el pin son los conocidos para este modelo (si no, hay que confirmarlos en el diagrama). */
  seguro: boolean;
}

/** Los enlaces para buscar algo en Google (páginas e imágenes) y en YouTube. */
export function enlacesBusqueda(consulta: string): { google: string; imagenes: string; videos: string } {
  const q = encodeURIComponent(consulta.replace(/\s+/g, " ").trim().slice(0, 140));
  return {
    google: `https://www.google.com/search?q=${q}`,
    imagenes: `https://www.google.com/search?tbm=isch&q=${q}`,
    videos: `https://www.youtube.com/results?search_query=${q}`,
  };
}

/** Si la IA no propuso búsquedas para un paso, se arman con el vehículo y la pieza. */
export function busquedasDelPaso(p: PasoDetalle, vehiculo: string): string[] {
  if (p.buscar?.length) return p.buscar;
  const pieza = p.pieza || "";
  if (!pieza || !vehiculo.trim()) return [];
  return [
    `${vehiculo} ${pieza} ubicación`,
    ...(p.cables?.length ? [`${vehiculo} ${pieza} diagrama eléctrico colores de cables conector`] : []),
  ];
}

export const CERTEZAS = ["confirmada", "habitual", "no_segura"] as const;
export type CertezaUbicacion = (typeof CERTEZAS)[number];
export const NOMBRE_CERTEZA_IA: Record<CertezaUbicacion, string> = {
  confirmada: "Confirmada (por el taller o por internet para este modelo)",
  habitual: "Ubicación habitual en este tipo de vehículo",
  no_segura: "No estoy seguro para este modelo",
};
export const PROBABILIDADES = ["alta", "media", "baja"] as const;
export type Probabilidad = (typeof PROBABILIDADES)[number];
const leerCerteza = (x: unknown): CertezaUbicacion | null =>
  (CERTEZAS as readonly unknown[]).includes(x) ? (x as CertezaUbicacion) : CERTEZAS.find((c) => NOMBRE_CERTEZA_IA[c] === x) ?? null;
const leerProbabilidad = (x: unknown): Probabilidad | null => {
  const t = typeof x === "string" ? x.toLowerCase().trim() : "";
  return (PROBABILIDADES as readonly string[]).includes(t) ? (t as Probabilidad) : null;
};

/** Una ubicación de pieza confirmada por el taller, para la IA. */
export interface UbicacionTaller {
  pieza: string;
  zona: string;
  detalle: string;
}

export const MAX_UBICACIONES = 15;

export interface AnalisisEscaner {
  resumen: string;
  causas: CausaProbable[];
  pasos: string[];
  ojo: string[];
  /** Solo las páginas que se abrieron. */
  fuentes: Fuente[];
  /** La primera prueba que conviene hacer, en una frase. */
  empezar?: string;
  /** Los pasos con todo su detalle. `pasos` lleva solo lo que hay que hacer (los análisis antiguos traen solo eso). */
  detalle?: PasoDetalle[];
  /** Cómo va el motor: cambia el dibujo del vano. */
  disposicion?: Disposicion;
  /** Cómo funciona el sistema o circuito que falla en este vehículo. */
  sistema?: string;
  /** Lo que dicen los datos en vivo leídos juntos (por ejemplo: ajustes altos y sonda baja = mezcla pobre). */
  datos_clave?: string[];
  /** Qué buscar en internet para este caso: diagramas, boletines, fallas conocidas. */
  buscar?: string[];
  /** Qué IA lo hizo. Los análisis antiguos no lo traen (fueron de Groq). */
  motor?: "chatgpt" | "groq";
}

/** Lo que se envía para analizar. No lleva patente, VIN ni datos del cliente. */
export interface PeticionAnalisis {
  vehiculo: { marca: string; modelo: string; anio: string; motor: string; combustible: string; km: string };
  codigos: (CodigoLeido & { base: string })[];
  parametros: ParametroLeido[];
  /** Lo que ya revisó la app en los parámetros. */
  revisiones: string[];
  /** Escaneos anteriores del mismo vehículo. */
  historial: string[];
  /** Trabajos recientes en el vehículo. */
  trabajos: string[];
  /** Ubicaciones de piezas que el taller ya confirmó en este modelo. */
  ubicaciones: UbicacionTaller[];
  /** Guías y campañas del taller que coinciden. */
  guias: string[];
  internet: boolean;
}

// --- Validar ---

type Objeto = Record<string, unknown>;
const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, max: number) =>
  typeof x === "number" && Number.isFinite(x) ? String(x).slice(0, max) : typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "";
const VACIO = /^(?:null|none|n\/a|na|-+|desconocid[oa]|no (?:disponible|aplica|se ve))$/i;
const campo = (x: unknown, max: number) => {
  const t = texto(x, max);
  return VACIO.test(t) ? "" : t;
};

/** «p0301», «P0301-00», «P0301:00» o «P 0301». Devuelve "" si no es un código de falla. */
export function codigoValido(x: unknown): string {
  const t = texto(x, 20).toUpperCase().replace(/\s+/g, "");
  const m = /^([PBCU][0-3][0-9A-F]{3})(?:[-:]?([0-9A-F]{2}))?$/.exec(t);
  return m ? (m[2] ? `${m[1]}-${m[2]}` : m[1]) : "";
}

/** El código sin el subtipo: «B1A2F-13» es «B1A2F». */
export const codigoBase = (codigo: string) => codigo.slice(0, 5);

export function leerLectura(x: unknown): LecturaEscaner | null {
  if (!esObjeto(x)) return null;
  const v = esObjeto(x.vehiculo) ? x.vehiculo : {};
  const anio = campo(v.anio, 10).match(/\b(19[5-9]\d|20\d\d)\b/)?.[1] ?? "";
  const vin = campo(v.vin, 20).toUpperCase().replace(/\s+/g, "");
  const codigos: CodigoLeido[] = [];
  for (const c of (Array.isArray(x.codigos) ? x.codigos : []).filter(esObjeto)) {
    const codigo = codigoValido(c.codigo);
    if (!codigo || codigos.some((y) => y.codigo === codigo && normalizar(y.modulo) === normalizar(campo(c.modulo, 60)))) continue;
    const estado = normalizar(campo(c.estado, 20));
    codigos.push({
      codigo,
      descripcion: campo(c.descripcion, 200),
      modulo: campo(c.modulo, 60),
      estado: (ESTADOS_CODIGO as readonly string[]).includes(estado) ? (estado as EstadoCodigo) : "",
    });
  }
  const parametros: ParametroLeido[] = [];
  for (const p of (Array.isArray(x.parametros) ? x.parametros : []).filter(esObjeto)) {
    const nombre = campo(p.nombre, 80);
    const valor = campo(p.valor, 40);
    if (!nombre || !valor) continue;
    parametros.push({ nombre, valor, unidad: campo(p.unidad, 15), modulo: campo(p.modulo, 60) });
  }
  return {
    vehiculo: {
      marca: campo(v.marca, 40),
      modelo: campo(v.modelo, 60),
      anio,
      vin: /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : "",
      km: campo(v.km, 12).replace(/\D/g, "").slice(0, 7),
    },
    codigos: codigos.slice(0, MAX_CODIGOS),
    parametros: parametros.slice(0, MAX_PARAMETROS),
  };
}

export const lecturaVacia = (): LecturaEscaner => ({ vehiculo: { marca: "", modelo: "", anio: "", vin: "", km: "" }, codigos: [], parametros: [] });

/** Junta lo leído en varias capturas o páginas. Lo primero que se leyó manda. */
export function juntarLecturas(a: LecturaEscaner, b: LecturaEscaner): LecturaEscaner {
  const vehiculo = { ...a.vehiculo };
  for (const k of Object.keys(vehiculo) as (keyof VehiculoInforme)[]) vehiculo[k] ||= b.vehiculo[k];
  const codigos = [...a.codigos];
  for (const c of b.codigos) {
    const previo = codigos.find((y) => y.codigo === c.codigo && (!y.modulo || !c.modulo || normalizar(y.modulo) === normalizar(c.modulo)));
    if (!previo) codigos.push(c);
    else Object.assign(previo, { descripcion: previo.descripcion || c.descripcion, modulo: previo.modulo || c.modulo, estado: previo.estado || c.estado });
  }
  const parametros = [...a.parametros];
  for (const p of b.parametros) if (!parametros.some((y) => normalizar(y.nombre) === normalizar(p.nombre) && normalizar(y.modulo) === normalizar(p.modulo))) parametros.push(p);
  const red = a.red ?? b.red;
  return { vehiculo, codigos: codigos.slice(0, MAX_CODIGOS), parametros: parametros.slice(0, MAX_PARAMETROS), ...(red && { red }) };
}

/**
 * En un PDF con texto se puede comprobar lo que leyó la IA:
 * se quitan los códigos que no aparecen en el texto y se agregan los que se le pasaron.
 */
export function comprobarConTexto(lectura: LecturaEscaner, textoInforme: string): LecturaEscaner {
  const enTexto = new Set<string>();
  for (const m of textoInforme.toUpperCase().matchAll(/\b([PBCU][0-3][0-9A-F]{3})(?:[-:]?([0-9A-F]{2}))?\b/g)) enTexto.add(m[1]);
  const codigos = lectura.codigos.filter((c) => enTexto.has(codigoBase(c.codigo)));
  for (const c of enTexto) if (!codigos.some((y) => codigoBase(y.codigo) === c)) codigos.push({ codigo: c, descripcion: "", modulo: "", estado: "" });
  return { ...lectura, codigos: codigos.slice(0, MAX_CODIGOS) };
}

// --- Revisar los parámetros con reglas conocidas ---

export interface Revision {
  nombre: string;
  valor: string;
  aviso: string;
}

/** «12,4», «-15.6 %» o «1.234,5». */
export function numeroDe(valor: string): number | null {
  const m = valor.replace(/\s+/g, "").match(/^[+-]?\d+(?:[.,]\d+)*/);
  if (!m) return null;
  let n = m[0];
  if (/^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(n)) n = n.replace(/\./g, "").replace(",", ".");
  else n = n.replace(",", ".");
  const numero = Number(n);
  return Number.isFinite(numero) ? numero : null;
}

export const AJUSTE_LARGO = /(?:ajuste|correccion|trim|compensacion)\b.*\b(?:largo|long)|\bltft\b|long term fuel/;
export const TEMP_REFRIGERANTE = /(?:temperatura|temp)\b.*\b(?:refrigerante|motor|agua)|\bect\b|coolant/;
/** El voltaje de la batería o del sistema. No el de un sensor, que normalmente es bajo. */
export const VOLTAJE = /\b(?:bateria|battery|alimentacion|sistema|system|modulo|module|ecu|ecm|pcm|supply|control)\b/;
export const SENSOR_VOLTAJE = /\b(?:sensor|o2|oxigeno|oxygen|lambda|pedal|acelerador|mariposa|tps|map|maf|referencia)\b/;

/**
 * Reglas generales que valen para casi todos los motores. Avisan para revisar, no diagnostican.
 * Solo se usan cuando la unidad coincide, para no confundir un valor.
 */
export function revisarParametros(parametros: ParametroLeido[]): Revision[] {
  const avisos: Revision[] = [];
  for (const p of parametros) {
    const nombre = normalizar(p.nombre);
    const unidad = normalizar(`${p.unidad} ${p.valor}`);
    const n = numeroDe(p.valor);
    if (n === null) continue;
    const valor = `${p.valor}${p.unidad && !p.valor.includes(p.unidad) ? ` ${p.unidad}` : ""}`;
    if (AJUSTE_LARGO.test(nombre) && unidad.includes("%")) {
      if (n > 10) avisos.push({ nombre: p.nombre, valor, aviso: "El motor está agregando más de 10 % de combustible: la mezcla está pobre. Revisar tomas de aire, presión de combustible, inyectores y sensor de flujo de aire." });
      else if (n < -10) avisos.push({ nombre: p.nombre, valor, aviso: "El motor está quitando más de 10 % de combustible: la mezcla está rica. Revisar inyectores que goteen, presión de combustible alta, sensor de oxígeno y aceite con combustible." });
    } else if (TEMP_REFRIGERANTE.test(nombre) && /°?\s*c\b|℃/.test(unidad)) {
      if (n > 110) avisos.push({ nombre: p.nombre, valor, aviso: "Temperatura del motor muy alta. Revisar nivel de refrigerante, electroventilador, termostato y bomba de agua antes de seguir usándolo." });
    } else if (VOLTAJE.test(nombre) && !SENSOR_VOLTAJE.test(nombre) && /\bv\b|volt/.test(unidad)) {
      if (n > 0 && n < 12) avisos.push({ nombre: p.nombre, valor, aviso: "Voltaje bajo. Un voltaje bajo provoca códigos falsos en varios módulos: revisar batería, alternador y masas antes que lo demás." });
      else if (n > 15) avisos.push({ nombre: p.nombre, valor, aviso: "Voltaje alto. Revisar el regulador del alternador: puede dañar módulos y la batería." });
    }
  }
  return avisos;
}

// --- Comparar los datos en vivo con valores de referencia ---

export type EstadoDato = "bien" | "revisar" | "dato";

export interface Comparacion {
  nombre: string;
  valor: string;
  /** El valor de referencia, en palabras. */
  normal: string;
  /** "dato": hay referencia, pero un solo valor no basta para juzgarlo. */
  estado: EstadoDato;
  /** El rango normal en números, para dibujarlo en la gráfica. */
  limites?: [number, number];
}

/** Pruebas y valores de referencia generales que la IA puede usar en sus ejemplos. */
export const REFERENCIAS_GENERALES = [
  "Batería en reposo: 12,4 a 12,8 V. Con el motor encendido: 13,2 a 14,8 V.",
  "Motor caliente: refrigerante entre 85 y 105 °C.",
  "Ajustes de combustible, corto y largo: entre -10 y 10 %.",
  "Ralentí con motor caliente: 600 a 1000 rpm. Prueba de sondas: mantener 2500 rpm.",
  "Sonda antes del catalizador (sensor 1, bencina): oscila entre 0,1 y 0,9 V.",
  "Sonda después del catalizador (sensor 2, bencina): más estable, entre 0,5 y 0,8 V.",
  "Presión del múltiple (MAP) en ralentí, bencina: 25 a 45 kPa.",
];

export const RPM = /\b(?:rpm|revoluciones|regimen|velocidad del motor|engine speed)\b/;
export const AJUSTE_CORTO = /(?:ajuste|correccion|trim|compensacion)\b.*\b(?:corto|short)|\bstft\b|short term fuel/;
export const MAP = /\bmap\b|presion absoluta|manifold absolute|presion del (?:colector|multiple)|presion de admision/;
export const SONDA = /\b(?:o2|oxigeno|oxygen|lambda|ho2s|sonda)\b/;
export const MAF = /\bmaf\b|flujo de aire|mass air ?flow|caudal de aire/;
export const CARGA = /carga (?:calculada|del motor)|engine load|calculated load/;
export const MARIPOSA = /posicion de la mariposa|throttle position|\btps\b/;
const AIRE_ADMISION = /aire de admision|intake air temp|\biat\b/;
const AVANCE = /avance del encendido|timing advance|ignition timing/;
export const SONDA_DESPUES = /\bs2\b|sensor 2|b\d\s*s2|\bdownstream\b|despues/;
export const SONDA_ANTES = /\bs1\b|sensor 1|b\d\s*s1|\bupstream\b|antes/;

const enRango = (n: number, min: number, max: number): EstadoDato => (n >= min && n <= max ? "bien" : "revisar");

/**
 * Compara cada dato en vivo con valores de referencia generales.
 * Son referencias para orientar, no las del fabricante. Solo se compara si la unidad coincide.
 */
export function compararParametros(parametros: ParametroLeido[], combustible = ""): Comparacion[] {
  const diesel = /diesel|petroleo/.test(normalizar(combustible));
  const rpmLeidas = parametros.map((p) => (RPM.test(normalizar(p.nombre)) ? numeroDe(p.valor) : null)).find((n) => n !== null) ?? null;
  const ralenti = rpmLeidas !== null && rpmLeidas > 400 && rpmLeidas <= 1100;
  const filas: Comparacion[] = [];
  for (const p of parametros) {
    const nombre = normalizar(p.nombre);
    const unidad = normalizar(`${p.unidad} ${p.valor}`);
    const n = numeroDe(p.valor);
    if (n === null) continue;
    const valor = `${p.valor}${p.unidad && !p.valor.includes(p.unidad) ? ` ${p.unidad}` : ""}`;
    const fila = (normal: string, estado: EstadoDato, limites?: [number, number]) => filas.push({ nombre: p.nombre, valor, normal, estado, ...(limites && { limites }) });
    if (AJUSTE_LARGO.test(nombre) && unidad.includes("%")) fila("Entre -10 y 10 %", enRango(n, -10, 10), [-10, 10]);
    else if (AJUSTE_CORTO.test(nombre) && unidad.includes("%")) fila("Entre -10 y 10 %, cambiando", enRango(n, -10, 10), [-10, 10]);
    else if (TEMP_REFRIGERANTE.test(nombre) && /°?\s*c\b|℃/.test(unidad)) fila("85 a 105 °C con el motor caliente", enRango(n, 85, 105), [85, 105]);
    else if (VOLTAJE.test(nombre) && !SENSOR_VOLTAJE.test(nombre) && /\bv\b|volt/.test(unidad)) {
      if (rpmLeidas !== null && rpmLeidas > 400) fila("13,2 a 14,8 V con el motor encendido", enRango(n, 13.2, 14.8), [13.2, 14.8]);
      else if (rpmLeidas !== null && rpmLeidas < 100) fila("12,4 a 12,8 V con el motor apagado", enRango(n, 12.4, 12.9), [12.4, 12.9]);
      else fila("12,4 a 12,8 V apagado; 13,2 a 14,8 V encendido", enRango(n, 12.4, 14.8), [12.4, 14.8]);
    } else if (RPM.test(nombre) && unidad.includes("rpm")) {
      // Solo se juzga si parece ralentí: a más vueltas estaban acelerando.
      if (n > 0 && n <= 1500) fila("600 a 1000 rpm en ralentí, con el motor caliente", enRango(n, 600, 1000), [600, 1000]);
    } else if (!diesel && SONDA.test(nombre) && /\bv\b|volt/.test(unidad)) {
      if (SONDA_DESPUES.test(nombre)) fila("Más estable, entre 0,5 y 0,8 V", n < 0.3 || n > 0.95 ? "revisar" : "bien", [0.5, 0.8]);
      else if (SONDA_ANTES.test(nombre)) fila("Debe oscilar entre 0,1 y 0,9 V: mirarla en vivo", n < 0 || n > 1.1 ? "revisar" : "dato", [0.1, 0.9]);
    } else if (!diesel && MAP.test(nombre) && unidad.includes("kpa") && rpmLeidas !== null && rpmLeidas > 0 && rpmLeidas <= 1000) {
      fila("25 a 45 kPa en ralentí", enRango(n, 25, 45), [25, 45]);
    } else if (MAF.test(nombre) && /g\/s/.test(unidad) && ralenti) {
      fila("2 a 7 g/s en ralentí (cerca de 1 g/s por litro de motor)", enRango(n, 1.5, 9), [1.5, 9]);
    } else if (CARGA.test(nombre) && unidad.includes("%") && ralenti) {
      fila("15 a 40 % en ralentí", enRango(n, 10, 45), [10, 45]);
    } else if (!diesel && MARIPOSA.test(nombre) && unidad.includes("%") && ralenti) {
      fila("Cerrada en ralentí: bajo 25 %", enRango(n, 0, 25), [0, 25]);
    } else if (AIRE_ADMISION.test(nombre) && /°?\s*c\b|℃/.test(unidad)) {
      fila("Parecida a la del ambiente (hasta unos 20 °C más con el motor caliente)", n < -30 || n > 70 ? "revisar" : "dato");
    } else if (!diesel && AVANCE.test(nombre) && ralenti) {
      fila("Unos 5 a 20° en ralentí", n < -5 || n > 30 ? "revisar" : "dato");
    }
  }
  return filas;
}

// --- Análisis de la IA ---

const lista = (x: unknown, max: number, largo: number) => (Array.isArray(x) ? x.map((t) => texto(t, largo)).filter((t) => t.length > 2).slice(0, max) : []);

/** «N/A», «No corresponde a una pieza»: es lo mismo que no decir nada. */
const sinNoAplica = (t: string) => (/^(?:n\/?a\b|no (?:corresponde|aplica)|ninguna?\b)/i.test(t) ? "" : t);

/** La ubicación y el ejemplo solo se guardan si traen algo. */
const conExtras = (c: CausaProbable, ubicacion: string, ejemplo: string): CausaProbable => ({ ...c, ...(ubicacion && { ubicacion }), ...(ejemplo && { ejemplo }) });

/** La ubicación que manda la IA, validada. Solo trae los campos que tienen algo. */
function leerUbicacionIA(c: Objeto): Omit<UbicacionIA, "ubicacion"> {
  const zona = leerZona(c.zona);
  const taller = typeof c.taller === "number" && Number.isInteger(c.taller) && c.taller >= 0 && c.taller < MAX_UBICACIONES ? c.taller : null;
  const guia = typeof c.ubicacion_guia === "string" && c.ubicacion_guia.length <= 64 ? c.ubicacion_guia : null;
  const componente = leerPieza(c.componente);
  const pieza = sinNoAplica(campo(c.pieza, 60));
  const certeza = leerCerteza(c.certeza);
  return {
    ...(zona && { zona }),
    ...(taller !== null && { taller }),
    ...(guia && { ubicacion_guia: guia }),
    ...(componente && { componente }),
    ...(pieza && { pieza }),
    ...(certeza && { certeza }),
  };
}

const MAX_PASOS = 10;
/** «Paso 3: …» o «3) …»: el número lo pone la pantalla. */
const sinNumero = (t: string) => t.replace(/^\s*(?:paso\s*)?\d+\s*[.):-]\s*/i, "");

const busquedas = (x: unknown, max: number) => lista(x, max, 140).map((t) => t.replace(/^["«]|["»]$/g, ""));

function leerCable(c: Objeto): Cable | null {
  const cable = campo(c.cable, 80);
  if (!cable) return null;
  const opcional = (clave: string, valor: string) => (valor && !/^(?:no s[eé]|desconocid|\?|-)/i.test(valor) ? { [clave]: valor } : {});
  return {
    cable,
    ...opcional("conector", sinNoAplica(campo(c.conector, 80))),
    ...opcional("pin", sinNoAplica(campo(c.pin, 20))),
    ...opcional("color", sinNoAplica(campo(c.color, 40))),
    ...opcional("espera", sinNoAplica(campo(c.espera, 160))),
    seguro: c.seguro === true || c.seguro === "si",
  };
}

function leerPasoDetalle(p: Objeto): PasoDetalle | null {
  const accion = texto(sinNumero(typeof p.accion === "string" ? p.accion : ""), 300);
  if (accion.length < 3) return null;
  const opcional = (clave: string, valor: string) => (valor ? { [clave]: valor } : {});
  return {
    accion,
    como: lista(p.como, 6, 300).map(sinNumero),
    ...opcional("herramienta", campo(p.herramienta, 120)),
    ...opcional("dato", sinNoAplica(campo(p.dato, 300))),
    ...opcional("si_bien", campo(p.si_bien, 300)),
    ...opcional("si_mal", campo(p.si_mal, 300)),
    ...opcional("ubicacion", sinNoAplica(campo(p.ubicacion, 300))),
    ...leerUbicacionIA(p),
    ...conLista("cables", (Array.isArray(p.cables) ? p.cables : []).filter(esObjeto).map(leerCable).filter((c): c is Cable => !!c).slice(0, 8)),
    ...conLista("buscar", busquedas(p.buscar, 3)),
  };
}
const conLista = <T,>(clave: string, l: T[]) => (l.length ? { [clave]: l } : {});

export function leerAnalisis(x: unknown): AnalisisEscaner | null {
  if (!esObjeto(x)) return null;
  const causas = (Array.isArray(x.causas) ? x.causas : []).filter(esObjeto).map((c) => {
    const probabilidad = leerProbabilidad(c.probabilidad);
    return {
      ...conExtras({
        causa: texto(c.causa, 160),
        por_que: texto(c.por_que, 300),
        revisar: texto(c.revisar, 600),
        origen: (ORIGENES as readonly string[]).includes(c.origen as string) ? (c.origen as Origen) : "general",
      }, sinNoAplica(texto(c.ubicacion, 300)), texto(c.ejemplo, 450)),
      ...leerUbicacionIA(c),
      ...(probabilidad && { probabilidad }),
    };
  }).filter((c) => c.causa).slice(0, 6);
  const fuentes = (Array.isArray(x.fuentes) ? x.fuentes : []).filter(esObjeto).flatMap((f) => {
    const url = direccionSegura(f.url);
    return url ? [{ titulo: texto(f.titulo, 120) || url, url }] : [];
  });
  const crudos = Array.isArray(x.pasos) ? x.pasos : [];
  // La IA manda los pasos con detalle; ya guardados, el detalle va aparte. Los antiguos traen solo el texto.
  const detalle = (Array.isArray(x.detalle) ? x.detalle : crudos).filter(esObjeto).map(leerPasoDetalle).filter((p): p is PasoDetalle => !!p).slice(0, MAX_PASOS);
  const pasos = detalle.length
    ? detalle.map((p) => p.accion)
    : crudos
      // A veces llegan todos los pasos en uno: «1. …; 2. …».
      .flatMap((p) => (typeof p === "string" ? p.split(/[;.]?\s+(?=\d{1,2}\s*[.)]\s)/) : []))
      .map((p) => texto(sinNumero(p), 500))
      .filter((p) => p.length > 2)
      .slice(0, MAX_PASOS);
  const analisis = { resumen: texto(x.resumen, 900), causas, pasos, ojo: lista(x.ojo, 3, 300), fuentes: fuentes.slice(0, MAX_FUENTES) };
  if (detalle.length) Object.assign(analisis, { detalle });
  const empezar = campo(x.empezar, 400);
  const disposicion = leerDisposicion(x.disposicion);
  if (empezar) Object.assign(analisis, { empezar });
  const sistema = campo(x.sistema, 900);
  if (sistema) Object.assign(analisis, { sistema });
  Object.assign(analisis, conLista("datos_clave", lista(x.datos_clave, 6, 400)), conLista("buscar", busquedas(x.buscar, 4)));
  if (disposicion) Object.assign(analisis, { disposicion });
  if (x.motor === "chatgpt" || x.motor === "groq") Object.assign(analisis, { motor: x.motor });
  return analisis.resumen || analisis.causas.length ? analisis : null;
}

/** Medidas que la IA no debe inventar: torques, presiones, voltajes, resistencias, tiempos… */
const MEDIDA = /\d+(?:[.,]\d+)?\s*(?:-|‑|a|–|—)?\s*(?:\d+(?:[.,]\d+)?\s*)?(?:n\s*·?\s*m|nm|psi|bar|kpa|mbar|v\b|volt\w*|(?:k|m|kilo|mega)?\s*(?:ohm\w*|Ω)|ma\b|amp\w*|mm\b|cm\b|pulgadas?\b|°\s*c|grados|ms\b|hz\b|g\/s|rpm|%|seg\w*|min\w*|horas?\b|km\b|kil[oó]metros)/gi;
/** «18», «18.0» y «18,0» son la misma cifra. */
const cifras = (t: string) => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => String(Number(n.replace(",", "."))));

/**
 * Quita las frases con medidas que no vienen en lo que se envió (los datos del escáner o las páginas).
 * Así una cifra inventada por la IA nunca llega a la pantalla.
 */
export function sinCifrasInventadas(analisis: AnalisisEscaner, respaldo: string): AnalisisEscaner {
  const vistas = new Set(cifras(respaldo));
  const limpiar = (t: string) =>
    // «ej.» no termina la frase: así no queda un «(ej.» suelto.
    t.split(/(?<=[.!?])(?<!\b(?:ej|aprox|p\. ej)\.)\s+/i).filter((f) => [...f.matchAll(MEDIDA)].every((m) => cifras(m[0]).every((n) => vistas.has(n)))).join(" ").trim();
  return {
    ...analisis,
    resumen: limpiar(analisis.resumen),
    ...(analisis.empezar !== undefined && { empezar: limpiar(analisis.empezar) }),
    causas: analisis.causas
      .map(({ ubicacion, ejemplo, ...c }) => conExtras({ ...c, causa: limpiar(c.causa), por_que: limpiar(c.por_que), revisar: limpiar(c.revisar) }, limpiar(ubicacion ?? ""), limpiar(ejemplo ?? "")))
      .filter((c) => c.causa),
    pasos: analisis.pasos.map(limpiar).filter(Boolean),
    ...(analisis.detalle && {
      detalle: analisis.detalle
        .map((p) => {
          const limpio: PasoDetalle = { ...p, accion: limpiar(p.accion), como: p.como.map(limpiar).filter(Boolean) };
          for (const k of ["herramienta", "dato", "si_bien", "si_mal", "ubicacion"] as const) {
            const t = p[k] === undefined ? undefined : limpiar(p[k]);
            if (t) limpio[k] = t;
            else delete limpio[k];
          }
          if (p.cables) limpio.cables = p.cables.map(({ espera, ...c }) => {
            const e = espera === undefined ? "" : limpiar(espera);
            return e ? { ...c, espera: e } : c;
          });
          return limpio;
        })
        .filter((p) => p.accion),
    }),
    ojo: analisis.ojo.map(limpiar).filter(Boolean),
    ...(analisis.sistema !== undefined && { sistema: limpiar(analisis.sistema) }),
    ...(analisis.datos_clave && { datos_clave: analisis.datos_clave.map(limpiar).filter(Boolean) }),
  };
}

export function leerPeticionAnalisis(x: unknown): PeticionAnalisis | null {
  if (!esObjeto(x) || !esObjeto(x.vehiculo) || !Array.isArray(x.codigos) || !Array.isArray(x.parametros) || typeof x.internet !== "boolean") return null;
  if (x.codigos.length > MAX_CODIGOS || x.parametros.length > MAX_PARAMETROS) return null;
  const lectura = leerLectura({ codigos: x.codigos, parametros: x.parametros });
  if (!lectura || (!lectura.codigos.length && !lectura.parametros.length)) return null;
  const v = x.vehiculo;
  const bases = new Map((x.codigos as unknown[]).filter(esObjeto).map((c) => [codigoValido(c.codigo), texto(c.base, 600)]));
  return {
    vehiculo: { marca: campo(v.marca, 40), modelo: campo(v.modelo, 60), anio: campo(v.anio, 4), motor: campo(v.motor, 60), combustible: campo(v.combustible, 20), km: campo(v.km, 8) },
    codigos: lectura.codigos.map((c) => ({ ...c, base: bases.get(c.codigo) ?? "" })),
    parametros: lectura.parametros,
    revisiones: lista(x.revisiones, 20, 300),
    historial: lista(x.historial, 5, 400),
    trabajos: lista(x.trabajos, 12, 200),
    ubicaciones: (Array.isArray(x.ubicaciones) ? x.ubicaciones : []).filter(esObjeto).slice(0, MAX_UBICACIONES)
      .map((u) => ({ pieza: texto(u.pieza, 160), zona: leerZona(u.zona) ?? "", detalle: texto(u.detalle, 400) }))
      .filter((u) => u.pieza),
    guias: lista(x.guias, 10, 200),
    internet: x.internet,
  };
}

// --- El vehículo del informe y sus antecedentes ---

const claveMarca = (t: string | null | undefined) => normalizar(t ?? "").replace(/[^a-z0-9]/g, "");

/**
 * El vehículo registrado que corresponde al informe.
 * Por el VIN es seguro. Por marca, modelo y año solo se sugiere.
 */
export function vehiculoDelInforme(v: VehiculoInforme, vehiculos: Vehiculo[]): { exacto: Vehiculo | null; parecidos: Vehiculo[] } {
  const exacto = v.vin ? vehiculos.find((x) => x.vin && x.vin.toUpperCase().replace(/\s+/g, "") === v.vin) ?? null : null;
  if (exacto || !v.marca) return { exacto, parecidos: [] };
  const marca = claveMarca(v.marca);
  const modelo = claveMarca(v.modelo);
  const anio = Number(v.anio) || null;
  const parecidos = vehiculos.filter((x) => {
    if (claveMarca(x.marca) !== marca) return false;
    const m = claveMarca(x.modelo);
    if (modelo && m && !(m.startsWith(modelo) || modelo.startsWith(m))) return false;
    return !anio || !x.anio || x.anio === anio;
  });
  // Si son demasiados, no ayudan a elegir.
  return { exacto: null, parecidos: modelo && parecidos.length <= 4 ? parecidos : [] };
}

/** Lo que ya se sabe del vehículo, para que la IA lo considere. */
export function antecedentes(
  vehiculoId: string | null,
  d: { escaneos: Escaneo[]; ordenes: Pick<Orden, "id" | "vehiculo_id">[]; trabajos: Pick<Trabajo, "orden_id" | "titulo" | "estado" | "hecho_en" | "creado_en">[] },
  sinEste: string | null = null,
): { historial: string[]; trabajos: string[] } {
  if (!vehiculoId) return { historial: [], trabajos: [] };
  const historial = d.escaneos
    .filter((e) => e.vehiculo_id === vehiculoId && e.id !== sinEste)
    .sort((a, b) => b.creado_en.localeCompare(a.creado_en))
    .slice(0, 5)
    .map((e) => {
      const codigos = e.codigos.length ? e.codigos.map((c) => c.codigo).join(", ") : "sin códigos de falla";
      const resumen = e.analisis?.resumen.split(/(?<=[.!?])\s/)[0] ?? "";
      return `${fechaCorta(e.creado_en)}${e.km ? ` (${e.km} km)` : ""}: ${codigos}${resumen ? `. ${resumen}` : ""}`.slice(0, 400);
    });
  const ordenes = new Set(d.ordenes.filter((o) => o.vehiculo_id === vehiculoId).map((o) => o.id));
  const trabajos = d.trabajos
    .filter((t) => ordenes.has(t.orden_id))
    .sort((a, b) => (b.hecho_en ?? b.creado_en).localeCompare(a.hecho_en ?? a.creado_en))
    .slice(0, 12)
    .map((t) => `${fechaCorta(t.hecho_en ?? t.creado_en)}: ${t.titulo}${t.estado === "hecho" ? " (hecho)" : " (pendiente)"}`.slice(0, 200));
  return { historial, trabajos };
}

/** Qué buscar en internet: los códigos de la marca y los que no están en la base van primero. */
export function preguntaInternet(p: PeticionAnalisis): string | null {
  if (!p.codigos.length || !p.vehiculo.marca) return null;
  const codigos = [...p.codigos].sort((a, b) => Number(Boolean(a.base)) - Number(Boolean(b.base))).slice(0, 4).map((c) => codigoBase(c.codigo));
  const vehiculo = [p.vehiculo.marca, p.vehiculo.modelo, p.vehiculo.anio].filter(Boolean).join(" ");
  return `${vehiculo}: qué significan los códigos de falla ${[...new Set(codigos)].join(", ")} y cuáles son sus causas más comunes`.slice(0, 380);
}

/** Lo que se anota en la orden. */
export function textoParaNota(lectura: Pick<LecturaEscaner, "codigos">, analisis: AnalisisEscaner | null): string {
  const codigos = lectura.codigos.map((c) => `${c.codigo}${c.descripcion ? ` (${c.descripcion})` : ""}`).join(", ");
  const partes = [`Escáner: ${codigos || "sin códigos de falla"}.`];
  if (analisis?.resumen) partes.push(analisis.resumen);
  if (analisis?.causas.length) partes.push(`Revisar: ${analisis.causas.slice(0, 3).map((c) => c.causa).join("; ")}.`);
  return partes.join(" ");
}

/** Los datos en vivo que nombra un paso, con su valor y si están bien. */
export function datosDelPaso(dato: string | undefined, comparacion: Comparacion[]): Comparacion[] {
  if (!dato) return [];
  const t = normalizar(dato);
  return comparacion.filter((c) => normalizar(c.nombre).length > 2 && t.includes(normalizar(c.nombre))).slice(0, 3);
}
