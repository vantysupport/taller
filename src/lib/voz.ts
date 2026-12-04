import { create } from "zustand";
import { supabase } from "./repo";
import { decirConVozApp, numeroVozApp, uriVozApp, VOZ_INICIAL, type NumeroVoz } from "./vozApp";

/*
 * Voz del asistente, sin costo.
 * La instalada en la app suena igual en todos los navegadores. También se pueden usar las naturales de Edge, como Lorenzo.
 */
type VozBasica = Pick<SpeechSynthesisVoice, "name" | "lang" | "voiceURI" | "localService">;

const CLAVE = "repar-mecanic-voz";

// El navegador no informa si una voz es masculina, así que se reconoce por su nombre.
const MASCULINAS =
  /(?:^|\s)(?:Lorenzo|Jorge|Tom[aá]s|Gonzalo|[AÁ]lvaro|Alonso|Emilio|Luis|Manuel|Juan|Andr[eé]s|Carlos|Federico|Roberto|V[ií]ctor|Mario|Rodrigo|Mateo|Sebasti[aá]n|Marcelo|Javier|Ra[uú]l|Pablo|Diego|Microsoft Alex)(?=\s|$)/i;
export const esMasculina = (v: VozBasica) => MASCULINAS.test(v.name);

/** Primero voces masculinas. Entre ellas, mientras más alto el puntaje, más humana y más cercana al español de Chile. */
export function puntajeVoz(v: VozBasica): number {
  const idioma = v.lang.replace("_", "-").toLowerCase();
  if (!/^es(-|$)/.test(idioma)) return -1;
  let puntos = 0;
  if (esMasculina(v)) puntos += 200;
  if (/natural|neural/i.test(v.name)) puntos += 100;
  else if (/premium|enhanced|mejorada/i.test(v.name)) puntos += 70;
  else if (/google|siri/i.test(v.name)) puntos += 50;
  if (idioma === "es-cl") puntos += 30;
  else if (idioma === "es-es" || idioma === "es") puntos += 0;
  else puntos += 12; // Otra variante latinoamericana.
  return puntos;
}

export function ordenarVoces<T extends VozBasica>(voces: T[]): T[] {
  return voces
    .filter((v) => puntajeVoz(v) >= 0)
    .sort((a, b) => puntajeVoz(b) - puntajeVoz(a) || a.name.localeCompare(b.name, "es"));
}

export const esNatural = (v: VozBasica) => /natural|neural/i.test(v.name);

/** Las únicas voces que se usan. Las antiguas, como Raúl y Sabina de Windows, suenan robóticas y quedan fuera. */
export const vocesHumanas = <T extends VozBasica>(voces: T[]): T[] =>
  ordenarVoces(voces).filter((v) => esNatural(v) || /premium|enhanced|mejorada/i.test(v.name));

/**
 * La voz natural elegida a mano o, si no hay, la mejor. Si quedó guardada una robótica, se ignora.
 * Sin una voz natural, se responde por escrito.
 */
export function vozParaHablar<T extends VozBasica>(voces: T[], uri = ""): T | null {
  const humanas = vocesHumanas(voces);
  return humanas.find((v) => v.voiceURI === uri) ?? humanas[0] ?? null;
}

/** null mientras se consulta si la voz está instalada. */
export const useVozApp = create<{ disponible: boolean | null }>(() => ({ disponible: null }));

export async function consultarVozApp() {
  try {
    const r = await fetch("/api/hablar", { cache: "no-store" });
    const datos = r.ok ? ((await r.json()) as { disponible?: unknown }) : null;
    useVozApp.setState({ disponible: datos?.disponible === true });
  } catch {
    useVozApp.setState({ disponible: false });
  }
}

export type Eleccion<T extends VozBasica = VozBasica> = { app: NumeroVoz } | { voz: T };

