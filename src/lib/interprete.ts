import type { Accion, Contexto, Correccion, DatosFicha, RespuestaAsistente } from "./acciones";
import { esObservacion, esReporte, mismosTrabajos, partesDe, type Parte } from "./avance";
import { piezasParaTrabajo, SINTOMA, VERBO, zonasPosibles } from "./averias";
import { ALIAS_MARCA, COLORES, MARCAS, MODELOS } from "./catalogo";
import { detectarValor } from "./cuentas";
import { piezasEnTexto, resumenPiezas } from "./piezas";
import { capitalizar, escaparRegex, miles, nombrePropio, normalizar, placaLimpia, soloDigitos } from "./texto";
import { NOMBRE_ESTADO, type EstadoOrden, type TipoVehiculo, type TrabajoNuevo } from "./tipos";

/*
 * Modo básico: entiende dictados de taller en el propio navegador, sin enviar datos.
 * La IA de apoyo (ia.ts) solo se usa cuando este modo no alcanza.
 * Todas las expresiones regulares se aplican sobre texto normalizado (minúsculas, sin tildes).
 */

const DIGITOS: Record<string, string> = {
  cero: "0", uno: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9",
};

/** "nueve ocho siete" → "987". Solo con tres o más seguidos, para no tocar "cambiar dos neumáticos". */
function unirDigitosHablados(texto: string): string {
  const palabra = `(?:${Object.keys(DIGITOS).join("|")})`;
  return texto.replace(new RegExp(`\\b${palabra}(?:\\s+${palabra}){2,}\\b`, "gi"), (tramo) =>
    tramo.toLowerCase().split(/\s+/).map((p) => DIGITOS[p]).join(""),
  );
}

// Modelos cuyo nombre también es una palabra común: solo cuentan si se dijo la marca.
const AMBIGUOS = new Set(
  "alto escape polo gol rio focus accent march sail strada master partner frontier explorer accord county territory boxer colorado hunter groove morning symbol".split(" "),
);

const TIPOS_HABLADOS: [RegExp, TipoVehiculo][] = [
  [/\b(tractocamion|tracto camion|tracto)\b/, "tracto"],
  [/\b(camion|tolva)\b/, "camion"],
  [/\b(bus|microbus|autobus|liebre)\b/, "bus"],
  [/\bminivan\b/, "minivan"],
  [/\b(furgon|furgoneta) (?:chico|chica|pequen[oa])\b/, "furgon"],
  [/\b(furgon|furgoneta|van)\b/, "van"],
  [/\b(pickup|pick up|pick-up|camioneta)\b/, "pickup"],
  [/\btodoterreno\b/, "todoterreno"],
  [/\bsuv\b/, "suv"],
  [/\b(station wagon|station)\b/, "station"],
  [/\b(convertible|descapotable)\b/, "convertible"],
  [/\b(hatchback|hatch)\b/, "hatchback"],
  [/\b(coupe|deportivo)\b/, "coupe"],
  [/\bsedan\b/, "sedan"],
];

const FIN_NOMBRE = new Set(
  ("telefono celular cel numero fono whatsapp con tiene trae trajo placa matricula patente carro auto vehiculo un una el la su y e para dice reporta indica comenta quiere siente " +
    "necesita nota refiere menciona viene pide que es en modelo marca color kilometraje camion camioneta bus van furgon motivo hay cambiar revisar reparar llego deja dejo se le por").split(" "),
);

class Dictado {
  original: string;
  norma: string;

