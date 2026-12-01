/*
 * Voz instalada en la app, del lado del navegador: prepara el texto, pide el sonido y lo reproduce.
 * Suena igual en cualquier navegador, porque no usa sus voces.
 */

export const VOCES_APP = [1, 2, 3, 4, 5] as const;
export type NumeroVoz = (typeof VOCES_APP)[number];
/** La que se usa si no se ha elegido otra. */
export const VOZ_INICIAL: NumeroVoz = 1;
export const MAX_FRASE = 260;

export const uriVozApp = (n: NumeroVoz) => `app:${n}`;
export function numeroVozApp(uri: string): NumeroVoz | null {
  const n = Number(/^app:(\d)$/.exec(uri)?.[1]);
  return VOCES_APP.find((v) => v === n) ?? null;
}

export function leerPeticionVoz(x: unknown): { texto: string; voz: NumeroVoz } | null {
  const o = x as { texto?: unknown; voz?: unknown } | null;
  const voz = VOCES_APP.find((v) => v === o?.voz);
  if (!voz || typeof o?.texto !== "string" || o.texto.length > MAX_FRASE) return null;
  const texto = o.texto.replace(/\s+/g, " ").trim();
  return /[\p{L}\d]/u.test(texto) ? { texto, voz } : null;
}

// --- Texto que se lee bien ---

const UNIDADES = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".split(" ");
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CIENTOS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

function hastaMil(n: number): string {
  if (n === 100) return "cien";
  const c = Math.floor(n / 100);
  const resto = n % 100;
  const partes = c ? [CIENTOS[c]] : [];
  if (resto && resto < 30) partes.push(UNIDADES[resto]);
  else if (resto) partes.push(DECENAS[Math.floor(resto / 10)] + (resto % 10 ? ` y ${UNIDADES[resto % 10]}` : ""));
  return partes.join(" ");
}
/** «Uno» pasa a «un» antes de mil, millones o un nombre: «veintiún mil». */
const corto = (t: string) => t.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");

export function enPalabras(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0 || n >= 1e12) return String(n);
  if (n === 0) return "cero";
  const millones = Math.floor(n / 1e6);
  const miles = Math.floor((n % 1e6) / 1000);
  const resto = n % 1000;
  return [
    millones === 1 ? "un millón" : millones ? `${corto(enPalabras(millones))} millones` : "",
    miles === 1 ? "mil" : miles ? `${corto(hastaMil(miles))} mil` : "",
    resto ? hastaMil(resto) : "",
  ].filter(Boolean).join(" ");
}

const LETRAS: Record<string, string> = {
  A: "a", B: "be", C: "ce", D: "de", E: "e", F: "efe", G: "ge", H: "hache", I: "i", J: "jota", K: "ka", L: "ele", M: "eme", N: "ene", Ñ: "eñe", O: "o", P: "pe", Q: "cu",
  R: "erre", S: "ese", T: "te", U: "u", V: "ve", W: "doble ve", X: "equis", Y: "ye", Z: "zeta",
};
const letras = (t: string) => [...t].map((l) => LETRAS[l] ?? l).join(" ");
const cifras = (t: string) => [...t].map((d) => UNIDADES[Number(d)]).join(" ");
/** Terminan en «a», pero son masculinas. */
const MASCULINAS = /^(?:d[ií]as?|problemas?|sistemas?|programas?|esquemas?|diagramas?|gramas?|kilogramas?)$/i;

/** No terminan en «a», pero son femeninas. */
const FEMENINAS = /^(?:fotos?|motos?|[oó]rden(?:es)?|ve(?:z|ces)|llaves?|partes?|se[ñn]al(?:es)?|revisi[oó]n(?:es)?|luz|luces)$/i;

