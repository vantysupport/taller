import type { Contexto, DatosFicha } from "./acciones";
import { buscarModelo } from "./catalogo";
import { cuenta, interpretar } from "./interprete";
import { DATOS_VACIOS } from "./lectura";
import { anioValido, carroceriasDe } from "./seleccion";
import { mismoNombre, type ModeloSII } from "./sii";
import { miles, normalizar, placaBonita, placaLimpia, soloDigitos } from "./texto";
import { NOMBRE_TIPO, type Ficha, type TipoCliente, type TipoVehiculo, type TrabajoNuevo } from "./tipos";

/*
 * Ingreso conversado: la app pregunta lo que falta y el mecánico responde.
 * Las preguntas las decide este archivo, no la IA: son inmediatas, no gastan cuota y siempre piden lo necesario.
 */

export type Paso = "tipo" | "conocido" | "placa" | "registrado" | "cliente" | "vehiculo" | "carroceria" | "km" | "trabajos" | "confirmar";
/** Pasos que ya no se preguntan, porque se respondieron u omitieron. */
export type Hecho = Paso | "anio";

/** Lo que hace falta para preguntar, además de la ficha. */
export interface Entorno {
  /** Vehículo ya registrado con esa patente, por ejemplo «Toyota Hilux de Ana Soto». */
  registrado: string | null;
  /** Cliente ya registrado con ese nombre, por ejemplo «Ana Soto, con su Kia Rio». */
  conocido: string | null;
  carrocerias: TipoVehiculo[];
  fotos: number;
}

const faltaTelefono = (f: Ficha) => soloDigitos(f.telefono).length < 7;

export function siguientePaso(f: Ficha, hechos: ReadonlySet<Hecho>, e: Entorno): Paso {
  if (e.registrado) return "registrado";
  if (!f.cliente_tipo && !f.cliente_id && !hechos.has("tipo")) return "tipo";
  if (!f.placa.trim() && !hechos.has("placa")) return "placa";
  if (e.conocido && !hechos.has("conocido")) return "conocido";
  if (!f.nombre.trim() || faltaTelefono(f)) return "cliente";
  if (!f.marca.trim() || !f.modelo.trim() || (!anioValido(f.anio) && !hechos.has("anio"))) return "vehiculo";
  if (!f.tipo) return "carroceria";
  if (!f.km.trim() && !hechos.has("km")) return "km";
  if (!hechos.has("trabajos")) return "trabajos";
  return "confirmar";
}