  constructor(texto: string) {
    // La transcripción con IA agrega signos de apertura, que no deben ocultar la orden.
    this.original = unirDigitosHablados(texto.normalize("NFC")).replace(/\s+/g, " ").trim().replace(/^[¿¡"«\s]+/, "");
    this.norma = normalizar(this.original);
  }

  /** Tacha un tramo ya interpretado para que no se use dos veces. */
  tachar(inicio: number, fin: number) {
    const relleno = "|".repeat(fin - inicio);
    this.original = this.original.slice(0, inicio) + relleno + this.original.slice(fin);
    this.norma = this.norma.slice(0, inicio) + relleno + this.norma.slice(fin);
  }

  /** Busca, devuelve el primer grupo y tacha toda la coincidencia. */
  tomar(regex: RegExp): string | null {
    const m = regex.exec(this.norma);
    if (!m) return null;
    this.tachar(m.index, m.index + m[0].length);
    return m[1];
  }
}

function extraerPlaca(d: Dictado): string | null {
  const m = /\b(?:patente|placa|matricula)\b(?:\s+(?:es|numero|de)\b)*[\s:]*/.exec(d.norma);
  if (!m) return null;
  const inicio = m.index + m[0].length;
  const fichas = /[a-z0-9-]+/g;
  fichas.lastIndex = inicio;
  let placa = "";
  let fin = inicio;
  for (let f = fichas.exec(d.norma); f; f = fichas.exec(d.norma)) {
    // Una coma, un punto o un tramo tachado terminan la patente.
    if (/[^\s]/.test(d.norma.slice(fin, f.index))) break;
    const parte = f[0].replace(/-/g, "");
    const conDigito = /\d/.test(placa);
    if (/^[a-z]+$/.test(parte)) {
      if (/^(de|del|con|el|la|es|un|una|km|su|se)$/.test(parte)) break;
      if (conDigito && /^[yaeo]$/.test(parte)) break;
      if (parte.length > (conDigito ? 2 : 4)) break;
    }
    if ((placa + parte).length > 8) break;
    placa += parte;
    fin = f.index + f[0].length;
    // Formatos chilenos completos (BBCL45, AB1234): lo que sigue ya es otro dato.
    if (/^(?:[a-z]{4}\d{2}|[a-z]{2}\d{4})$/.test(placa)) break;
  }
  if (placa.length < 5 || !/\d/.test(placa)) return null;
  d.tachar(m.index, fin);
  return placaLimpia(placa);
}

function extraerNombre(d: Dictado): string | null {
  const regex =
    /\b(?:nombre del cliente|a nombre de|se llama|cliente|nombre|propietari[oa]|dueno|duena|senora?|don|dona)\b[\s:]*(?:(?:es|se llama|senora?|don|dona|llamad[oa])\s+)*/g;
  for (let m = regex.exec(d.norma); m; m = regex.exec(d.norma)) {
    const inicio = m.index + m[0].length;
    const palabras = /[a-z']+/g;
    palabras.lastIndex = inicio;
    let fin = inicio;
    let cuantas = 0;
    for (let p = palabras.exec(d.norma); p && cuantas < 5; p = palabras.exec(d.norma)) {
      if (/[^\s]/.test(d.norma.slice(fin, p.index)) || FIN_NOMBRE.has(p[0])) break;
      fin = p.index + p[0].length;
      cuantas++;
    }
    if (cuantas) {
      const nombre = d.original.slice(inicio, fin);
      d.tachar(m.index, fin);
      return nombrePropio(nombre);
    }
  }
  return null;
}

function extraerModelo(d: Dictado, datos: DatosFicha) {
  const marcas = [...MARCAS.map((m) => [normalizar(m), m] as const), ...Object.entries(ALIAS_MARCA)].sort((a, b) => b[0].length - a[0].length);
  let finMarca = -1;
  for (const [clave, marca] of marcas) {
    const m = new RegExp(`\\b${escaparRegex(clave)}\\b`).exec(d.norma);
    if (!m) continue;
    datos.marca = marca;
    finMarca = m.index + m[0].length;
    d.tachar(m.index, finMarca);
    break;
  }

  const candidatos = MODELOS.filter((x) =>
    datos.marca ? x.marca === datos.marca : x.modelo.length > 3 && !/^\d+$/.test(x.modelo) && !AMBIGUOS.has(normalizar(x.modelo)),
  ).sort((a, b) => b.modelo.length - a.modelo.length);
  for (const x of candidatos) {
    // "D-Max" se dicta "d max" o "dmax", y "Mazda3" suele llegar como "mazda 3".
    const corto = datos.marca ? normalizar(x.modelo).replace(new RegExp(`^${escaparRegex(normalizar(x.marca))}`), "") : normalizar(x.modelo);
    const patron = corto.split(/[\s-]+/).map(escaparRegex).join("[\\s-]*");
    const m = new RegExp(`(?<![a-z0-9])${patron}(?![a-z0-9])`).exec(d.norma);
    if (!m) continue;
    // Los modelos que son solo un número valen únicamente pegados a la marca.
    if (/^\d+$/.test(corto) && m.index > finMarca + 1) continue;
    d.tachar(m.index, m.index + m[0].length);
    datos.marca = x.marca;
    datos.modelo = x.modelo;
    datos.tipo = x.tipo;
    return;
  }

  if (finMarca < 0) return;
  // Modelo fuera del catálogo: se toma la palabra que sigue a la marca.
  const m = /^\s+(?:modelo\s+)?([a-z0-9-]{2,})/.exec(d.norma.slice(finMarca));
  if (!m) return;
  const esColor = Object.keys(COLORES).some((color) => normalizar(color).slice(0, -1) === m[1].slice(0, -1));
  if (esColor || FIN_NOMBRE.has(m[1]) || /^(?:(?:19|20)\d\d|del?|ano|anio)$/.test(m[1])) return;
  const fin = finMarca + m[0].length;
  datos.modelo = capitalizar(d.original.slice(fin - m[1].length, fin));
  d.tachar(finMarca, fin);
}

function extraerDatos(d: Dictado): DatosFicha {
  const datos: DatosFicha = {
    nombre: null, telefono: null, tipo: null, marca: null, modelo: null, anio: null, placa: null,
    vin: null, color: null, km: null, combustible: null, transmision: null, motor: null, motivo: null,
  };

  const vin = /\b(?=[a-z]*\d)[a-hj-npr-z0-9]{17}\b/.exec(d.norma);
  if (vin) {
    const etiqueta = /(?:vin|chasis|serie)[\s:]*(?:es\s+|numero\s+)?$/.exec(d.norma.slice(0, vin.index));
    datos.vin = vin[0].toUpperCase();
    d.tachar(etiqueta ? etiqueta.index : vin.index, vin.index + 17);
  }

  const km =
    /(?:\bkilometraje\s+(?:es\s+|de\s+)?(\d[\d.,]*)(\s*mil\b)?(?:\s*(?:km|kilometros)\b)?)|(?:\b(\d[\d.,]*)(\s*mil)?\s*(?:kilometros|kms?)\b)/.exec(d.norma);
  if (km) {
    const valor = Number(soloDigitos(km[1] ?? km[3])) * ((km[2] ?? km[4]) ? 1000 : 1);
    if (valor > 0 && valor < 5_000_000) {
      datos.km = String(valor);
      d.tachar(km.index, km.index + km[0].length);
    }
  }

  // Después del kilometraje: en "patente LGKT 52 45 mil kilómetros" los dos números van seguidos.
  datos.placa = extraerPlaca(d);

  const tel =
    /(?:\b(?:numero de telefono|numero de celular|telefono|celular|whatsapp|numero|cel|fono)\b(?:\s+(?:es|el|de|su)\b)*[\s:]*)?(\+?\d[\d\s-]{5,17}\d)(?!\d)/.exec(d.norma);
  if (tel) {
    const digitos = soloDigitos(tel[1]);
    if (digitos.length >= 7 && digitos.length <= 13) {
      datos.telefono = (tel[1].startsWith("+") ? "+" : "") + digitos;
      d.tachar(tel.index, tel.index + tel[0].length);
    }
  }

  // Va antes que el nombre para que "cliente Juan Pérez Toyota" no se lleve la marca.
  extraerModelo(d, datos);
  datos.nombre = extraerNombre(d);
  datos.anio = d.tomar(/(?:\b(?:del?\s+)?(?:ano|anio|modelo)\s+|\bdel\s+)?\b(19[6-9]\d|20[0-4]\d)\b/);

  const litros = d.tomar(/\bmotor\s+(?:de\s+)?(\d{1,2}[.,]\d)\b(?:\s*(?:litros?|l)\b)?/);
  if (litros) datos.motor = `${litros.replace(",", ".")} L`;

  const combustible =
    /(?<!(?:bomba|tanque|estanque|filtro|fuga|olor|huele|consumo|consume|inyeccion|falta)\s+(?:de\s+|a\s+|mucha\s+)?)\b(bencinero|bencina|gasolina|nafta|diesel|petrolero|glp|gnc|hibrid[oa])\b/.exec(d.norma);
  if (combustible) {
    const palabra = combustible[1];
    datos.combustible = /diesel|petrolero/.test(palabra)
      ? "Diésel"
      : /glp|gnc/.test(palabra)
        ? palabra.toUpperCase()
        : /hibrid/.test(palabra)
          ? "Híbrido"
          : "Bencina";
    d.tachar(combustible.index, combustible.index + palabra.length);
  } else if (/\b(?:carro|auto|vehiculo|es) electrico\b/.test(d.norma)) {
    datos.combustible = "Eléctrico";
  }

  const trans = /\b(?:(?:transmision|caja|es)\s+)?(automatic[oa]|manual|cvt)\b/.exec(d.norma);
  if (trans) {
    datos.transmision = trans[1] === "cvt" ? "CVT" : trans[1] === "manual" ? "Manual" : "Automática";
    // "La caja automática patea" habla de la pieza: se conserva la mención si sigue un síntoma.
    const sigue = d.norma.slice(trans.index + trans[0].length, trans.index + trans[0].length + 30);
    if (!SINTOMA.test(sigue)) d.tachar(trans.index, trans.index + trans[0].length);
  }

  for (const color of Object.keys(COLORES)) {
    const raiz = normalizar(color);
    const patron = raiz === "plata" ? "plata|platead[oa]|plomo" : raiz.endsWith("o") ? `${raiz.slice(0, -1)}[oa]` : raiz;
    const m = new RegExp(`\\b(?:de\\s+)?(?:color\\s+)?(?:${patron})\\b`).exec(d.norma);
    // "Humo negro" es un síntoma, no el color del auto.
    if (!m || /humo\s+$/.test(d.norma.slice(0, m.index))) continue;
    datos.color = color;
    d.tachar(m.index, m.index + m[0].length);
    break;
  }

  const dicho = TIPOS_HABLADOS.find(([regex]) => regex.test(d.norma))?.[1];
  if (dicho) {
    // "Camioneta" también se usa para los SUV, así que no reemplaza la del modelo.
    if (datos.tipo === null || dicho !== "pickup") datos.tipo = dicho;
    datos.tipoDicho = datos.tipo === dicho;
  }
  return datos;
}

const RELLENO =
  /^(?:[\s|:,.-]+|(?:y|e|pero|que|tambien|ademas|luego|despues|entonces|por favor|ok|bueno|este|hay que|tiene que|tengo que|se debe|debo|toca|necesita|necesito|quiere|queremos|para|con|trae|trajo|viene por|viene|porque|por|agrega(?:r|me)?|anade|anadir|anota(?:r)?|apunta(?:r)?|registra(?:r)?|pon(?:er)?|trabajos?(?: de)?|motivo|el cliente|cliente|dice|reporta|indica|comenta|siente|nuev[oa]|orden|ingreso|llego|el (?:auto|carro|vehiculo|camion|bus|furgon)|la (?:camioneta|van|unidad)|un[oa]? (?:auto|carro|vehiculo|camion|camioneta|bus|van|furgon)|del|de|a|le|se le|es|su|auto|carro|vehiculo|camion|camioneta|bus|van|furgon|unidad|tiene)\b)/;

function limpiarFrase(original: string): string {
  let texto = original.replace(/\|+/g, " ").replace(/\s+/g, " ").trim();
  for (;;) {
    const m = RELLENO.exec(normalizar(texto));
    if (!m?.[0]) break;
    texto = texto.slice(m[0].length);
  }
  return texto
    .replace(/[\s,.;:-]+$/, "")
    .replace(/(?:\s+(?:de|del|con|y|el|la|en|es|su|color|modelo))+$/i, "")
    .replace(/^una?\s+/i, "")
    .trim();
}

function extraerTrabajos(original: string): TrabajoNuevo[] {
  const partes = original.split(/\|{2,}|[,.;]+(?!\d)|\s+(?:y|e|también|tambien|además|ademas|luego|después|despues)\s+/i);
  const urgente = /\b(urgente|grave|peligros[oa]|inmediat[oa])\b/.test(normalizar(original));
  const trabajos: TrabajoNuevo[] = [];
  let verbo = "";

  for (const parte of partes) {
    const frase = limpiarFrase(parte);
    if (frase.length < 3) continue;
    const norma = normalizar(frase);
    const heredaria = verbo !== "" && !SINTOMA.test(norma);
    const piezas = heredaria ? piezasEnTexto(frase) : piezasParaTrabajo(frase);
    const conVerbo = VERBO.exec(norma);
    const conSintoma = SINTOMA.test(norma);
    const anterior = trabajos.at(-1);

    if (!conVerbo && !conSintoma && !(piezas.length && verbo)) {
      // Pieza suelta sin decir qué hacer, o coletilla de la frase anterior ("y solo en frío").
      // Nunca se pierde una pieza nombrada: si no hay verbo que heredar, queda en el trabajo anterior.
      if (anterior && piezas.length) anterior.piezas = [...new Set([...anterior.piezas, ...piezas])];
      if (anterior && (piezas.length || norma.includes(" "))) anterior.detalle = [anterior.detalle, capitalizar(frase)].filter(Boolean).join(". ");
      else if (piezas.length && norma.split(" ").length <= 5) trabajos.push({ titulo: `Revisar ${frase}`, detalle: null, piezas, urgente });
      continue;
    }

    // "Cambiar pastillas y discos": el segundo trabajo hereda "cambiar".
    const hereda = !conVerbo && !conSintoma;
    if (conVerbo) verbo = frase.slice(conVerbo.index, conVerbo.index + conVerbo[0].length);
    else if (conSintoma) verbo = "";

    if (hereda && anterior && !/\b(delanter|traser|izquierd|derech)/.test(normalizar(anterior.titulo))) {
      // "Pastillas y discos delanteros": la posición vale para ambos.
      const posicion = /\b(?:delanter|traser)[oa]s?(?: (?:izquierd|derech)[oa]s?)?|\b(?:izquierd|derech)[oa]s?/.exec(norma);
      if (posicion) anterior.piezas = piezasEnTexto(`${anterior.titulo} ${posicion[0]}`);
    }
    trabajos.push({ titulo: capitalizar(hereda ? `${verbo} ${frase}` : frase), detalle: null, piezas, urgente });
  }
  return trabajos;
}

const PALABRAS_ESTADO: [RegExp, Exclude<EstadoOrden, "cancelado">][] = [
  [/\b(list[oa]|terminad[oa]|finalizad[oa]|completad[oa]|entregad[oa])\b/, "terminado"],
  [/\brecibid[oa]\b/, "recibido"],
];
/** Ya no son etapas, pero conviene que queden anotadas. */
const ESPERA = /\b(esperando (?:(?:los|el|la|un) )?(?:repuestos?|aprobacion)|faltan? (?:(?:el|los|un) )?repuestos?|por aprobar)\b/;

const COMUNES = new Set("trabajo trabajos marca marcar poner como esta estan listo lista listos listas hecho hecha hechos hechas terminado terminada cambiar cambiado cambie revisar revise reparar repare termine".split(" "));

function trabajosMencionados(d: Dictado, contexto: Contexto): string[] {
  const lista = contexto.orden?.trabajos ?? [];
  if (/\btod[oa]s?\b/.test(d.norma)) return lista.map((t) => t.id);
  const piezas = new Set(piezasEnTexto(d.original));
  const porPieza = lista.filter((t) => t.piezas.some((p) => piezas.has(p)));
  if (porPieza.length) return porPieza.map((t) => t.id);
  const palabras = d.norma.split(/[^a-z0-9]+/).filter((p) => p.length > 3 && !COMUNES.has(p));
  return lista.filter((t) => palabras.some((p) => normalizar(t.titulo).includes(p))).map((t) => t.id);
}

export const ETIQUETAS: [keyof DatosFicha, string][] = [
  ["nombre", "cliente"], ["telefono", "teléfono"], ["marca", "marca"], ["modelo", "modelo"], ["anio", "año"], ["placa", "patente"],
  ["vin", "VIN"], ["color", "color"], ["km", "kilometraje"], ["combustible", "combustible"], ["transmision", "transmisión"], ["motor", "motor"],
];

export const cuenta = (n: number) => (n === 1 ? "1 trabajo" : `${n} trabajos`);

function resumen(contexto: Contexto): string {
  if (contexto.pantalla === "ficha") {
    return contexto.faltantes.length ? `Falta: ${contexto.faltantes.join(", ")}.` : "Ya están los datos necesarios. Di «guardar» para crear la orden.";
  }
  if (contexto.orden) {
    const { trabajos } = contexto.orden;
    const faltan = trabajos.filter((t) => t.estado !== "hecho");
    if (!trabajos.length) return "Esta orden todavía no tiene trabajos.";
    if (!faltan.length) return "No falta nada: todos los trabajos están hechos.";
    return `${faltan.length === 1 ? "Falta" : "Faltan"} ${cuenta(faltan.length)}: ${faltan.map((t) => t.titulo).join("; ")}.`;
  }
  const { taller } = contexto;
  if (!taller.length) return "No hay vehículos sin terminar.";
  const nombres = taller.slice(0, 5).map((o) => o.vehiculo).join("; ");
  const resto = taller.length > 5 ? `; y ${taller.length - 5} más` : "";
  return `${taller.length === 1 ? "Hay 1 vehículo sin terminar" : `Hay ${taller.length} vehículos sin terminar`}: ${nombres}${resto}.`;
}

/** «El teléfono es 9 1234 5678» o «corrige la patente por BBCL 45». */
function extraerCorreccion(d: Dictado): Correccion | null {
  const m = /^(?:(?:corrige|corregir|actualiza|actualizar|modifica|modificar|cambia|cambiar)\s+)?(?:(?:el|la|su)\s+)?(telefono|celular|patente|placa|color|kilometraje|ano|vin|chasis|nombre)(?:\s+del?\s+(?:la\s+)?(?:cliente|clienta|dueno|duena|auto|vehiculo))?\s+(?:ahora\s+)?(?:es|a|por|son)\s+(?:el\s+|la\s+|de\s+)?/.exec(d.norma);
  if (!m) return null;
  const valor = d.original.slice(m[0].length).replace(/[.\s]+$/, "");
  const claves: Record<string, keyof Correccion> = { celular: "telefono", patente: "placa", kilometraje: "km", ano: "anio", chasis: "vin" };
  const clave = claves[m[1]] ?? (m[1] as keyof Correccion);
  const etiqueta = { placa: "Patente", telefono: "Teléfono", nombre: "Cliente", km: "Kilometraje", color: "Color", anio: "Año", vin: "VIN" }[clave];
  const leido = extraerDatos(new Dictado(`${etiqueta} ${valor}`))[clave];
  return leido ? { [clave]: leido } : null;
}

const lista = (titulos: string[]) => titulos.join("; ");

/** Reúne en acciones lo hecho y lo pendiente. Marca los trabajos que ya existen y agrega solo los que faltan. */
export function accionesDeAvance(nuevos: TrabajoNuevo[], orden: NonNullable<Contexto["orden"]>): { acciones: Accion[]; frases: string[] } {
  const marcar = new Set<string>();
  const agregar: TrabajoNuevo[] = [];
  let yaEstaban = 0;
  for (const t of nuevos) {
    const iguales = mismosTrabajos(t.titulo, orden.trabajos);
    const abiertos = iguales.filter((x) => x.estado !== "hecho");
    if (t.hecho && abiertos.length) abiertos.forEach((x) => marcar.add(x.id));
    else if (iguales.length || agregar.some((x) => normalizar(x.titulo) === normalizar(t.titulo))) yaEstaban++;
    else agregar.push(t);
  }
  const hechos = agregar.filter((t) => t.hecho);
  const pendientes = agregar.filter((t) => !t.hecho);
  const acciones: Accion[] = [];
  const frases: string[] = [];
  if (marcar.size) {
    acciones.push({ tipo: "estado_trabajos", ids: [...marcar], estado: "hecho" });
    frases.push(`${capitalizar(cuenta(marcar.size))} ${marcar.size === 1 ? "marcado como hecho" : "marcados como hechos"}.`);
  }
  if (hechos.length) {
    acciones.push({ tipo: "agregar_trabajos", trabajos: hechos });
    frases.push(`Guardé como ${hechos.length === 1 ? "hecho" : "hechos"}: ${lista(hechos.map((t) => t.titulo))}.`);
  }
  if (pendientes.length) {
    acciones.push({ tipo: "agregar_trabajos", trabajos: pendientes });
    frases.push(`${pendientes.length === 1 ? "Quedó pendiente" : "Quedaron pendientes"}: ${lista(pendientes.map((t) => t.titulo))}.`);
  }
  if (yaEstaban) frases.push(yaEstaban === 1 ? "Un trabajo ya estaba anotado." : `${yaEstaban} trabajos ya estaban anotados.`);
  return { acciones, frases };
}

/** Saludos y frases sueltas, que pueden ser de otra conversación. */
const SUELTA = /^(?:[¿¡"\s]*)(?:hola|buen[oa]s?|gracias|chao|adios|oye|como (?:estas|esta|va)|que tal|perdon|a ver|espera|alo)\b/;

/** «Le cambié el aceite y falta revisar los frenos». Devuelve null si no cuenta un avance. */
function interpretarAvance(d: Dictado, orden: NonNullable<Contexto["orden"]>): RespuestaAsistente | null {
  const partes = partesDe(d.original);
  if (!partes.some((p) => p.estado !== "otro")) return null;
  const urgente = /\b(urgente|grave|peligros[oa]|inmediat[oa])\b/.test(d.norma);
  let sobra = false;
  const leer = (p: Parte): TrabajoNuevo[] => {
    if (p.titulo) {
      sobra ||= p.resto;
      return [{ titulo: p.titulo, detalle: null, piezas: piezasEnTexto(p.titulo), urgente: urgente && p.estado !== "hecho", hecho: p.estado === "hecho" }];
    }
    // «Y revisar los frenos» o «y vibra al frenar» son trabajos por hacer. Lo demás queda en la nota.
    const sueltos = p.estado === "no_hecho" || esObservacion(p.texto) ? [] : extraerTrabajos(p.texto).filter((t) => VERBO.test(normalizar(t.titulo)) || SINTOMA.test(normalizar(t.titulo)));
    if (!sueltos.length) sobra = true;
    return sueltos;
  };
  const { acciones, frases } = accionesDeAvance(partes.flatMap(leer), orden);
  if (sobra) {
    acciones.push({ tipo: "nota", texto: capitalizar(d.original.trim()) });
    frases.push("También guardé la frase completa como nota.");
  }
  // Con títulos muy largos conviene que la IA los resuma.
  return { respuesta: frases.join(" "), acciones, ...(partes.every((p) => (p.titulo ?? "").split(" ").length <= 8) ? { directa: true as const } : {}) };
}

/** Órdenes habladas que solo tienen sentido con una orden abierta. */
function interpretarEnOrden(d: Dictado, contexto: Contexto): RespuestaAsistente | null {
  const { norma } = d;
  const orden = contexto.orden!;

  const nota = /^(?:(?:agrega|agregar|guarda|guardar|anota|anotar|nueva)\s+(?:una\s+)?nota|nota|observacion|anota que|apunta que)\b[\s:,.]*(?:(?:que|de que)\s+)?/.exec(norma);
  if (nota && norma.length > nota[0].length) {
    return { respuesta: "Nota guardada.", acciones: [{ tipo: "nota", texto: capitalizar(d.original.slice(nota[0].length)) }] };
  }
  const diagnostico = /^(?:el )?diagnostico\b(?:\s+es\b)?[\s:,]*/.exec(norma);
  if (diagnostico && norma.length > diagnostico[0].length + 5) {
    return { respuesta: "Diagnóstico guardado.", acciones: [{ tipo: "diagnostico", texto: capitalizar(d.original.slice(diagnostico[0].length)) }] };
  }

  const valor = detectarValor(d.original);
  if (valor !== null) return { respuesta: `Anoté un valor de $${miles(valor)}.`, acciones: [{ tipo: "valor", monto: valor }] };

  // «Inicia el tiempo» y «termina el tiempo». Sin esas palabras, se habla de los trabajos.
  const reloj = /^(?:(?:ok|listo|ya)[\s,]+)?(?:(inicia|iniciar|empieza|empezar|comienza|comenzar|parte|partir|continua|continuar)|(?:termina|terminar|deten|detener|para|parar|finaliza|finalizar))\s+(?:con\s+)?(?:el\s+)?(?:tiempo|reloj|cronometro)\b[.!\s]*$/.exec(norma);
  if (reloj) return { respuesta: reloj[1] ? "Los días se cuentan solos." : "Trabajo terminado.", acciones: [{ tipo: "tiempo", iniciar: Boolean(reloj[1]) }] };

  const correccion = extraerCorreccion(d);
  if (correccion) return { respuesta: "Datos corregidos.", acciones: [{ tipo: "corregir", datos: correccion }] };

  const avance = interpretarAvance(d, orden);
  if (avance) return avance;

  // Va antes que «listo»: «no está listo, faltan repuestos» no termina la orden.
  if (ESPERA.test(norma) && !piezasEnTexto(d.original).length) {
    return { respuesta: "Lo anoté en el historial.", acciones: [{ tipo: "nota", texto: capitalizar(d.original) }] };
  }

  const negado = /\b(no esta|no estan|no quedo|todavia no|aun no|falta|faltan)\b/.test(norma);
  if (negado && /\b(list[oa]s?|terminad[oa]s?|hech[oa]s?|entregad[oa])\b/.test(norma)) {
    return { respuesta: "Entendido, no cambio nada.", acciones: [] };
  }

  const terminado = /\b(list[oa]s?|terminad[oa]s?|hech[oa]s?|completad[oa]s?|termine|ya (?:cambie|repare|revise|hice|quedo|quedaron))\b/.test(norma);
  const empezando = /\b(empiezo|empezando|empezar con|en proceso|comienzo|comenzar)\b/.test(norma);
  const delVehiculo = /\b(orden|auto|carro|vehiculo|camion|camioneta|bus|van|furgon|unidad|servicio|estado)\b/.test(norma);

  if ((terminado || empezando) && !delVehiculo) {
    const ids = trabajosMencionados(d, contexto);
    if (ids.length) {
      const hecho = ids.length === 1 ? "marcado como hecho" : "marcados como hechos";
      return {
        respuesta: terminado ? `${capitalizar(cuenta(ids.length))} ${hecho}.` : `${capitalizar(cuenta(ids.length))} en proceso.`,
        acciones: [{ tipo: "estado_trabajos", ids, estado: terminado ? "hecho" : "en_proceso" }],
      };
    }
    // Antes solo se avisaba, y lo dicho se perdía.
    if (piezasEnTexto(d.original).length) return { respuesta: "Ese trabajo no está en la orden, así que guardé la frase como nota.", acciones: [{ tipo: "nota", texto: capitalizar(d.original) }], dudoso: true };
  }

  const estado = PALABRAS_ESTADO.find(([regex]) => regex.test(norma))?.[1];
  const pideCambio = /\b(marca|marcar|pon|poner|pasa|pasar|cambia|cambiar|deja|dejar|mover|mueve|ya esta|estado)\b/.test(norma);
  // Volver a Recibido borra la hora de término: hay que pedirlo. «Pago recibido» no lo es.
  const pedido = estado === "recibido" ? delVehiculo && pideCambio : delVehiculo || pideCambio || norma.split(" ").length <= 4;
  if (estado && !piezasEnTexto(d.original).length && pedido) {
    return { respuesta: `Orden ${orden.numero}: ${NOMBRE_ESTADO[estado].toLowerCase()}.`, acciones: [{ tipo: "cambiar_estado", estado }] };
  }
  return null;
}

export const datosDictados = (texto: string): DatosFicha => extraerDatos(new Dictado(texto));

/** Recibe el texto normalizado. */
export const pideIngreso = (norma: string) =>
  /\b(?:nuev[oa]|registra|registrar|ingresa|ingresar|llego|crear|crea)\b.*\b(?:orden|cliente|auto|carro|vehiculo|camion|camioneta|bus|van|furgon|ingreso)\b/.test(norma);

/** Pide una explicación. «¿Puedes agregar…?» es una orden, y «cuando frena vibra» es un síntoma. */
export function esPregunta(texto: string): boolean {
  const norma = normalizar(texto).replace(/\s+/g, " ").trim();
  const inicio = norma.replace(/^[¿¡"«\s]+/, "").replace(/^(?:oye|mira|ok|bueno|hola|disculpa)[\s,]+[¿]?/, "");
  if (/^(?:me |le |lo |la )?(?:pued[eo]s?|podrias?|podemos)\b(?! (?:ser|deberse|estar|tener|fallar))/.test(inicio)) return false;
  if (norma.startsWith("¿") || norma.endsWith("?")) return true;
  return /^(?:por que (?!si\b)|a que se debe|que (?:puede|podria|significa|hago|reviso|conviene|sera|le pasa|torque|presion|aceite (?:usa|lleva))|cual(?:es)? (?:es|son|puede|seria)|cuant[oa]s? (?:torque|presion|aceite|cuesta|vale|demora|lleva|dura|litros)|dime|cuentame|me dices|quiero saber|necesito saber|quien(?:es)? (?:me|nos|es|son|debe|deben|vino|trajo)|cuant[oa]s (?:autos|carros|vehiculos|clientes|ordenes)|cuanto (?:me |nos |le )?(?:deben?|cobr|gast|gan)\w*|como (?:se|puedo|reviso|saco|hago|arreglo|mido|pruebo|debo|cambio|reparo)|puede ser|podria ser|sera (?:que|el|la)|es normal|es grave)\b/.test(inicio);
}

/** Habla del trabajo de un vehículo: algo que se hizo, se pagó o hay que hacer. No es una búsqueda, una pregunta ni un ingreso nuevo. */
export function hablaDeUnVehiculo(texto: string, local: RespuestaAsistente): boolean {
  if (local.directa || local.acciones.some((a) => a.tipo === "buscar" || a.tipo === "precio") || esPregunta(texto) || pideIngreso(normalizar(texto))) return false;
  return esReporte(texto) || extraerTrabajos(texto).length > 0;
}

/** Saludos y frases de cortesía que se responden al instante, sin la IA. Solo si es todo lo que se dijo. */
const CHARLA: [RegExp, string][] = [
  [/^(?:hola|wena|buenas|buen dia|buenos dias|buenas tardes|buenas noches)(?: (?:amigo|amiga|compadre|socio|como estas|como estai|como esta|como te va|que tal))*$/, "¡Hola! ¿En qué te ayudo? Puedo anotar un ingreso, buscar un vehículo o responder lo que necesites."],
  [/^(?:como estas|como estai|como te va|que tal)(?: (?:amigo|amiga|hoy))?$/, "Bien, gracias. ¿En qué te ayudo?"],
  [/^(?:(?:muchas|mil) )?gracias(?: (?:amigo|amiga|compadre|socio|por todo|por la ayuda))*$|^(?:te pasaste|buena|excelente|genial|que bueno|bacan)$/, "De nada. ¿Te ayudo con algo más?"],
  [/^(?:chao|adios|hasta luego|hasta manana|nos vemos)(?: (?:amigo|amiga|compadre|socio|gracias))*$/, "¡Hasta luego!"],
];

export function interpretar(texto: string, contexto: Contexto): RespuestaAsistente {
  const d = new Dictado(texto);
  const { norma } = d;
  const responder = (respuesta: string, ...acciones: Accion[]): RespuestaAsistente => ({ respuesta, acciones });
  /** No se entendió del todo: si está disponible, se consulta a la IA. */
  const dudar = (respuesta: string, ...acciones: Accion[]): RespuestaAsistente => ({ respuesta, acciones, dudoso: true });

  if (!norma) return responder("No escuché nada. Inténtalo otra vez.");
  const hora = /^(?:(?:oye|y|me dices|dime|sabes)\s+)*(?:(?:que|la) hora(?: es| son)?|que (?:dia|fecha) es(?: hoy)?|a que (?:dia|fecha) estamos(?: hoy)?)\s*$/.exec(norma.replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim());
  if (hora) {
    const ahora = new Date();
    const dia = ahora.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
    const son = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    return { respuesta: /hora/.test(hora[0]) ? `Son las ${son}.` : `Hoy es ${dia}.`, acciones: [], directa: true };
  }
  const cortesia = CHARLA.find(([r]) => r.test(norma.replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()));
  if (cortesia) return { respuesta: cortesia[1], acciones: [], directa: true };

  if (
    contexto.pantalla === "ficha" &&
    /^(?:(?:ok|listo|ya)[\s,]+)?(?:guarda|guardar|guardalo|registrar|registralo|crear|crea)(?:\s+(?:la\s+)?(?:orden|ficha|ingreso))?(?:\s+por favor)?[.!]?$/.test(norma)
  ) {
    return responder("Guardando el ingreso.", { tipo: "guardar_ficha" });
  }

  // «Precio: 85.000» es un valor, no una consulta.
  const precio = /^(?:(?:a\s+)?cuanto\s+(?:(?:le|se|les|lo|la)\s+)?(?:cobre|cobro|cobramos|cobraste|cobrabamos)|(?:(?:busca|buscar|dime|muestrame|ver|cual es|cual fue)\s+)?(?:el\s+)?(?:ultimo\s+)?precio\s+(?:de|del|por|para))\b\s*(?:(?:por|de|del|para|el|la|los|las|un|una)\s+)*/.exec(norma);
  if (precio && detectarValor(d.original) === null) {
    const consulta = d.original.slice(precio[0].length).replace(/[.!?]+$/, "").trim();
    return consulta
      ? { respuesta: `Buscando precios de ${consulta}.`, acciones: [{ tipo: "precio", consulta }], directa: true }
      : { respuesta: "Dime de qué trabajo. Por ejemplo: «¿cuánto cobré por cambiar pastillas en Toyota?».", acciones: [], directa: true };
  }

  if (/^(?:busca|buscar|buscame|abre|abrir|abreme|encuentra)\b/.test(norma)) {
    const consulta = d.original
      .replace(/[«»"“”]/g, "")
      .replace(/^\S+\s*/, "")
      .replace(/^(?:(?:la|el|al|a)\s+)?(?:(?:historial|orden|patente|placa|cliente|auto|carro|veh[ií]culo)\s+)?(?:(?:de|del|n[uú]mero|con patente|con placa)\s+)*/i, "")
      .replace(/[.!?]+$/, "")
      .trim();
    return consulta ? responder(`Buscando ${consulta}.`, { tipo: "buscar", consulta }) : responder("Dime qué patente, cliente o modelo busco.");
  }

  if (/\b(que (?:me )?falta|que hay pendiente|que queda|resumen|cuantos (?:autos|carros|vehiculos|ordenes)|que (?:autos|carros|vehiculos) (?:hay|tengo))\b/.test(norma)) {
    return { respuesta: resumen(contexto), acciones: [], directa: true };
  }

  // «Abre el historial» sin decir de quién no busca nada.
  const historial = /^(?:muestra(?:me)?|mostrar|ver|quiero ver)\b.*?\bhistorial\b(?:\s+(?:de|del|de la|de el))?(?:\s+(?:auto|vehiculo|patente|cliente))*\s*/.exec(norma);
  if (historial) {
    const consulta = d.original.slice(historial[0].length).replace(/[.!?]+$/, "").trim();
    return consulta ? responder(`Buscando ${consulta}.`, { tipo: "buscar", consulta }) : responder("Dime de qué patente, cliente o vehículo.");
  }
  // Sin esto, «muéstrame el alternador» quedaría anotado como un trabajo.
  if (/^(?:muestra(?:me)?|mostrar|ensena(?:me)?|donde (?:esta|estan|queda|quedan)|ubica|enfoca|senala|ver)\b/.test(norma)) {
    return { respuesta: "Puedo mostrarte el historial. Di, por ejemplo: «buscar BBCL 45».", acciones: [], directa: true };
  }

  if (esPregunta(texto)) {
    // Una pregunta no crea trabajos. Sin IA, solo se muestran las zonas para revisar.
    const zonas = zonasPosibles(d.original);
    if (!zonas.length) return dudar("No tengo esa respuesta. Puedes preguntar, por ejemplo: «¿Cuánto cobré hoy?» o «¿Cuál fue el último auto recibido?».");
    return dudar(`Puede tener varias causas. Zonas posibles para revisar: ${resumenPiezas(zonas)}. No es un diagnóstico.`);
  }

  const ingreso = pideIngreso(norma);
  if (contexto.pantalla === "orden" && contexto.orden && !ingreso) {
    const directa = interpretarEnOrden(d, contexto);
    if (directa) return directa;
    const trabajos = extraerTrabajos(d.original);
    return trabajos.length
      ? responder(`Agregué ${cuenta(trabajos.length)}: ${trabajos.map((t) => t.titulo).join("; ")}.`, { tipo: "agregar_trabajos", trabajos })
      : norma.split(" ").length >= 3 && !SUELTA.test(norma)
        ? dudar("Guardé tu frase como nota. Si era otra cosa, toca Deshacer.", { tipo: "nota", texto: capitalizar(d.original.trim()) })
        : dudar("No entendí. Prueba «cambiar pastillas delanteras», «auto terminado» o «qué falta».");
  }

  const datos = extraerDatos(d);
  const trabajos = extraerTrabajos(d.original);
  const campos = ETIQUETAS.filter(([clave]) => datos[clave]).map(([, etiqueta]) => etiqueta);

  if (contexto.pantalla === "ficha" || ingreso || campos.length >= 2) {
    if (contexto.pantalla === "ficha" && !campos.length && !trabajos.length && !datos.tipo) {
      // Nada reconocible: se conserva como motivo para no perder lo dictado.
      const motivo = limpiarFrase(d.original);
      if (motivo.length < 4) return dudar("No entendí. Puedes decir el nombre, teléfono, patente, modelo o la falla.");
      datos.motivo = capitalizar(motivo);
      return dudar("Lo anoté como motivo del ingreso.", { tipo: "completar_ficha", datos, trabajos });
    }
    const partes = [campos.join(", "), trabajos.length ? cuenta(trabajos.length) : ""].filter(Boolean);
    return responder(partes.length ? `Anoté ${partes.join(" y ")}.` : "Listo, dicta los datos del cliente y del vehículo.", {
      tipo: "completar_ficha",
      datos,
      trabajos,
    });
  }

  if (trabajos.length) return dudar("Primero abre una orden o di «nueva orden», y luego dicta los trabajos.");
  // «La matrícula es BBCL 45»: se busca ese vehículo.
  if (datos.placa && campos.length === 1) return responder(`Buscando la patente ${datos.placa}.`, { tipo: "buscar", consulta: datos.placa });
  return dudar("No te entendí bien. ¿Qué necesitas? Puedes decir, por ejemplo, «nueva orden, cliente Juan Pérez, patente BBCL 45», «buscar BBCL 45» o hacerme una pregunta.");
}