/** Pasa números, horas, letras sueltas y códigos a palabras, para que cualquier voz los lea igual. */
export function textoParaVozApp(texto: string): string {
  return texto
    // «5W-30»
    .replace(/\b(\d{1,2})W-?(\d{2})\b/g, (_, a: string, b: string) => `${enPalabras(Number(a))} doble ve ${enPalabras(Number(b))}`)
    // «P0420»
    .replace(/\b([PBCU])(\d{4})\b/g, (_, l: string, n: string) => `${letras(l)}, ${cifras(n)}`)
    // «B B C L», que es como se deletrea una patente.
    .replace(/(?<![\p{L}\d])\p{Lu}(?: \p{Lu})+(?![\p{L}\d])/gu, (t) => letras(t.replace(/ /g, "")))
    .replace(/\b(\d{1,2}):([0-5]\d)\b/g, (_, h: string, m: string) => (Number(m) ? `${enPalabras(Number(h))} y ${enPalabras(Number(m))}` : enPalabras(Number(h))))
    .replace(/(?<=\b(?:a|la|las) )uno(?= y |\b)/g, "una")
    .replace(/(\d)\s*%/g, "$1 por ciento")
    // Desde aquí, «85.000» es ochenta y cinco mil y «7,5» es siete coma cinco.
    .replace(/(?<![\p{L}\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,3}))?(?![\p{L}\d])(?= ?(\p{L}+)?)/gu, (todo, entero: string, decimal: string | undefined, sigue: string | undefined) => {
      const limpio = entero.replace(/\./g, "");
      // Un número muy largo es un código o un teléfono.
      if (limpio.length > 12 || (limpio.length > 1 && limpio.startsWith("0"))) return cifras(limpio) + (decimal ? ` coma ${cifras(decimal)}` : "");
      let palabras = enPalabras(Number(limpio));
      if (decimal) return `${palabras} coma ${decimal.startsWith("0") ? cifras(decimal) : enPalabras(Number(decimal))}`;
      const femenina = sigue && (FEMENINAS.test(sigue) || (/as?$/i.test(sigue) && !MASCULINAS.test(sigue) && !/^(?:a|la|las|para|hasta|hacia|contra|era|ya)$/i.test(sigue)));
      if (femenina) palabras = palabras.replace(/cientos\b(?! mil)/g, "cientas").replace(/quinientos\b/g, "quinientas").replace(/veintiuno$/, "veintiuna").replace(/uno$/, "una");
      else if (sigue && !/^(?:y|o|de|a|en|con|por|para|al|del|la|las|el|los|que|es)$/i.test(sigue)) palabras = corto(palabras);
      return palabras;
    })
    .replace(/[·•]/g, ",")
    .replace(/\s+/g, " ")
    .trim();
}

/** Divide por frases, para empezar a hablar sin esperar toda la respuesta. */
export function dividirFrases(texto: string): string[] {
  const partes: string[] = [];
  const sumar = (t: string) => {
    const previa = partes[partes.length - 1];
    // Una frase muy corta, como «Listo.», se une a la siguiente. La primera no crece mucho, para que la voz empiece pronto.
    if (previa && previa.length < 18 && previa.length + t.length < 140) partes[partes.length - 1] = `${previa} ${t}`;
    else partes.push(t);
  };
  for (const frase of texto.split(/(?<=[.!?…])\s+/).map((f) => f.trim()).filter((f) => /[\p{L}\d]/u.test(f))) {
    let resto = frase;
    while (resto.length > MAX_FRASE) {
      const tramo = resto.slice(0, MAX_FRASE);
      const corte = Math.max(tramo.lastIndexOf(", "), tramo.lastIndexOf(": "));
      const donde = corte > 60 ? corte + 1 : tramo.lastIndexOf(" ") > 60 ? tramo.lastIndexOf(" ") : MAX_FRASE;
      sumar(resto.slice(0, donde).trim());
      resto = resto.slice(donde).trim();
    }
    if (resto) sumar(resto);
  }
  // Si la primera parte es larga, se corta en una coma para empezar a hablar antes.
  const primera = partes[0] ?? "";
  if (primera.length > 70) {
    const coma = primera.slice(0, 70).lastIndexOf(", ");
    if (coma >= 20) partes.splice(0, 1, primera.slice(0, coma + 1), primera.slice(coma + 2));
  }
  return partes;
}

// --- Sonido ---

