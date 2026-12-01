import { buscarModelo, MODELOS } from "./catalogo";
import { GENERACIONES } from "./generaciones";
import { escaparRegex, normalizar } from "./texto";

/*
 * Fotos reales de Wikimedia Commons. Son gratuitas y permiten uso comercial citando al autor y la licencia.
 * Es preferible no mostrar foto que mostrar otro modelo: por eso los filtros son estrictos.
 */
export interface FotoModelo {
  url: string;
  pagina: string;
  autor: string;
  licencia: string;
  licenciaUrl: string | null;
}

export interface Candidata extends FotoModelo {
  titulo: string;
  ancho: number;
  alto: number;
  mime: string;
}

export interface VehiculoFoto {
  marca: string;
  modelo: string;
  anio: number | null;
  combustible?: string | null;
}

/**
 * El mismo vehículo se vende con otro nombre en otros países.
 * No se incluyen nombres que reúnen varios modelos: "Elf" abarca el NPR y otros camiones Isuzu.
 */
const EQUIVALENTES: Record<string, [marca: string, modelo: string][]> = {
  "kia morning": [["Kia", "Picanto"]],
  "kia cerato": [["Kia", "Forte"]],
  "mitsubishi l200": [["Mitsubishi", "Triton"]],
  "mitsubishi montero sport": [["Mitsubishi", "Pajero Sport"]],
  "toyota prado": [["Toyota", "Land Cruiser Prado"]],
  "toyota land cruiser prado": [["Toyota", "Prado"]],
  "hyundai h1": [["Hyundai", "Starex"]],
  "chevrolet d-max": [["Isuzu", "D-Max"]],
  "hino serie 300": [["Hino", "Dutro"]],
  "hino serie 500": [["Hino", "Ranger"]],
};

const DESCARTAR = new RegExp(
  "(?<![a-z])(" +
    "rear|back|heck|hinten|arriere|trasera?|posterior|interior|innenraum|cockpit|dashboard|seats?|engine|motorraum|motor|engine bay|logo|badge|emblem|wheel|tyre|tire|" +
    "headlight|taillight|trunk|boot|detail|police|polizei|policia|politie|carabinieri|fire|feuerwehr|bomberos|ambulan\\w*|rescue|taxi\\w*|cab company|fx|army|military|security|" +
    "crash\\w*|accident|wreck\\w*|burn\\w*|damaged|abandoned|concept|prototype|camouflage\\w*|rally\\w*|rallye|dakar|racing|race|wrc|toy|scale model|miniature|diecast|" +
    "brochure|advert\\w*|hearse|limousine|tuning|bodykit|modified|camper|motorhome|hymer|carnival|parade|dealer\\w*|museum|factory|plant|cutaway|chassis|key|travo|mio" +
    ")(?![a-z])",
);
const ELECTRICO = /(?<![a-z])(ev|bev|fcev|phev|electric|e-tech|electrico)(?![a-z])/;
/** Camiones que comparten nombre comercial, pero son modelos distintos. */
const CODIGOS = /(?<![a-z])(nhr|nkr|nlr|nmr|npr|nqr|nps|ftr|fvr|fsr)(?![a-z])/g;
const LICENCIA = /^(cc0|cc by(?:-sa)? \d|public domain|pdm)/i;

/** "D-Max" también puede venir como "D Max" o "DMAX", y "Wingle5" como "Wingle 5". */
function patronModelo(modelo: string): RegExp {
  const partes = normalizar(modelo).match(/[a-z]+|\d+/g) ?? [];
  return new RegExp(`(?<![a-z0-9])${partes.map(escaparRegex).join("[\\s_-]*")}(?![a-z0-9])`);
}

/** Año del modelo si el título lo dice. Las fechas de la toma ("2012-07-15", "20221015") no cuentan. */
export function anioDelTitulo(titulo: string): number | null {
  const sinFechas = titulo
    .replace(/(?:19|20)\d{2}[-_.]\d{1,2}[-_.]\d{1,2}/g, " ")
    .replace(/\d{1,2}[-_.]\d{1,2}[-_.](?:19|20)?\d{2}/g, " ")
    .replace(/(?<!\d)(?:19|20)\d{6}(?!\d)/g, " ");
  const m = /^\s*((?:19|20)\d{2})(?!\d)/.exec(sinFechas) ?? /\(((?:19|20)\d{2})\)/.exec(sinFechas) ?? /;\s*((?:19|20)\d{2})\)/.exec(sinFechas);
  return m ? Number(m[1]) : null;
}

