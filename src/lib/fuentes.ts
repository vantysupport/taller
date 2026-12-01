import { escaparRegex, normalizar } from "./texto";
import type { Cliente, Vehiculo } from "./tipos";

/*
 * Respuestas con información de internet.
 * Las páginas son datos de terceros: solo se usan como texto y nunca cambian nada en la app.
 */

export const MAX_PREGUNTA = 400;
export const MAX_FUENTES = 3;
const MAX_RESPUESTA = 1400;

export interface Fuente {
  titulo: string;
  url: string;
}

/** Una medida o capacidad, como «90 Nm» o «5W-30». */
export const VALOR_TECNICO =
  /\d+(?:[.,]\d+)*\s*(?:(?:a|-|–|y)\s*\d+(?:[.,]\d+)*\s*)?(?:n\s*[·.]?\s*m|psi|bar(?:es)?|kpa|lb|libras|kgf?|kilos|litros?|l|ml|mm|milimetros|cm|°\s*c|grados|v|voltios|volts?|ohms?|amperes?|amperios|km|kilometros|rpm|newtons?)(?![a-z0-9])|\b\d+w-?\d+\b/;

// --- Lo que se pregunta ---

const EN_INTERNET = /\b(?:en|por|de) (?:el |la )?(?:internet|web|google|red)\b/;
const INFORMA = /^(?:(?:me )?(?:puedes|podrias) )?(?:explica(?:r|me|rme)?|recomienda(?:me)?|recomendar(?:me)?|ensena(?:r|me|rme)?|traduce(?:me)?|traducir(?:me)?|investiga(?:r|me)?|averigua(?:r|me)?)\b/;
/** Habla de lo que hizo o tiene este taller. */
const DEL_TALLER =
  /\b(?:hice|hicimos|cobre|cobramos|cobrado|gaste|gastamos|gane|ganamos|vendi|atendi|recibi|recibimos|tengo|tenemos|debe|deben|mi|mis|nuestr[oa]s?|taller|clientes?|client[ea]|citas?|orden(?:es)?|notas?|historial)\b/;
const DE_AFUERA = /\b(?:en|de) (?:todo )?(?:chile|el mundo|el pais|el mercado|latinoamerica|sudamerica|santiago)\b/;

const sinCortesia = (texto: string) => texto.replace(/^[\s¿¡]*(?:(?:oye|hola|ok|bueno|por favor|ya)[\s,]+)+/i, "").trim();

/** «Busca en internet…» o «Explícame…». Devuelve lo que se pregunta, o null si no está claro que sea sobre algo de afuera. */
export function pideInformacion(texto: string): string | null {
  const limpio = sinCortesia(texto.normalize("NFC").replace(/\s+/g, " ").trim());
  const norma = normalizar(limpio).replace(/^[\s¿¡]+/, "");
  if (leerComparacion(texto) !== null) return null;
  if (EN_INTERNET.test(norma)) {
    // «El cliente vio en internet que…» cuenta algo: no es un pedido.
    if (!/[¿?]/.test(texto) && !/^(?:(?:me )?(?:puedes|podrias) )?(?:busca|buscar|buscame|mira|revisa|consulta|averigua|investiga|encuentra|dime|explica|que|cual|cuanto|como|donde|cuando|quien)\w*\b/.test(norma)) return null;
    const pregunta = limpio
      .replace(/^[¿¡\s]*(?:(?:me\s+)?(?:puedes|podr[ií]as)\s+)?(?:b[uú]sca(?:r|me)?|mira|revisa|consulta|aver[ií]gua(?:r)?|investiga(?:r)?|encuentra)\s+/i, "")
      .replace(/\s*\b(?:en|por|de)\s+(?:el\s+|la\s+)?(?:internet|web|google|red)\b[\s,:]*/i, " ")
      .replace(/^[\s,:]+/, "").replace(/\s+([?.!])/g, "$1").trim();
    return pregunta.replace(/[^\p{L}\d]/gu, "").length >= 3 ? pregunta : null;
  }
  return INFORMA.test(norma) && !DEL_TALLER.test(norma) ? limpio : null;
}