/** "sedán, hatchback o SUV" */
function opciones(tipos: TipoVehiculo[]): string {
  const nombres = tipos.map((t) => (t === "suv" ? NOMBRE_TIPO[t] : NOMBRE_TIPO[t].toLowerCase()));
  return nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} o ${nombres.at(-1)}` : (nombres[0] ?? "");
}

export function resumenFicha(f: Ficha, fotos: number): string {
  const auto = [f.marca, f.modelo, f.anio].filter(Boolean).join(" ");
  return [
    `${f.nombre}, teléfono ${f.telefono}`,
    [auto, f.tipo && NOMBRE_TIPO[f.tipo].toLowerCase(), f.placa && `patente ${placaBonita(placaLimpia(f.placa))}`, f.km && `${miles(Number(soloDigitos(f.km)))} km`].filter(Boolean).join(", "),
    f.motivo && `Motivo: ${f.motivo.replace(/[.\s]+$/, "")}`,
    f.trabajos.length ? `${cuenta(f.trabajos.length)}: ${f.trabajos.map((t) => t.titulo).join("; ")}` : "Sin trabajos",
    fotos ? (fotos === 1 ? "1 foto" : `${fotos} fotos`) : "",
  ].filter(Boolean).join(". ") + ".";
}

export function pregunta(paso: Paso, f: Ficha, hechos: ReadonlySet<Hecho>, e: Entorno): string {
  switch (paso) {
    case "tipo":
      return "¿El cliente es nuevo o antiguo?";
    case "conocido":
      return `Encontré a ${e.conocido}. ¿Es el mismo cliente?`;
    case "placa":
      if (f.cliente_tipo === "antiguo") return "¿Cuál es su patente? Si no la sabes, di «omitir» y lo busco por su nombre.";
      return "¿Cuál es la patente? Dímela o tómale una foto. Si no la tienes, di «omitir».";
    case "registrado":
      return `La patente ${placaBonita(placaLimpia(f.placa))} ya está registrada: ${e.registrado}. ¿Uso esos datos?`;
    case "cliente":
      if (!f.nombre.trim() && f.cliente_tipo === "antiguo") return "¿Cómo se llama el cliente?";
      if (!f.nombre.trim()) return faltaTelefono(f) ? "¿Cómo se llama el cliente y cuál es su teléfono?" : "¿Cómo se llama el cliente?";
      return `¿Cuál es el teléfono de ${f.nombre.split(" ")[0]}?`;
    case "vehiculo": {
      const sinAnio = !anioValido(f.anio) && !hechos.has("anio");
      if (!f.marca.trim()) return sinAnio ? "¿Qué marca, modelo y año es?" : "¿Qué marca y modelo es?";
      if (!f.modelo.trim()) return sinAnio ? `¿Qué modelo de ${f.marca} es y de qué año?` : `¿Qué modelo de ${f.marca} es?`;
      return `¿De qué año es el ${f.marca} ${f.modelo}? Si no sabes, di «omitir».`;
    }
    case "carroceria":
      return e.carrocerias.length > 1 ? `¿Es ${opciones(e.carrocerias)}?` : "¿Qué carrocería es? Por ejemplo, sedán, SUV, pickup o furgón.";
    case "km":
      return "¿Cuántos kilómetros tiene? Si no sabes, di «omitir».";
    case "trabajos":
      return f.trabajos.length || f.motivo ? "¿Algo más? Si terminaste, di «nada más»." : "¿Qué falla tiene o qué hay que hacer? También puedes tomar una foto.";
    case "confirmar":
      return `Revisemos. ${resumenFicha(f, e.fotos)} ¿Creo la orden?`;
  }
}

/** Botones para responder sin hablar. */
export function respuestasRapidas(paso: Paso, f: Ficha, e: Entorno): string[] {
  switch (paso) {
    case "tipo":
      return ["Nuevo", "Antiguo"];
    case "conocido":
      return ["Sí", "No"];
    case "placa":
    case "km":
      return ["Omitir"];
    case "vehiculo":
      return f.marca && f.modelo ? ["Omitir"] : [];
    case "registrado":
      return ["Sí, usarlos", "No"];
    case "carroceria":
      return e.carrocerias.length > 1 ? e.carrocerias.map((t) => NOMBRE_TIPO[t]) : ["Sedán", "Hatchback", "SUV", "Camioneta pickup"];
    case "trabajos":
      return ["Nada más"];
    case "confirmar":
      return ["Sí, crear orden", "Corregir"];
    default:
      return [];
  }
}

export type Respuesta =
  | { tipo: "terminar" | "repetir" | "omitir" | "si" | "no" | "nada" }
  | { tipo: "datos"; datos: DatosFicha; trabajos: TrabajoNuevo[] }
  /** Dijo si es nuevo o antiguo. Pudo agregar otros datos. */
  | { tipo: "cliente"; valor: TipoCliente; datos: DatosFicha | null; trabajos: TrabajoNuevo[] }
  /** Frase libre: se procesa como cualquier dictado en la ficha. */
  | { tipo: "libre" };

const AFIRMA = /^(?:si|sip|claro|dale|ok|okey|correcto|exacto|perfecto|confirmo|ya|bueno|esta (?:bien|todo bien|correcto)|todo (?:bien|correcto)|asi es|(?:guarda|crea|usa|agrega)(?:r|la|lo|los|las)*)(?: (?:si|claro|dale|ya|correcto|perfecto|por favor|gracias|esta bien|todo|bien|usa(?:r|los|lo)*|agrega(?:r|los|lo)*|(?:guarda|crea)(?:r|la)*|la|orden|esos|los|datos))*$/;
const NIEGA = /^(?:no|nop|nada|nada mas|ningun[oa]?|eso es todo|eso seria todo|seria todo|solo eso|eso nomas|corregir|descartar?)(?: (?:no|gracias|nada mas|eso es todo|por ahora|los agregues|lo agregues|los uses|la crees|todavia|aun|quiero))*$/;
const TERMINA = /^(?:(?:cancela|para|termina|pausa|deten)(?:r|te|lo)?|detener(?:lo)?|salir|basta|deja(?:lo)? ahi|callate)(?: (?:por favor|ya|ahi|las|la|preguntas|todo))*$/;
const REPITE = /^(?:repite|repetir|repitelo|repiteme|otra vez|como|que dijiste|no (?:te )?(?:escuche|entendi))(?: (?:por favor|la|pregunta|otra vez))*$/;
const OMITE = /^(?:omit(?:e|ir|elo|irlo)|salta(?:r|lo)?|siguiente|pasa(?:r)?|despues|mas tarde|no (?:lo |la )?(?:se|tengo|trae|tiene|recuerdo|aparece)|ni idea|sin (?:patente|placa|kilometraje|ano|dato|datos))(?: (?:por favor|ahora|el|la|ese|dato|patente|placa|kilometraje|ano|esa|aun|todavia|visible))*$/;

const frase = (texto: string) => normalizar(texto).replace(/[^a-z0-9]+/g, " ").trim();
export const afirma = (texto: string) => AFIRMA.test(frase(texto));
export const niega = (texto: string) => NIEGA.test(frase(texto));
export const omite = (texto: string) => OMITE.test(frase(texto));
export const termina = (texto: string) => TERMINA.test(frase(texto));

const LETRAS: Record<string, string> = {
  a: "A", be: "B", ve: "V", uve: "V", ce: "C", de: "D", e: "E", efe: "F", ge: "G", hache: "H", i: "I", jota: "J", ka: "K", ca: "K", ele: "L", eme: "M",
  ene: "N", o: "O", pe: "P", cu: "Q", erre: "R", ere: "R", ese: "S", te: "T", u: "U", equis: "X", ye: "Y", zeta: "Z",
  cero: "0", uno: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9",
};

const DECENAS: Record<string, number> = { veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const DIECES: Record<string, number> = {
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
};
const UNIDADES: Record<string, number> = { uno: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };

/** «cuarenta y cinco» → «45». Así se dicen los números de una patente. */
function numerosDichos(norma: string): string {
  return norma
    .replace(new RegExp(`\\b(${Object.keys(DECENAS).join("|")}) y (${Object.keys(UNIDADES).join("|")})\\b`, "g"), (_, d: string, u: string) => String(DECENAS[d] + UNIDADES[u]))
    .replace(new RegExp(`\\b(${[...Object.keys(DECENAS), ...Object.keys(DIECES)].join("|")})\\b`, "g"), (x) => String(DECENAS[x] ?? DIECES[x]));
}

/** Acepta «BBCL 45», «B-B-C-L-4-5», «be be ce ele cuatro cinco» y «be be ce ele cuarenta y cinco». Solo formatos chilenos completos. */
export function leerPatente(texto: string): string | null {
  const norma = numerosDichos(frase(texto))
    .replace(/\b(?:doble (?:ve|uve|u)|uve doble)\b/g, "w")
    .replace(/\b(?:y|i) griega\b/g, "y")
    .replace(/^(?:(?:la|es|su|mi|el|patente|placa|matricula|numero|dominio) )+/, "")
    .replace(/(?: por favor)$/, "");
  let placa = "";
  for (const parte of norma.split(" ")) {
    const signo = LETRAS[parte] ?? (/^(?:[a-z]{1,4}|[a-z]{0,4}\d{1,4})$/.test(parte) ? parte.toUpperCase() : null);
    if (signo === null) return null;
    placa += signo;
  }
  return /^(?:[A-Z]{4}\d{2}|[A-Z]{2}\d{4})$/.test(placa) ? placa : null;
}

/** Busca la patente dentro de una frase, como «el auto es BBCL 45, creo». Solo si aparece una sola. */
export function patenteEnFrase(texto: string): string | null {
  const directa = leerPatente(texto);
  if (directa) return directa;
  // «Tiene la patente be be ce ele 45»: se lee desde donde se nombra.
  const nombrada = /\b(?:patente|placa|matricula|dominio)\b(?: (?:es|era|seria|numero|de|del|auto|vehiculo|carro|la|el))*(.+)$/.exec(frase(texto));
  const despues = nombrada ? leerPatente(nombrada[1]) : null;
  if (despues) return despues;
  const halladas = [...numerosDichos(frase(texto)).matchAll(/(?<![a-z0-9])([a-z]{4} ?\d{2}|[a-z]{2} ?\d{4})(?![a-z0-9])/g)].map((m) => m[1].replace(/ /g, "").toUpperCase());
  return new Set(halladas).size === 1 ? halladas[0] : null;
}

/** «45 mil», «120.500», «como 98 000 kilómetros». */
export function leerKm(texto: string): string | null {
  const m = /(\d+)(\s*mil\b)?/.exec(normalizar(texto).replace(/(?<=\d)[.,\s](?=\d{3}(?!\d))/g, ""));
  const km = m ? Number(m[1]) * (m[2] ? 1000 : 1) : 0;
  return km > 0 && km < 5_000_000 ? String(km) : null;
}

export function leerAnio(texto: string): string | null {
  const completo = /\b(19[6-9]\d|20[0-4]\d)\b/.exec(normalizar(texto));
  if (completo) return completo[1];
  // «Es del 18»: solo si la respuesta es únicamente eso.
  const corto = /^(?:(?:es|el|del|de|ano) )*(\d{2})$/.exec(frase(texto))?.[1];
  return corto ? (Number(corto) <= 40 ? `20${corto}` : Number(corto) >= 60 ? `19${corto}` : null) : null;
}

/** Busca en la nómina del SII el modelo con el nombre más largo que aparezca completo en lo dicho. */
export function modeloEnTexto(modelos: ModeloSII[], texto: string): string | null {
  const palabras = frase(texto).split(" ");
  let mejor: string | null = null;
  let largo = 1;
  for (const { nombre } of modelos) {
    const objetivo = frase(nombre).replace(/ /g, "");
    if (objetivo.length <= largo) continue;
    for (let i = 0; i < palabras.length; i++) {
      let unido = "";
      for (let j = i; j < palabras.length && unido.length < objetivo.length; j++) unido += palabras[j];
      if (unido !== objetivo) continue;
      mejor = nombre;
      largo = objetivo.length;
      break;
    }
  }
  return mejor;
}

/** Si el modelo no está en el catálogo corto, se busca en la nómina del SII. */
export function afinarModelo(datos: DatosFicha, modelos: ModeloSII[], texto: string): DatosFicha {
  if (datos.marca && datos.modelo && (buscarModelo(datos.marca, datos.modelo) || modelos.some((m) => mismoNombre(m.nombre, datos.modelo!)))) return datos;
  const modelo = modeloEnTexto(modelos, texto);
  return modelo ? { ...datos, modelo } : datos;
}

/** Le agrega a una respuesta corta lo que se preguntó, para entenderla como un dictado completo. */
export function conPregunta(paso: Paso, texto: string, f: Ficha): string {
  if (paso === "placa") return `Patente ${texto}`;
  if (paso === "cliente") return f.nombre.trim() ? `Teléfono ${texto}` : `Cliente ${texto}`;
  if (paso === "vehiculo" && f.marca.trim() && !f.modelo.trim()) return `${f.marca} ${texto}`;
  return texto;
}

const FICHA: Contexto = { pantalla: "ficha", orden: null, faltantes: [], taller: [] };

/** Interpreta un dictado de la ficha y descarta lo que solo quedó como motivo por no entenderse. */
function dictado(texto: string): { datos: DatosFicha; trabajos: TrabajoNuevo[] } | null {
  const r = interpretar(texto, FICHA);
  const a = r.acciones[0];
  return a?.tipo === "completar_ficha" && !r.dudoso ? { datos: a.datos, trabajos: a.trabajos } : null;
}

/** Indica si los datos responden lo que se preguntó. */
export function responde(paso: Paso, d: DatosFicha, f: Ficha): boolean {
  if (paso === "placa") return d.placa !== null;
  if (paso === "cliente") return (!f.nombre.trim() && d.nombre !== null) || (faltaTelefono(f) && d.telefono !== null);
  if (paso === "vehiculo") return (!f.marca.trim() && d.marca !== null) || (!f.modelo.trim() && d.modelo !== null) || (!anioValido(f.anio) && d.anio !== null);
  if (paso === "carroceria") return d.tipo !== null && d.tipoDicho === true;
  if (paso === "km") return d.km !== null;
  return true;
}

/**
 * Si no se entiende todo lo transcrito, mira la última frase: a veces se agrega otra antes de «Omitir».
 * Solo acepta omitir, parar o repetir. Nunca toma un «sí» suelto como confirmación.
 */
export function leerRespuestaConRuido(paso: Paso, texto: string, f: Ficha, e: Entorno): Respuesta {
  const todo = leerRespuesta(paso, texto, f, e);
  if (todo.tipo !== "nada") return todo;
  const frases = texto.split(/(?<=[.!?])\s+/).filter((t) => frase(t));
  if (frases.length < 2) return todo;
  const ultima = leerRespuesta(paso, frases[frases.length - 1], f, e);
  return ultima.tipo === "omitir" || ultima.tipo === "terminar" || ultima.tipo === "repetir" ? ultima : todo;
}

/** Palabras que no van en un nombre: «uf, estoy apurado» es un comentario, no el nombre del cliente. */
const NO_ES_NOMBRE = /\b(?:estoy|estas|esta|estamos|soy|eres|es|son|era|tengo|tiene|tienes|hay|voy|vamos|quiero|puedo|necesito|creo|hoy|ayer|manana|ahora|aqui|alla|que|no|si|muy|super|uf|oh|ah|ya|pero|porque|eso|esto|donde|cuando|como|bien|mal|apurad[oa]s?|cansad[oa]s?|gracias|hola|sabe|se|nada|algo|todo|auto|carro|vehiculo|patente|telefono)\b/;
export const pareceNombre = (nombre: string) => !NO_ES_NOMBRE.test(frase(nombre)) && frase(nombre).split(" ").length <= 5;

export function leerRespuesta(paso: Paso, texto: string, f: Ficha, e: Entorno): Respuesta {
  const norma = frase(texto);
  if (!norma) return { tipo: "nada" };
  if (TERMINA.test(norma)) return { tipo: "terminar" };
  if (REPITE.test(norma)) return { tipo: "repetir" };
  if (paso === "tipo") {
    const antiguo = /\b(?:antigu[oa]|ya (?:es cliente|vino|ha venido)|conocid[oa]|de siempre|registrad[oa])\b/.test(norma);
    const nuevo = /\b(?:nuev[oa]|primera vez|no (?:es )?(?:antigu[oa]|ha venido|habia venido))\b/.test(norma);
    if (OMITE.test(norma)) return { tipo: "omitir" };
    // «No es nuevo» y «no es antiguo» dicen lo contrario de la palabra que nombran.
    const valor = /\bno es nuev[oa]\b/.test(norma) ? "antiguo" : nuevo ? "nuevo" : antiguo ? "antiguo" : null;
    if (!valor) return { tipo: "nada" };
    // «Nuevo» o «cliente antiguo» no son el nombre de nadie.
    const resto = texto.replace(/^[^,.;:]*?\b(?:nuev[oa]|antigu[oa]|primera vez)\b[\s,.;:]*(?:y\s+)?/i, "").trim();
    const extra = resto.length > 3 && resto !== texto.trim() ? (dictado(resto) ?? null) : null;
    const util = extra && Object.entries(extra.datos).some(([k, v]) => v && k !== "tipoDicho");
    return { tipo: "cliente", valor, datos: util ? extra.datos : null, trabajos: util ? extra.trabajos : [] };
  }
  if (paso === "registrado" || paso === "conocido") return AFIRMA.test(norma) ? { tipo: "si" } : NIEGA.test(norma) ? { tipo: "no" } : { tipo: "nada" };
  if (paso === "confirmar") return AFIRMA.test(norma) ? { tipo: "si" } : NIEGA.test(norma) ? { tipo: "no" } : { tipo: "libre" };
  if (paso === "trabajos") return NIEGA.test(norma) || OMITE.test(norma) || /^(?:listo|ya)$/.test(norma) ? { tipo: "no" } : { tipo: "libre" };
  if (OMITE.test(norma)) return { tipo: "omitir" };

  // Primero se lee como un dictado completo: pudo decir varios datos de una vez.
  const directo = dictado(texto);
  const guiado = conPregunta(paso, texto, f);
  const conAyuda = directo && responde(paso, directo.datos, f) && !(paso === "cliente" && !f.nombre.trim() && !directo.datos.nombre) ? directo : (dictado(guiado) ?? directo);
  const datos: DatosFicha = { ...(conAyuda?.datos ?? DATOS_VACIOS) };
  const trabajos = directo?.trabajos ?? [];

  if (paso === "placa") datos.placa = patenteEnFrase(texto) ?? datos.placa;
  if (paso === "cliente" && datos.nombre && !pareceNombre(datos.nombre)) datos.nombre = null;
  if (paso === "cliente" && faltaTelefono(f) && !datos.telefono) {
    // Al preguntar el teléfono, «9.8765.4321» también vale.
    datos.telefono = dictado(`Teléfono ${texto.replace(/(?<=\d)[.,]\s*(?=\d)/g, " ")}`)?.datos.telefono ?? null;
  }
  if (paso === "vehiculo") datos.anio ??= leerAnio(texto);
  if (paso === "km") datos.km ??= leerKm(texto);
  if (paso === "carroceria") {
    const nombrada = e.carrocerias.find((t) => norma.includes(frase(NOMBRE_TIPO[t])) || norma === frase(t)) ?? datos.tipo;
    const valida = nombrada && (!e.carrocerias.length || e.carrocerias.includes(nombrada));
    datos.tipo = valida ? nombrada : null;
    datos.tipoDicho = Boolean(valida);
  }
  return responde(paso, datos, f) ? { tipo: "datos", datos, trabajos } : { tipo: "nada" };
}

/** Qué se puede dejar en blanco. Los demás datos hacen falta para crear la orden. */
export function omitible(paso: Paso, f: Ficha): Hecho | null {
  if (paso === "tipo") return paso;
  if (paso === "placa" || paso === "km") return paso;
  return paso === "vehiculo" && f.marca.trim() && f.modelo.trim() ? "anio" : null;
}

export function carroceriasDeFicha(f: Ficha, modelos: ModeloSII[]): TipoVehiculo[] {
  return carroceriasDe(modelos.find((m) => mismoNombre(m.nombre, f.modelo)), anioValido(f.anio));
}

/** Hay un borrador que no se ha guardado. */
export const fichaIniciada = (f: Ficha) => Boolean(f.cliente_id || f.nombre.trim() || f.telefono.trim() || f.placa.trim() || f.marca.trim() || f.motivo.trim() || f.trabajos.length);