/** El nombre que se usa en Chile: «Picanto» es «Morning». Solo dentro de la misma marca. null si no se conoce otro. */
export function nombreEnChile(marca: string, modelo: string): string | null {
  const igual = (a: string, b: string) => normalizar(a).replace(/[^a-z0-9]/g, "") === normalizar(b).replace(/[^a-z0-9]/g, "");
  for (const [local, nombres] of Object.entries(EQUIVALENTES)) {
    if (!nombres.some(([m, x]) => igual(m, marca) && igual(x, modelo))) continue;
    const inicio = `${normalizar(marca)} `;
    if (!local.startsWith(inicio)) continue;
    const nombre = local.slice(inicio.length);
    return buscarModelo(marca, nombre)?.modelo ?? nombre.replace(/(^|\s)[a-z]/g, (l) => l.toUpperCase());
  }
  return null;
}

export function nombresPara(v: Pick<VehiculoFoto, "marca" | "modelo">): [string, string][] {
  const conocido = buscarModelo(v.marca, v.modelo);
  const nombre = conocido?.modelo ?? v.modelo;
  const claves = [`${v.marca} ${v.modelo}`, `${v.marca} ${nombre}`].map(normalizar);
  return EQUIVALENTES[claves[0]] ?? EQUIVALENTES[claves[1]] ?? [[v.marca, nombre]];
}

export function elegirFotos(candidatas: Candidata[], v: VehiculoFoto): Candidata[] {
  const nombres = nombresPara(v);
  const conocido = buscarModelo(v.marca, v.modelo);
  const generacion = conocido ? GENERACIONES[`${conocido.marca} ${conocido.modelo}`] : undefined;
  const rango = generacion && v.anio && v.anio >= generacion[0] && v.anio <= generacion[1] ? generacion : null;

  const puntuadas = candidatas.flatMap((c, orden) => {
    const titulo = normalizar(c.titulo.replace(/\.(?:jpe?g|png|webp)$/i, "").replace(/_/g, " "));
    const nombre = nombres.find(([marca, modelo]) => patronModelo(marca).test(titulo) && patronModelo(modelo).test(titulo));
    if (!nombre) return [];

    // "Corolla" no debe aceptar una foto de "Corolla Cross", ni "Vitara" una de "Grand Vitara".
    const propio = normalizar(nombre[1]);
    const hermanos = MODELOS.filter((m) => m.marca === nombre[0]).map((m) => m.modelo);
    const otro = [...hermanos, `Grand ${nombre[1]}`, `${nombre[1]} Cross`, `${nombre[1]} Sport`].some((h) => {
      const n = normalizar(h);
      return n !== propio && n.includes(propio) && patronModelo(h).test(titulo);
    });
    if (otro || DESCARTAR.test(titulo)) return [];
    const codigos = titulo.match(CODIGOS);
    if (codigos && !codigos.some((x) => normalizar(v.modelo).includes(x))) return [];
    if (ELECTRICO.test(titulo) && v.combustible !== "Eléctrico") return [];
    if (!LICENCIA.test(c.licencia) || !/^image\/(?:jpeg|png|webp)$/.test(c.mime)) return [];
    const proporcion = c.ancho / c.alto;
    if (c.ancho < 800 || proporcion < 1.2 || proporcion > 2.5) return [];

    const anio = anioDelTitulo(c.titulo);
    let puntos = -orden * 0.2;
    if (anio && rango) {
      if (anio < rango[0] - 1 || anio > rango[1]) return [];
      // Dentro de la generación, mientras más cerca del año, mejor.
      puntos += 8 - Math.abs(anio - v.anio!) * 0.5;
    } else if (anio && v.anio) {
      const diferencia = Math.abs(anio - v.anio);
      // Si se sabe que el vehículo es de otra generación, no sirve una foto de la conocida.
      const otraGeneracion = generacion && anio >= generacion[0] && anio <= generacion[1];
      if (diferencia > 4 || otraGeneracion) return [];
      puntos += 6 - diferencia;
    }
    if (/\b(front|frente|vorne|avant|delantera)\b/.test(titulo)) puntos += 3;
    if (/\bchile|santiago|valpo|valparaiso\b/.test(titulo)) puntos += 2;
    return [{ c, puntos }];
  });
  return puntuadas.sort((a, b) => b.puntos - a.puntos).slice(0, 5).map((x) => x.c);
}

/** Solo se aceptan direcciones de Wikimedia, también al leer lo guardado en el equipo. */
export function esDeWikimedia(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".wikimedia.org");
  } catch {
    return false;
  }
}