let contexto: AudioContext | null = null;

function abrirSonido(): AudioContext {
  if (!contexto || contexto.state === "closed") contexto = new AudioContext();
  return contexto;
}

/** Los navegadores solo dejan sonar después de tocar la página, así que se prepara con el primer toque. */
export function prepararSonido(): () => void {
  const activar = () => void abrirSonido().resume().catch(() => {});
  const eventos = ["pointerdown", "keydown"] as const;
  eventos.forEach((e) => window.addEventListener(e, activar, { passive: true }));
  return () => eventos.forEach((e) => window.removeEventListener(e, activar));
}

const guardadas = new Map<string, Promise<ArrayBuffer>>();
const MAX_GUARDADAS = 40;

/** Las preguntas del ingreso se repiten: se guardan para responder al instante. */
function pedirSonido(texto: string, voz: NumeroVoz, token: string | undefined, signal: AbortSignal): Promise<ArrayBuffer> {
  const clave = `${voz}|${texto}`;
  const previa = guardadas.get(clave);
  if (previa) return previa;
  const pedido = (async () => {
    const r = await fetch("/api/hablar", {
      method: "POST", cache: "no-store", body: JSON.stringify({ texto, voz }), signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  })();
  guardadas.set(clave, pedido);
  if (guardadas.size > MAX_GUARDADAS) guardadas.delete(guardadas.keys().next().value!);
  // Una falla o un pedido cancelado no se guarda.
  pedido.catch(() => guardadas.delete(clave));
  return pedido;
}

export type FinVozApp = "completa" | "cortada" | "fallo";

/** Dice el texto frase por frase. Mientras suena una, prepara la siguiente. */
export async function decirConVozApp(texto: string, voz: NumeroVoz, signal: AbortSignal, token?: string): Promise<FinVozApp> {
  const frases = dividirFrases(textoParaVozApp(texto));
  if (!frases.length) return "completa";
  let empezo = false;
  try {
    const salida = abrirSonido();
    // Si el navegador no deja sonar, no se queda esperando.
    if (salida.state !== "running") await Promise.race([salida.resume(), new Promise((r) => setTimeout(r, 1500))]);
    if ((salida.state as string) !== "running") return signal.aborted ? "cortada" : "fallo";
    let proxima: Promise<ArrayBuffer> | null = pedirSonido(frases[0], voz, token, signal);
    for (let i = 0; i < frases.length; i++) {
      const datos = await proxima!;
      if (signal.aborted) return "cortada";
      proxima = i + 1 < frases.length ? pedirSonido(frases[i + 1], voz, token, signal) : null;
      // Si falla mientras suena la frase actual, se revisa al llegar su turno.
      proxima?.catch(() => {});
      // Se usa una copia porque el navegador vacía los datos al leerlos.
      const sonido = await salida.decodeAudioData(datos.slice(0));
      if (signal.aborted) return "cortada";
      empezo = true;
      await reproducir(salida, sonido, signal);
      if (signal.aborted) return "cortada";
    }
    return "completa";
  } catch {
    // Si falla a mitad de camino, el resto ya está escrito. Repetirlo todo con otra voz confundiría.
    return signal.aborted || empezo ? "cortada" : "fallo";
  }
}

function reproducir(salida: AudioContext, sonido: AudioBuffer, signal: AbortSignal): Promise<void> {
  return new Promise((listo) => {
    const fuente = salida.createBufferSource();
    fuente.buffer = sonido;
    fuente.connect(salida.destination);
    const terminar = () => {
      clearTimeout(reloj);
      signal.removeEventListener("abort", cortar);
      fuente.disconnect();
      listo();
    };
    const cortar = () => {
      fuente.onended = null;
      try {
        fuente.stop();
      } catch {
        // Ya había terminado.
      }
      terminar();
    };
    fuente.onended = terminar;
    // Si el equipo se suspende, el navegador puede no avisar que terminó.
    const reloj = setTimeout(cortar, sonido.duration * 1000 + 5000);
    signal.addEventListener("abort", cortar);
    fuente.start();
  });
}
