import { explicarCodigo, type InfoCodigo } from "./codigos";
import { MAX_UBICACIONES } from "./escaner";
import { sitioDe, VALOR_TECNICO } from "./fuentes";
import { normalizar } from "./texto";
import { NOMBRE_CATEGORIA_GUIA, NOMBRE_TIPO, type CategoriaGuia, type DatoGuia, type Guia, type Vehiculo } from "./tipos";

/* Guías de reparación: cómo se escriben los pasos, cómo se buscan y cuáles sirven para cada vehículo. */

export const MAX_PASOS = 20_000;
export const MAX_DATOS = 40;
export const MAX_FOTOS_GUIA = 20;

export interface Paso {
  texto: string;
  /** «Ojo: no abrir la tapa en caliente». Se destaca. */
  aviso: boolean;
  /** Número del paso. Los avisos no se cuentan. */
  numero: number;
}

const AVISO = /^(?:ojo|importante|cuidado|precauci[oó]n|atenci[oó]n|nota)\b\s*[:!,.-]?\s*/i;
/** Lo que la persona ya numeró o marcó: «1.», «2)», «-», «•». */
const MARCA = /^(?:\d{1,3}\s*[.)-]|[-•*·])\s+/;

/** Un paso por línea. Las líneas vacías se ignoran. */
export function pasosDe(texto: string): Paso[] {
  let numero = 0;
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim().replace(MARCA, "").trim())
    .filter(Boolean)
    .map((linea) => {
      const aviso = AVISO.test(linea);
      return { texto: linea, aviso, numero: aviso ? 0 : ++numero };
    });
}

/** «Kia Morning 2011–2020 · 1.0» o «Todos los vehículos». */
export function paraQuien(g: Pick<Guia, "marca" | "modelo" | "anio_desde" | "anio_hasta" | "tipo" | "motor">): string {
  const anios =
    g.anio_desde && g.anio_hasta ? (g.anio_desde === g.anio_hasta ? `${g.anio_desde}` : `${g.anio_desde}–${g.anio_hasta}`) : g.anio_desde ? `desde ${g.anio_desde}` : g.anio_hasta ? `hasta ${g.anio_hasta}` : "";
  const vehiculo = [g.marca, g.modelo, anios].filter(Boolean).join(" ");
  const tipo = g.tipo ? NOMBRE_TIPO[g.tipo] : "";
  const partes = [vehiculo || (tipo ? `Todos los ${tipo.toLowerCase()}` : ""), vehiculo && tipo ? tipo : "", g.motor ? `Motor ${g.motor}` : ""].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Todos los vehículos";
}

export const esGeneral = (g: Pick<Guia, "marca" | "modelo" | "tipo">) => !g.marca && !g.modelo && !g.tipo;

const clave = (t: string | null | undefined) => normalizar(t ?? "").replace(/[^a-z0-9]/g, "");

/** Todo el texto de la guía, para buscar en él. */
function textoDe(g: Guia): string {
  return normalizar(
    [g.titulo, g.marca, g.modelo, g.motor, g.categoria && NOMBRE_CATEGORIA_GUIA[g.categoria], g.tipo && NOMBRE_TIPO[g.tipo], g.pasos, g.repuestos, g.herramientas, ...g.datos.flatMap((d) => [d.nombre, d.valor])]
      .filter(Boolean)
      .join(" "),
  );
}

export interface Filtros {
  texto: string;
  categoria: CategoriaGuia | "";
  /** Una marca, «general» para las que sirven a todos, o vacío para todas. */
  marca: string;
}

/** Las fijadas primero, después las editadas hace menos. Cada palabra buscada debe aparecer, pero no importa el orden. */
export function buscarGuias(guias: Guia[], { texto, categoria, marca }: Filtros): Guia[] {
  const palabras = normalizar(texto).split(/\s+/).filter((p) => p.length > 0);
  return guias
    .filter((g) => !categoria || g.categoria === categoria)
    .filter((g) => !marca || (marca === "general" ? !g.marca : clave(g.marca) === clave(marca)))
    .filter((g) => {
      if (!palabras.length) return true;
      const todo = textoDe(g);
      return palabras.every((p) => todo.includes(p));
    })
    .sort((a, b) => Number(b.fijada) - Number(a.fijada) || Date.parse(b.editado_en ?? b.creado_en) - Date.parse(a.editado_en ?? a.creado_en));
}