/** «¿Cuántos autos hay en Chile?» no pregunta por los del taller. */
export const preguntaDeAfuera = (texto: string) => /[¿?]/.test(texto) && DE_AFUERA.test(normalizar(texto)) && !DEL_TALLER.test(normalizar(texto));

const COMPARA = /\b(?:compar[aeo]\w*|en comparacion|internet|mercado|otros talleres)\b/;
const PRECIO_PROPIO =
  /\b(?:lo que (?:cobre|cobro|cobramos)|cuanto (?:cobre|cobro|cobramos)|(?:mi|mis|nuestros?) precios?|el precio que (?:cobre|cobro))\s+(?:por|de|del|para|en)\s+(?:(?:el|la|los|las|un|una)\s+)?(.+?)(?=,?\s+(?:y\s+)?(?:compar\w*|en comparacion|con|frente|respecto|versus|vs|contra|en el mercado|en internet)\b|\s*[?.!,]|$)/;

/** «Compara lo que cobré por cambiar pastillas con internet». Devuelve el trabajo, "" si mezcla otra cosa o null si no compara. */
export function leerComparacion(texto: string): string | null {
  const limpio = texto.normalize("NFC").replace(/\s+/g, " ").trim();
  const norma = normalizar(limpio);
  if (!COMPARA.test(norma) || !DEL_TALLER.test(norma) || !(/[¿?]/.test(limpio) || /^(?:por favor,? )?compar/.test(norma))) return null;
  const m = PRECIO_PROPIO.exec(norma);
  if (!m) return "";
  const desde = m.index + m[0].length - m[1].length;
  return limpio.slice(desde, desde + m[1].length).trim();
}

/** Quita los datos personales que se pueden reconocer antes de enviar la pregunta a internet. */
export function limpiarPregunta(texto: string, d: { clientes: Pick<Cliente, "nombre">[]; vehiculos: Pick<Vehiculo, "placa" | "vin">[] } = { clientes: [], vehiculos: [] }): string {
  let limpio = texto.normalize("NFC").replace(/\s+/g, " ");
  const quitar = (regla: RegExp) => {
    // Las posiciones calzan porque `normalizar` conserva el largo.
    const huecos = [...normalizar(limpio).matchAll(regla)].reverse();
    for (const m of huecos) limpio = `${limpio.slice(0, m.index)} ${limpio.slice(m.index + m[0].length)}`;
  };
  quitar(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g);
  quitar(/(?<!\d)\d{1,2}\.?\d{3}\.?\d{3}\s?-\s?[\dk](?![a-z0-9])/g);
  quitar(/(?<!\d)(?:\+?56[\s-]?)?9(?:[\s-]?\d){8}(?!\d)/g);
  quitar(/\b(?=[a-z]*\d)(?=\d*[a-z])[a-hj-npr-z0-9]{17}\b/g);
  quitar(/\b(?:patente|placa)\s+(?:[a-z]{4}[\s·.-]*\d{2}|[a-z]{2}[\s·.-]*\d{4})(?![a-z0-9])/g);
  // Las patentes chilenas actuales solo usan consonantes.
  quitar(/\b[bcdfghjklprstvwxyz]{4}[·.-]?\d{2}\b/g);
  for (const v of d.vehiculos) {
    for (const propio of [v.placa, v.vin]) {
      const letras = (propio ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (letras.length >= 5) quitar(new RegExp(`(?<![a-z0-9])${[...letras].join("[\\s·.-]*")}(?![a-z0-9])`, "g"));
    }
  }
  // Un nombre solo puede ser otra cosa, como Julio: se quitan los nombres completos.
  for (const { nombre } of [...d.clientes].sort((a, b) => b.nombre.length - a.nombre.length)) {
    const partes = normalizar(nombre).split(/\s+/).filter(Boolean);
    if (partes.length >= 2) quitar(new RegExp(`(?<![a-z0-9])${partes.map(escaparRegex).join("\\s+")}(?![a-z0-9])`, "g"));
  }
  return limpio.replace(/\s+/g, " ").replace(/\s+([?.!,;:])/g, "$1").trim().slice(0, MAX_PREGUNTA);
}

// --- Lo que responde la IA ---

type Objeto = Record<string, unknown>;
const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);