/** La voz elegida. Si no hay o ya no existe, la instalada y después la mejor del navegador. null: se responde por escrito. */
export function elegirVoz<T extends VozBasica>(voces: T[], uri: string, app: boolean): Eleccion<T> | null {
  const humanas = vocesHumanas(voces);
  const propia = humanas.find((v) => v.voiceURI === uri);
  if (propia) return { voz: propia };
  if (app) return { app: numeroVozApp(uri) ?? VOZ_INICIAL };
  return humanas[0] ? { voz: humanas[0] } : null;
}
export const uriDe = (e: Eleccion) => ("app" in e ? uriVozApp(e.app) : e.voz.voiceURI);
export const nombreEleccion = (e: Eleccion) => ("app" in e ? `Voz ${e.app}, instalada y generada por IA` : nombreVoz(e.voz));

/** "Microsoft Catalina Online (Natural) - Spanish (Chile)" → "Catalina (Chile), natural" */
export function nombreVoz(v: VozBasica): string {
  const corto = v.name.replace(/^(Microsoft|Google)\s+/i, "").replace(/\s+(Online|Desktop|Mobile)\b.*$/i, "").replace(/\s+-\s+.*$/, "").trim();
  let region = "";
  try {
    const codigo = v.lang.replace("_", "-").split("-")[1];
    if (codigo && /^([a-z]{2}|\d{3})$/i.test(codigo)) region = new Intl.DisplayNames(["es"], { type: "region" }).of(codigo.toUpperCase()) ?? "";
  } catch {
    // Código de región desconocido: se muestra solo el nombre.
  }
  return `${corto}${region ? ` (${region})` : ""}${esNatural(v) ? ", natural" : ""}`;
}