function textoPlano(html: string): string {
  return (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

interface PaginaCommons {
  title: string;
  index: number;
  imageinfo?: {
    url: string; thumburl?: string; descriptionurl: string; width: number; height: number; mime: string;
    extmetadata?: Record<string, { value: string } | undefined>;
  }[];
}

class LimiteAlcanzado extends Error {}

async function consultar(v: VehiculoFoto): Promise<FotoModelo[]> {
  const [marca, modelo] = nombresPara(v)[0];
  const limpio = (t: string) => t.replace(/["\\]/g, " ").trim();
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", origin: "*", generator: "search", gsrnamespace: "6", gsrlimit: "50",
    gsrsearch: `intitle:"${limpio(marca)}" intitle:"${limpio(modelo)}" filetype:bitmap`,
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "960", iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist",
  }).toString();
  const r = await fetch(url, { referrerPolicy: "no-referrer", credentials: "omit" });
  if (r.status === 429 || r.status === 503) throw new LimiteAlcanzado();
  if (!r.ok) throw new Error(`Wikimedia respondió ${r.status}`);
  const datos = (await r.json()) as { query?: { pages?: PaginaCommons[] }; error?: { code: string } };
  if (datos.error) throw new LimiteAlcanzado();

  const candidatas = (datos.query?.pages ?? []).sort((a, b) => a.index - b.index).flatMap((p): Candidata[] => {
    const i = p.imageinfo?.[0];
    const direccion = i?.thumburl ?? i?.url;
    if (!i || !direccion || !esDeWikimedia(direccion) || !esDeWikimedia(i.descriptionurl)) return [];
    const licenciaUrl = i.extmetadata?.LicenseUrl?.value ?? "";
    return [{
      titulo: p.title.replace(/^[^:]+:/, ""), url: direccion, pagina: i.descriptionurl, ancho: i.width, alto: i.height, mime: i.mime,
      autor: textoPlano(i.extmetadata?.Artist?.value ?? "") || "Autor en Wikimedia",
      licencia: textoPlano(i.extmetadata?.LicenseShortName?.value ?? ""),
      licenciaUrl: /^https?:\/\/creativecommons\.org\//.test(licenciaUrl) ? licenciaUrl.replace(/^http:/, "https:") : null,
    }];
  });
  return elegirFotos(candidatas, v).map(({ url: u, pagina, autor, licencia, licenciaUrl }) => ({ url: u, pagina, autor, licencia, licenciaUrl }));
}

// --- Cola y memoria: una consulta a la vez, y cada modelo se consulta una sola vez por mes ---

const PREFIJO = "repar-mecanic-foto-v3:";
const DIA = 86_400_000;
const PAUSA = 1500;
const enCurso = new Map<string, Promise<FotoModelo[]>>();
let cola: Promise<unknown> = Promise.resolve();
let pausadoHasta = 0;

export function claveFoto(v: VehiculoFoto): string {
  return [v.marca, v.modelo, v.anio ?? "", v.combustible === "Eléctrico" ? "ev" : ""].map((x) => normalizar(String(x)).trim()).join("|");
}

function recordadas(clave: string): FotoModelo[] | null {
  try {
    const g = JSON.parse(localStorage.getItem(PREFIJO + clave) ?? "null") as { hasta: number; fotos: FotoModelo[] } | null;
    if (!g || g.hasta < Date.now() || !Array.isArray(g.fotos)) return null;
    return g.fotos.filter((f) => esDeWikimedia(f.url) && esDeWikimedia(f.pagina));
  } catch {
    return null;
  }
}

function recordar(clave: string, fotos: FotoModelo[]) {
  try {
    localStorage.setItem(PREFIJO + clave, JSON.stringify({ hasta: Date.now() + (fotos.length ? 30 : 3) * DIA, fotos }));
  } catch {
    // Sin espacio: se volverá a consultar la próxima vez.
  }
}

/** Devuelve las mejores fotos del modelo, o una lista vacía si ninguna es confiable. */
export function fotosDelModelo(v: VehiculoFoto): Promise<FotoModelo[]> {
  const clave = claveFoto(v);
  const guardadas = recordadas(clave);
  if (guardadas) return Promise.resolve(guardadas);
  const pendiente = enCurso.get(clave);
  if (pendiente) return pendiente;

  const tarea = cola.then(async () => {
    if (Date.now() < pausadoHasta) return [];
    try {
      const fotos = await consultar(v);
      recordar(clave, fotos);
      return fotos;
    } catch (e) {
      // Si Wikimedia pide esperar, no se insiste por cinco minutos.
      if (e instanceof LimiteAlcanzado) pausadoHasta = Date.now() + 300_000;
      return [];
    } finally {
      enCurso.delete(clave);
    }
  });
  enCurso.set(clave, tarea);
  cola = tarea.then(() => new Promise((r) => setTimeout(r, PAUSA)));
  return tarea;
}