/** Las marcas que tienen guías, en orden alfabético. Si se escribió de dos formas, queda la primera. */
export function marcasDeGuias(guias: Guia[]): string[] {
  const unicas = new Map<string, string>();
  for (const g of guias) if (g.marca && !unicas.has(clave(g.marca))) unicas.set(clave(g.marca), g.marca);
  return [...unicas.values()].sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * Las guías que sirven para este vehículo, de la más a la menos específica.
 * Las generales no se muestran aquí: aparecerían en todos los vehículos.
 */
export function guiasPara(v: Pick<Vehiculo, "marca" | "modelo" | "anio" | "tipo">, guias: Guia[]): Guia[] {
  const puntaje = (g: Guia): number => {
    if (esGeneral(g)) return 0;
    if (g.marca && clave(g.marca) !== clave(v.marca)) return 0;
    if (g.modelo) {
      const a = clave(g.modelo);
      const b = clave(v.modelo);
      // «Hilux» sirve para «Hilux Revo», y al revés.
      if (!a || !b || !(a.startsWith(b) || b.startsWith(a))) return 0;
    }
    if (g.tipo && g.tipo !== v.tipo) return 0;
    if (v.anio && ((g.anio_desde && v.anio < g.anio_desde) || (g.anio_hasta && v.anio > g.anio_hasta))) return 0;
    return (g.marca ? 4 : 0) + (g.modelo ? 4 : 0) + (g.anio_desde || g.anio_hasta ? 2 : 0) + (g.tipo ? 1 : 0);
  };
  return guias
    .map((g) => ({ g, p: puntaje(g) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || Number(b.g.fijada) - Number(a.g.fijada) || a.g.titulo.localeCompare(b.g.titulo, "es"))
    .map((x) => x.g);
}

/** «45 min» o «1 h 30 min». */
export function textoTiempo(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/** Lee un año escrito. null si está vacío o no es válido. */
export function leerAnio(texto: string): number | null {
  const n = Number(texto.replace(/\D/g, ""));
  return n >= 1950 && n <= 2100 ? n : null;
}

/** Lo dictado queda con una oración por paso, para no tener que separarlo a mano. */
export function pasosDictados(texto: string): string {
  return texto
    .split(/(?<=[.!?])\s+/)
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => o.charAt(0).toUpperCase() + o.slice(1))
    .join("\n");
}

/** Agrega los pasos nuevos al final, cada uno en su línea. */
export const agregarPasos = (actuales: string, nuevos: string) => [actuales.trimEnd(), nuevos.trim()].filter(Boolean).join("\n");

/** Texto simple para enviar o leer en voz alta. */
export function textoDeGuia(g: Guia, conTitulo = true): string {
  const pasos = pasosDe(g.pasos).map((p) => (p.aviso ? `⚠️ ${p.texto}` : `${p.numero}. ${p.texto}`));
  return [
    conTitulo ? `*${g.titulo}*` : "",
    paraQuien(g),
    g.datos.length ? g.datos.map((d) => `${d.nombre}: ${d.valor}`).join("\n") : "",
    g.repuestos ? `Repuestos: ${g.repuestos}` : "",
    g.herramientas ? `Herramientas: ${g.herramientas}` : "",
    g.tiempo_min ? `Tiempo aproximado: ${textoTiempo(g.tiempo_min)}` : "",
    pasos.join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Para escuchar los pasos mientras se trabaja. */
export function lecturaDeGuia(g: Guia): string {
  const pasos = pasosDe(g.pasos).map((p) => (p.aviso ? `Atención: ${p.texto.replace(/^(?:ojo|importante|cuidado|precauci[oó]n|atenci[oó]n|nota)\b\s*[:!,.-]?\s*/i, "")}` : `Paso ${p.numero}. ${p.texto}`));
  const datos = g.datos.map((d) => `${d.nombre}: ${d.valor}.`);
  return [`${g.titulo}.`, ...datos, ...pasos].join(" ");
}

// --- El asistente responde con las guías ---

/** Palabras que no dicen de qué trabajo se habla. */
const VACIAS = new Set(
  ("a al como con cual cuales cuanto cuanta cuantos cuantas que para por sin del de los las una uno unos unas el la se le les lo me mi mis tu su sus es son " +
    "hay hace hacer hago hacen puedo puede debo tengo tiene lleva llevan usa usan usar va van guia guias paso pasos dime sabes necesito quiero saber ver abre " +
    "abrir abreme busca buscar buscame muestra muestrame mostrar lee leer leeme este esta ese esa esto eso auto autos carro vehiculo oye taller cambiar cambio " +
    "cambia cambiar revisar reviso reviso reparar reparo arreglar arreglo mas muy bien ahora hoy favor porfa sacar saco poner pongo y o en un e ensename " +
    "explicame ayudame ayuda tienes tengo hiciste hice anote anotaste mia mio nuestra nuestro").split(" "),
);

/** Lo que importa de la frase: las palabras con significado, recortadas para que «purgo» encuentre «purga». */
function palabrasClave(texto: string): string[] {
  const palabras = normalizar(texto).replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/);
  return [...new Set(palabras.filter((p) => p.length >= 3 && !VACIAS.has(p)).map((p) => (p.length >= 5 ? p.slice(0, Math.max(4, p.length - 2)) : p)))];
}

const palabrasDe = (t: string | null | undefined) => normalizar(t ?? "").replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/).filter(Boolean);
const aparece = (raiz: string, palabras: string[]) => palabras.some((p) => p.startsWith(raiz));

export interface RespuestaGuia {
  respuesta: string;
  ruta: string;
  /** Si el dato se guardó desde internet, su página. */
  fuente?: string;
}

const MAX_PASOS_HABLADOS = 12;
/** Palabras que dicen qué tipo de dato se pide, ya recortadas. */
const TIPO_DATO = /^(?:torq|apri|pres|capa|litr|medi|holg|codi)/;

/** Los pasos dichos de corrido. */
function pasosHablados(g: Guia): string {
  const pasos = pasosDe(g.pasos);
  if (!pasos.length) return `La guía «${g.titulo}» todavía no tiene pasos. La dejé abierta en pantalla.`;
  const dichos = pasos.slice(0, MAX_PASOS_HABLADOS).map((p) => (p.aviso ? `${p.texto.replace(/[.!]+$/, "")}.` : `Paso ${p.numero}: ${p.texto.replace(/[.!]+$/, "")}.`));
  const faltan = pasos.length - dichos.length;
  const datos = g.datos.length ? ` ${g.datos.map((d) => `${d.nombre}: ${d.valor}.`).join(" ")}` : "";
  return `Según tu guía «${g.titulo}»${esGeneral(g) ? "" : `, para ${paraQuien(g)}`}:${datos} ${dichos.join(" ")}${faltan > 0 ? ` Y ${faltan} ${faltan === 1 ? "paso más" : "pasos más"} en pantalla.` : ""}`;
}

/**
 * Responde con las guías del taller cuando se pide una guía o se pregunta cómo se hace un trabajo o un dato como un torque.
 * Devuelve null si no hay una guía que calce bien: entonces responde el asistente de siempre.
 */
export function responderConGuias(texto: string, guias: Guia[], vehiculo: Pick<Vehiculo, "marca" | "modelo" | "anio" | "tipo"> | null): RespuestaGuia | null {
  const norma = normalizar(texto).replace(/[¿¡?!.,;:"«»]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:oye|mira|ok|bueno|hola|disculpa) /, "");
  const explicita = /\bguias?\b/.test(norma);
  const comoSeHace = /^(?:como (?!(?:va|van|esta|estan|quedo|quedaron|anda|andan|vamos|le fue|te fue|me fue|se llama|me llamo)\b)|que pasos|cuales son los pasos|pasos (?:para|de)|explicame como|ensename (?:a|como)|como era)/.test(norma);
  const pideDato = /\b(?:torque|apriete|presion|capacidad|litros|medida|holgura|codigo|que aceite|cuanto aceite|que liquido|cuanto liquido|que refrigerante)\b/.test(norma)
    && /^(?:cual|cuales|cuanto|cuanta|que|dime|a cuanto|me dices|sabes)\b|\?\s*$/.test(`${norma}${/\?\s*$/.test(texto) ? "?" : ""}`);
  if (!explicita && !comoSeHace && !pideDato) return null;

  const claves = palabrasClave(norma);
  if (!claves.length) return explicita ? { respuesta: "Dime de qué trabajo es la guía. Por ejemplo: «abre la guía de purga de frenos».", ruta: "/guias" } : null;

  // Con un vehículo abierto, sirven las suyas y las generales, o las del vehículo que se nombra.
  const delVehiculo = new Set(vehiculo ? guiasPara(vehiculo, guias).map((g) => g.id) : []);
  const candidatas = guias.filter((g) => {
    if (!vehiculo || esGeneral(g) || delVehiculo.has(g.id)) return true;
    const nombres = [...palabrasDe(g.marca), ...palabrasDe(g.modelo)];
    return claves.some((c) => aparece(c, nombres));
  });

  if (pideDato) {
    // «Torque» dice qué dato se pide; «pinza» dice de qué. Lo segundo tiene que calzar.
    const sujeto = claves.filter((c) => !TIPO_DATO.test(c));
    const anio = Number(norma.match(/\b(19[5-9]\d|20\d\d)\b/)?.[1]) || null;
    let mejor: { g: Guia; d: DatoGuia; puntos: number } | null = null;
    for (const g of candidatas) {
      // El dato de un vehículo sirve solo para ese vehículo: abierto en pantalla o nombrado en la pregunta.
      if (!esGeneral(g) && !delVehiculo.has(g.id) && !nombraA(claves, g)) continue;
      if (anio && ((g.anio_desde && anio < g.anio_desde) || (g.anio_hasta && anio > g.anio_hasta))) continue;
      const deGuia = [...palabrasDe(g.titulo), ...palabrasDe(g.marca), ...palabrasDe(g.modelo), ...palabrasDe(g.motor)];
      for (const d of g.datos) {
        const nombre = palabrasDe(d.nombre);
        const enNombre = claves.filter((c) => aparece(c, nombre)).length;
        if (!enNombre || !sujeto.length) continue;
        const cubiertas = claves.filter((c) => aparece(c, nombre) || aparece(c, deGuia)).length;
        const deSujeto = sujeto.filter((c) => aparece(c, nombre) || aparece(c, deGuia)).length;
        if (!deSujeto || deSujeto / sujeto.length < 0.5) continue;
        const puntos = enNombre * 2 + cubiertas + (delVehiculo.has(g.id) ? 1 : 0);
        if (!mejor || puntos > mejor.puntos) mejor = { g, d, puntos };
      }
    }
    if (mejor) {
      const { g, d } = mejor;
      const donde = g.categoria === "datos" ? `tu ficha «${g.titulo}»` : `tu guía «${g.titulo}»${esGeneral(g) ? "" : `, para ${paraQuien(g)}`}`;
      const sitio = d.fuente ? sitioSeguro(d.fuente) : "";
      return { respuesta: `${d.nombre}: ${d.valor}. Según ${donde}.${sitio ? ` Lo guardaste de ${sitio}.` : ""}`, ruta: `/guias?id=${g.id}`, ...(d.fuente ? { fuente: d.fuente } : {}) };
    }
    if (!explicita && !comoSeHace) return null;
  }

  const puntuadas = candidatas
    .map((g) => {
      const titulo = palabrasDe(g.titulo);
      const vehiculoG = [...palabrasDe(g.marca), ...palabrasDe(g.modelo), ...palabrasDe(g.motor)];
      const resto = [...g.datos.flatMap((d) => palabrasDe(d.nombre)), ...palabrasDe(g.categoria ? NOMBRE_CATEGORIA_GUIA[g.categoria] : "")];
      const enTitulo = claves.filter((c) => aparece(c, titulo)).length;
      const cubiertas = claves.filter((c) => aparece(c, titulo) || aparece(c, vehiculoG) || aparece(c, resto)).length;
      // «Purga de frenos» calza mejor que «Purga de frenos ABS».
      const sobran = palabrasClave(g.titulo).filter((t) => !claves.some((c) => t.startsWith(c) || c.startsWith(t))).length;
      return { g, enTitulo, cubiertas, puntos: enTitulo * 3 + cubiertas + (delVehiculo.has(g.id) ? 1 : 0) - sobran * 0.5 };
    })
    .filter((x) => x.enTitulo > 0 && x.cubiertas / claves.length >= 0.5)
    .sort((a, b) => b.puntos - a.puntos || Number(b.g.fijada) - Number(a.g.fijada));

  if (!puntuadas.length) {
    if (!explicita) return null;
    return { respuesta: "No encontré una guía de eso. Puedes escribirla en Guías, con «Nueva guía».", ruta: "/guias" };
  }
  const [primera, segunda] = puntuadas;
  if (segunda && segunda.puntos === primera.puntos) {
    const iguales = puntuadas.filter((x) => x.puntos === primera.puntos).length;
    return { respuesta: `Encontré ${iguales} guías que calzan. Elige una en pantalla.`, ruta: `/guias?q=${encodeURIComponent(claves.join(" "))}` };
  }
  return { respuesta: pasosHablados(primera.g), ruta: `/guias?id=${primera.g.id}` };
}

export const sitioSeguro = (url: string) => {
  try {
    return sitioDe(url);
  } catch {
    return "";
  }
};

/** Se nombra el modelo de la guía (o la marca, si no tiene modelo). */
function nombraA(claves: string[], g: Pick<Guia, "marca" | "modelo">): boolean {
  const nombres = palabrasDe(g.modelo || g.marca).filter((p) => p.length >= 2);
  return nombres.length > 0 && nombres.every((n) => claves.some((c) => n.startsWith(c) || c.startsWith(n)) || /^\d+$/.test(n));
}

// --- Datos confirmados desde internet ---

export interface DatoNuevo {
  marca: string;
  modelo: string;
  anio: number | null;
  nombre: string;
  valor: string;
  /** La página de donde salió. */
  fuente: string;
}

export const MAX_DATOS_FICHA = 40;

export const tituloFicha = (d: Pick<DatoNuevo, "marca" | "modelo" | "anio">) =>
  `Datos técnicos: ${[d.marca.trim(), d.modelo.trim(), d.anio].filter(Boolean).join(" ")}`;

/**
 * Agrega el dato a la ficha de ese vehículo, o crea la ficha. Un dato con el mismo nombre se reemplaza.
 * Devuelve null si la ficha ya está llena.
 */
export function agregarDato(guias: Guia[], d: DatoNuevo): { id?: string; guia: Omit<Guia, "id" | "creado_en" | "editado_en"> } | null {
  const igual = (a: string | null, b: string) => normalizar(a ?? "").trim() === normalizar(b).trim();
  const dato: DatoGuia = { nombre: d.nombre.trim().slice(0, 60) || "Dato", valor: d.valor.trim().slice(0, 200), fuente: d.fuente };
  const ficha = guias.find((g) => g.categoria === "datos" && igual(g.marca, d.marca) && igual(g.modelo, d.modelo) && g.anio_desde === d.anio && g.anio_hasta === d.anio);
  if (ficha) {
    const { id, creado_en: _c, editado_en: _e, ...resto } = ficha;
    const i = ficha.datos.findIndex((x) => igual(x.nombre, dato.nombre));
    if (i < 0 && ficha.datos.length >= MAX_DATOS_FICHA) return null;
    const datos = i >= 0 ? ficha.datos.map((x, j) => (j === i ? dato : x)) : [...ficha.datos, dato];
    return { id, guia: { ...resto, datos } };
  }
  return {
    guia: {
      titulo: tituloFicha(d).slice(0, 160), categoria: "datos", marca: d.marca.trim().slice(0, 60), modelo: d.modelo.trim().slice(0, 80) || null,
      anio_desde: d.anio, anio_hasta: d.anio, tipo: null, motor: null, pasos: "", datos: [dato], repuestos: null, herramientas: null,
      tiempo_min: null, fotos: [], archivos: [], zona: null, fijada: false,
    },
  };
}

/** Lo que se pidió, como nombre del dato: «¿Cuál es el torque de la culata del Hilux 2021?» → «Torque de la culata». */
export function nombreDeDato(pregunta: string, vehiculo: { marca?: string | null; modelo?: string | null; anio?: number | null } | null): string {
  const sacar = new Set([...palabrasDe(vehiculo?.marca), ...palabrasDe(vehiculo?.modelo), String(vehiculo?.anio ?? "")].filter(Boolean));
  let t = pregunta
    .replace(/[¿?¡!.,;:"«»]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:oye|mira|dime|sabes|me dices)\s+/i, "")
    .replace(/^(?:cu[aá]l(?:es)?\s+(?:es|son|era)|cu[aá]nt[oa]s?(?:\s+(?:es|lleva|llevan|va|van|tiene|son))?|a\s+cu[aá]nto\s+(?:va|van|se\s+aprieta|se\s+aprietan)|qu[eé](?:\s+(?:es|son))?)\s+/i, "")
    .replace(/^(?:el|la|los|las)\s+/i, "")
    // «aceite lleva la caja» → «aceite de la caja».
    .replace(/\s+(?:lleva|llevan|usa|usan|ocupa|ocupan|tiene|tienen)\s+(?:(el)|(la|los|las))\s+/i, (_, el, otro) => (el ? " del " : ` de ${otro} `));
  const palabras = t.split(" ").filter((p) => !sacar.has(normalizar(p)) && !/^(?:19|20)\d\d$/.test(p));
  // Lo que queda colgando al final: «del», «de la», «para el auto».
  while (palabras.length > 1 && /^(?:de|del|la|el|los|las|para|en|un|una|auto|camioneta|camion|vehiculo|este|esta)$/.test(normalizar(palabras[palabras.length - 1]))) palabras.pop();
  t = palabras.join(" ");
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 60);
}

/** El valor que dio la respuesta: desde la primera medida hasta el fin de la frase, como «105 Nm» o «85 Nm y luego 90°». */
export function valorDeRespuesta(respuesta: string): string {
  const frases = respuesta.split(/(?<=[.!?])\s+/);
  const frase = frases.find((f) => VALOR_TECNICO.test(normalizar(f)));
  if (!frase) return "";
  // normalizar no cambia el largo del texto: las posiciones sirven en la frase original.
  const global = new RegExp(VALOR_TECNICO.source, "g");
  const valores = [...normalizar(frase).matchAll(global)];
  const desde = frase.slice(valores[0].index).replace(/[.!?]+$/, "").trim();
  if (desde.length <= 80) return desde;
  return valores.slice(0, 4).map((m) => frase.slice(m.index, m.index + m[0].length)).join(", ").slice(0, 200);
}

/** Las palabras de un nombre aparecen completas y seguidas en el texto. */
const nombrado = (texto: string, nombre: string) => {
  const n = normalizar(nombre).replace(/[^a-z0-9ñ]+/g, " ").trim();
  return n.length >= 2 && ` ${normalizar(texto).replace(/[^a-z0-9ñ]+/g, " ")} `.includes(` ${n} `);
};

/** De una lista de marcas o modelos, el nombrado en el texto. Si calzan varios, el más largo: «Grand Vitara» antes que «Vitara». */
export function nombradoEn(texto: string, nombres: string[]): string | null {
  return nombres.filter((n) => nombrado(texto, n)).sort((a, b) => b.length - a.length)[0] ?? null;
}

export const anioEn = (texto: string) => Number(normalizar(texto).match(/\b(19[5-9]\d|20\d\d)\b/)?.[1]) || null;

/** Las guías que nombran el código o hablan del mismo sistema. Cada palabra o frase se busca completa. */
export function guiasDelCodigo(info: InfoCodigo, guias: Guia[]): Guia[] {
  const buscadas = [info.codigo, ...(info.familia?.buscar ?? [])].map((b) => normalizar(b));
  return guias
    .filter((g) => {
      const texto = ` ${normalizar(textoDeGuia(g)).replace(/[^a-z0-9ñ]+/g, " ")} `;
      return buscadas.some((b) => texto.includes(` ${b} `));
    })
    .slice(0, 6);
}

type ParaGuias = Pick<Vehiculo, "marca" | "modelo" | "anio" | "tipo">;

/** Primero las guías que coinciden con los códigos; después las campañas y guías del vehículo. */
export function guiasDelEscaneo(v: ParaGuias | null, datos: { marca: string; modelo: string; anio: string }, codigos: string[], todas: Guia[]): Guia[] {
  // Las ubicaciones de piezas van aparte.
  todas = todas.filter((g) => g.categoria !== "ubicacion");
  // Si no está registrado, se usan la marca, el modelo y el año del informe.
  const delVehiculo = v ? guiasPara(v, todas) : datos.marca ? guiasPara({ marca: datos.marca, modelo: datos.modelo, anio: Number(datos.anio) || null, tipo: null as never }, todas) : [];
  // Del vehículo, las que hablan del mismo sistema. De las demás, solo las que nombran el código.
  const delCodigo = codigos.flatMap((c) => [...guiasDelCodigo(explicarCodigo(c), delVehiculo), ...guiasDelCodigo({ ...explicarCodigo(c), familia: null }, todas)]);
  return [...new Set([...delCodigo, ...delVehiculo])].slice(0, 8);
}

/** Las ubicaciones de piezas que el taller confirmó para este modelo. */
export function ubicacionesPara(v: ParaGuias | null, datos: { marca: string; modelo: string; anio: string }, todas: Guia[]): Guia[] {
  const lista = todas.filter((g) => g.categoria === "ubicacion" && g.marca);
  const elegidas = v ? guiasPara(v, lista) : datos.marca ? guiasPara({ marca: datos.marca, modelo: datos.modelo, anio: Number(datos.anio) || null, tipo: null as never }, lista) : [];
  return elegidas.slice(0, MAX_UBICACIONES);
}