/** Adapta el texto de la pantalla para que suene como una frase dicha de corrido. */
export function textoHablado(texto: string): string {
  return texto
    .replace(/[«»"]/g, "")
    .replace(/×\s*(\d+)/g, "$1 unidades")
    // Las patentes se deletrean y los teléfonos se dicen dígito por dígito.
    .replace(/\b([A-Z]{4})[·\s]?(\d{2})\b|\b([A-Z]{2})[·\s]?(\d{4})\b/g, (_, a, b, c, d) => `${[...(a ?? c)].join(" ")}, ${[...(b ?? d)].join(" ")}`)
    .replace(/\+?\d(?:[\s-]?\d){7,}/g, (n) => [...n.replace(/\D/g, "")].join(" "))
    // «$85.000» se dice «85.000 pesos», y «$1.000.000», «1.000.000 de pesos».
    .replace(/\$\s?(\d[\d.]*\d|\d)/g, (_, n: string) => `${n} ${/^[1-9]\d{0,2}\.000\.000$/.test(n) ? "de pesos" : n === "1" ? "peso" : "pesos"}`)
    .replace(/\bA\/C(?![a-z])/gi, "aire acondicionado")
    .replace(/N\.º\s*/gi, "número ")
    .replace(/(\d)\s*km\b/gi, "$1 kilómetros")
    .replace(/(\d)\s*HP\b/gi, "$1 caballos de fuerza")
    .replace(/\s*\(/g, ", ")
    .replace(/\)/g, ",")
    // "uno; dos; tres" → "uno, dos y tres"
    .replace(/[^.!?]*;[^.!?]*/g, (lista) => {
      const partes = lista.split(/\s*;\s*/);
      const ultima = partes.pop()!;
      return `${partes.join(", ")} ${/^h?i(?![ae])/i.test(ultima) ? "e" : "y"} ${ultima}`;
    })
    .replace(/,(?:\s*,)+/g, ",")
    .replace(/,\s*(?=[.!?]|$)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const hayVoz = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Algunos navegadores cargan las voces después de abrir la página, así que se avisa cuando llegan. */
export function observarVoces(alCambiar: (voces: SpeechSynthesisVoice[]) => void): () => void {
  if (!hayVoz()) {
    // La voz instalada también funciona en navegadores sin voces propias.
    alCambiar([]);
    return () => {};
  }
  const leer = () => alCambiar(ordenarVoces(window.speechSynthesis.getVoices()));
  leer();
  window.speechSynthesis.addEventListener("voiceschanged", leer);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", leer);
}

/** Vacío significa "elegir automáticamente". Es una preferencia de cada equipo, porque las voces cambian en cada uno. */
export function vozPreferida(): string {
  try {
    return localStorage.getItem(CLAVE) ?? "";
  } catch {
    return "";
  }
}

export function guardarVozPreferida(uri: string) {
  try {
    if (uri) localStorage.setItem(CLAVE, uri);
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento, la preferencia dura hasta cerrar la página.
  }
}

export type FinDeVoz = "completa" | "cortada" | "sin_voz" | "fallo";

export interface Habla {
  fin: Promise<FinDeVoz>;
  /** Corta solo esta frase. Si ya suena otra, no la toca. */
  detener(): void;
}

// También se guarda la frase porque Chrome puede cortar la voz si el objeto se descarta antes de terminar.
let actual: { frase: SpeechSynthesisUtterance | null; terminar: (fin: FinDeVoz) => void } | null = null;

/** La respuesta que se está diciendo con la voz instalada. */
let enApp: AbortController | null = null;
/** Cambia cada vez que se corta o empieza una respuesta. */
let turno = 0;
let appEnPausaHasta = 0;

export function callar() {
  turno++;
  enApp?.abort();
  enApp = null;
  const previa = actual;
  actual = null;
  if (hayVoz()) window.speechSynthesis.cancel();
  previa?.terminar("cortada");
}

/** Si el servicio de voz falla, no se intenta por un rato: si no, cada pregunta esperaría otra falla. */
const PAUSA_MS = 60_000;
let enPausaHasta = 0;
/** Las voces naturales pueden llegar después que las de Windows. Solo se esperan una vez, para no demorar cada respuesta. */
let yaEspero = false;

function hablarConApp(texto: string, voz: NumeroVoz): Habla {
  callar();
  const control = new AbortController();
  enApp = control;
  const desde = Date.now();
  const fin = (async (): Promise<FinDeVoz> => {
    const token = supabase ? (await supabase.auth.getSession().catch(() => null))?.data.session?.access_token : undefined;
    const como = await decirConVozApp(textoHablado(texto), voz, control.signal, token);
    if (enApp === control) enApp = null;
    // Si tardó mucho en fallar, no se espera otra vez en cada respuesta.
    if (como === "fallo" && Date.now() - desde > 5000) appEnPausaHasta = Date.now() + PAUSA_MS;
    return como;
  })();
  return { fin, detener: () => enApp === control && callar() };
}

/** Si la primera voz no pudo empezar, usa la otra. */
function conRespaldo(primera: Habla, otra: () => Habla | null): Habla {
  const esTurno = turno;
  let sonando = primera;
  const fin = primera.fin.then((como) => {
    if ((como !== "fallo" && como !== "sin_voz") || esTurno !== turno) return como;
    const segunda = otra();
    if (!segunda) return como;
    sonando = segunda;
    return segunda.fin;
  });
  return { fin, detener: () => sonando.detener() };
}

/** Ver `hablar`. */
function hablarDirecto(texto: string, uri: string, probar: boolean, respaldo: boolean): Habla {
  const app = useVozApp.getState().disponible === true;
  const voces = hayVoz() ? window.speechSynthesis.getVoices() : [];
  const elegida = elegirVoz(voces, uri, app);
  // Al abrir Edge, la voz elegida puede tardar un momento en aparecer.
  const porLlegar = uri !== "" && numeroVozApp(uri) === null && hayVoz() && !voces.length;
  if (elegida && "app" in elegida && !porLlegar) {
    if (!probar && Date.now() < appEnPausaHasta) return hablarConNavegador(texto, "", probar);
    const primera = hablarConApp(texto, elegida.app);
    return respaldo ? conRespaldo(primera, () => (vozParaHablar(voces) ? hablarConNavegador(texto, "", probar) : null)) : primera;
  }
  const primera = hablarConNavegador(texto, uri, probar);
  return app && respaldo ? conRespaldo(primera, () => hablarConApp(texto, VOZ_INICIAL)) : primera;
}

function hablarConNavegador(texto: string, uri: string, probar: boolean): Habla {
  if (!probar && Date.now() < enPausaHasta) {
    callar();
    return { fin: Promise.resolve("fallo"), detener: () => {} };
  }
  if (!hayVoz()) return { fin: Promise.resolve("sin_voz"), detener: () => {} };
  const sintesis = window.speechSynthesis;
  const interrumpe = sintesis.speaking || sintesis.pending;
  callar();

  let avisarFin!: (fin: FinDeVoz) => void;
  const fin = new Promise<FinDeVoz>((r) => (avisarFin = r));
  const relojes: ReturnType<typeof setTimeout>[] = [];
  const esta = {
    frase: null as SpeechSynthesisUtterance | null,
    terminar: (como: FinDeVoz) => {
      relojes.forEach(clearTimeout);
      sintesis.removeEventListener("voiceschanged", alLlegarVoces);
      if (actual === esta) actual = null;
      if (como === "fallo") enPausaHasta = Date.now() + PAUSA_MS;
      else if (como === "completa") enPausaHasta = 0;
      avisarFin(como);
    },
  };
  actual = esta;

  const decir = () => {
    if (actual !== esta || esta.frase) return;
    const voz = vozParaHablar(sintesis.getVoices(), uri);
    if (!voz) return esta.terminar("sin_voz");
    const frase = new SpeechSynthesisUtterance(textoHablado(texto));
    esta.frase = frase;
    frase.voice = voz;
    frase.lang = voz.lang;
    // Apenas más rápido que lo normal: suena a conversación y no a lectura.
    frase.rate = 1.05;
    let empezo = false;
    frase.onstart = () => (empezo = true);
    frase.onend = () => esta.terminar("completa");
    // Las voces naturales necesitan internet. Si fallan, la respuesta ya está escrita en pantalla.
    frase.onerror = (e) => esta.terminar(e.error === "canceled" || e.error === "interrupted" ? "cortada" : "fallo");
    // A veces el navegador no avisa que falló o terminó: así la conversación nunca queda esperando.
    const vencer = (como: FinDeVoz) => {
      if (actual !== esta) return;
      esta.terminar(como);
      sintesis.cancel();
    };
    relojes.push(setTimeout(() => !empezo && vencer("fallo"), 8000));
    relojes.push(setTimeout(() => vencer(empezo ? "completa" : "fallo"), 12_000 + frase.text.length * 130));
    // Si quedó en pausa, el navegador no diría nada.
    sintesis.resume();
    sintesis.speak(frase);
  };
  const hayHumana = () => vozParaHablar(sintesis.getVoices(), uri) !== null;
  const alLlegarVoces = () => hayHumana() && decir();

  if (!sintesis.getVoices().length || (!yaEspero && !hayHumana())) {
    // Las voces pueden llegar después de abrir la página.
    yaEspero = true;
    sintesis.addEventListener("voiceschanged", alLlegarVoces);
    relojes.push(setTimeout(decir, 2500));
  } else if (interrumpe) {
    // Una pausa mínima evita que se corte la primera palabra.
    relojes.push(setTimeout(decir, 90));
  } else decir();

  return {
    fin,
    detener: () => {
      if (actual === esta) callar();
    },
  };
}

/** Mientras suena una respuesta, nadie escucha la palabra para llamar al asistente: podría oírse a sí mismo. */
export const useSonando = create<{ sonando: boolean }>(() => ({ sonando: false }));
let ultimaHabla = 0;

/**
 * `probar` intenta hablar aunque haya fallado hace poco.
 * Sin `respaldo`, usa solo la voz pedida: en Ajustes no se debe oír otra.
 */
export function hablar(texto: string, uri = vozPreferida(), probar = false, respaldo = true): Habla {
  const habla = hablarDirecto(texto, uri, probar, respaldo);
  const esta = ++ultimaHabla;
  useSonando.setState({ sonando: true });
  void habla.fin.finally(() => {
    if (esta === ultimaHabla) useSonando.setState({ sonando: false });
  });
  return habla;
}