/** Solo direcciones web normales y públicas. Devuelve null si no sirve. */
export function direccionSegura(x: unknown): string | null {
  if (typeof x !== "string" || x.length > 600) return null;
  try {
    const u = new URL(x);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || u.port) return null;
    if (!/^(?=.{4,253}$)(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname) || /(?:^|\.)(?:exa\.ai|localhost|local|internal)$/i.test(u.hostname)) return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}
export const sitioDe = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Las páginas que se abrieron, con su texto. Las que solo aparecieron en la búsqueda no son fuentes. */
export function leerPaginas(herramientas: unknown): { fuentes: Fuente[]; texto: string } {
  const titulos = new Map<string, string>();
  const abiertas = new Map<string, string>();
  for (const h of Array.isArray(herramientas) ? herramientas.filter(esObjeto) : []) {
    const resultados = esObjeto(h.search_results) && Array.isArray(h.search_results.results) ? h.search_results.results.filter(esObjeto) : [];
    const salida = typeof h.output === "string" ? h.output : "";
    for (const r of resultados) {
      const url = direccionSegura(r.url);
      if (!url) continue;
      const titulo = typeof r.title === "string" ? r.title.replace(/\s+/g, " ").trim() : "";
      if (h.name === "browser.search") titulos.set(url, titulo);
      else if (salida.replace(/^L\d+:.*URL:.*$/gm, "").trim().length > 80) abiertas.set(url, `${abiertas.get(url) ?? ""}\n${salida}`);
    }
  }
  return {
    fuentes: [...abiertas.keys()].slice(0, MAX_FUENTES).map((url) => ({ titulo: (titulos.get(url) || sitioDe(url)).slice(0, 120), url })),
    // Cada línea empieza con su número, que no es parte de la página.
    texto: [...abiertas.values()].join("\n").replace(/^L\d+: ?/gm, ""),
  };
}

/** Quita marcas de cita, enlaces y formato: los enlaces se muestran aparte y salen solo de las páginas abiertas. */
export function limpiarRespuesta(texto: string): string {
  return texto
    .replace(/【[^】]*】/g, "")
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/\*\*|__|`|^#+\s*/gm, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/<[^>]{0,200}>/g, " ")
    .replace(/\(\s*\)/g, "")
    .replace(/[‐-―]/g, "-")
    .replace(/[  ]/g, " ")
    .split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => (/[.!?:;,]$/.test(l) ? l : `${l}.`)).join(" ")
    .replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim().slice(0, MAX_RESPUESTA);
}

/** «45.000», «45,000» y «45000» son el mismo número. «7,5» y «7.5», también. */
function numeros(texto: string): string[] {
  return (texto.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => (/^\d{1,3}(?:[.,]\d{3})+$/.test(n) ? n.replace(/[.,]/g, "") : n.replace(/,/g, ".")).replace(/^0+(?=\d)/, ""));
}

const SIN_COMPROBAR = "No incluí una cifra porque no pude comprobarla en la página. Revísala en la fuente.";
const CON_MANUAL = "Compara las medidas con el manual de ese motor y versión.";
export const frasesDe = (texto: string) => texto.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/);

/** Deja solo las frases cuyas cifras aparecen en las páginas abiertas o en la pregunta. */
export function conRespaldo(respuesta: string, paginas: string, pregunta: string): string {
  const vistos = new Set([...numeros(paginas), ...numeros(pregunta)]);
  const frases = frasesDe(respuesta);
  const buenas = frases.filter((f) => {
    const todas = VALOR_TECNICO.test(normalizar(f)) || /[$€%]|\b(?:pesos|clp|usd|uf|dolar(?:es)?|euros?)\b/.test(normalizar(f));
    // Un número de una cifra suele contar cosas: «hay 3 causas».
    return numeros(f).every((n) => (!todas && n.length < 2) || vistos.has(n));
  });
  if (buenas.length < frases.length) buenas.push(SIN_COMPROBAR);
  if (buenas.some((f) => VALOR_TECNICO.test(normalizar(f)))) buenas.push(CON_MANUAL);
  return buenas.join(" ");
}
