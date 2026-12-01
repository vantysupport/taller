import { esCosa, esObservacion, partesDe } from "./avance";
import { leerPeriodo } from "./consultas";
import { CANTIDAD, detectarCobro, MAX_MONTO, montoDicho } from "./cuentas";
import { capitalizar, normalizar } from "./texto";
import type { CategoriaGasto } from "./tipos";

/* Lo que gasta el taller: compras, arriendo, sueldos y cuentas. No es lo que paga el cliente. */

export const MAX_DETALLE = 300;
/** Un número más chico suele ser una cantidad, como «2 filtros». */
const MINIMO = 100;

/** Propone el tipo según lo que se compró. Siempre se puede cambiar. */
export function categoriaDe(detalle: string): CategoriaGasto {
  const norma = normalizar(detalle).replace(/\s+/g, " ").trim();
  if (/\b(?:arriendo|alquiler)\b/.test(norma)) return "arriendo";
  if (/\b(?:sueldos?|salarios?|ayudante|finiquito|imposiciones)\b/.test(norma)) return "sueldos";
  // «La luz» es una cuenta, pero «la bomba de agua» y «la luz trasera» son repuestos.
  if (/\b(?:internet|electricidad)\b|\b(?:cuenta|boleta) de\b|^(?:(?:el|la) )?(?:luz|agua|gas|telefono)(?: (?:del?|de la) (?:taller|mes|local))?$/.test(norma)) return "servicios";
  if (/\b(?:herramientas?|destornillador(?:es)?|alicates?|taladros?|gatas?|torquimetro|multimetro|scanner|escaner|juego de (?:dados|llaves))\b/.test(norma)) return "herramientas";
  const pieza = /\b(?:filtros?|bombas?|tapas?|sensor(?:es)?|mangueras?|radiador(?:es)?|carter)\b/.test(norma);
  if (!pieza && /\b(?:insumos?|aceites?|refrigerante|anticongelante|liquidos?|grasa|silicona|guantes|huaipe|panos?|desengrasante|limpiador|lubricante|pegamento|soldadura)\b/.test(norma)) return "insumos";
  return /\brepuestos?\b/.test(norma) || esCosa(detalle) ? "repuestos" : "otro";
}

export interface GastoDicho {
  monto: number;
  detalle: string;
  categoria: CategoriaGasto;
  /** null: ahora. */
  fecha: string | null;
  /** El resto de lo dictado, sin el gasto. */
  resto: string;
}

/** Se habló de un gasto, pero no está claro cuánto o en qué. No se guarda nada. */
export interface GastoDudoso {
  duda: "varios" | "unidad" | "detalle";
}

const CUANDO = String.raw`(?:hoy|ayer|anteayer|antes de ayer|el (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?: pasado)?|el (?:\d{1,2}|primero) de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)(?: del? 20\d\d)?)`;
const VERBO_GASTO = String.raw`(?:(?:gaste|gastamos|compre|compramos|pague|pagamos)\b|(?:(?:anota|anotar|registra|registrar|agrega|agregar|guarda|guardar)\s+)?(?:un\s+|el\s+)?gasto\s+(?=de\b|por\b|en\b|:|\$?\d))`;
/** Al comienzo de la frase o de una de sus partes. «No compré» y «voy a comprar» no calzan. */
const INICIO = new RegExp(String.raw`(?:^|[.,;]\s*|\s(?:y|e|pero)\s+)((?:(?:${CUANDO}|ya|tambien|ademas|despues|luego|me|nos|yo)[\s,]+)*)(${VERBO_GASTO})`);
const CANTIDAD_FINAL = String.raw`${CANTIDAD}\s*(pesos|clp)?`;
/** «Gasté 20 mil en repuestos». */
const MONTO_PRIMERO = new RegExp(String.raw`^(?:\s|:)*(?:(?:de|por|en|como|unos|un total de|total|la suma de)\s+)*${CANTIDAD_FINAL}\s*,?\s*(?:(?:en|de|por|para)\s+)?(.*)$`);
/** «Compré un filtro por 15 mil». */
const MONTO_FINAL = new RegExp(String.raw`^(?:\s|:)*(.+?)\s*,?\s+(?:((?:(?:que|y)\s+)?(?:me\s+|nos\s+)?(?:costo|costaron|salio|salieron|valio|valieron)|por|a|en|total)\s+(?:un total de\s+|en\s+)?)?${CANTIDAD_FINAL}$`);
/** Números que seguro son dinero. «2018» puede ser el año del auto. */
const DINERO = /\$\s*\d[\d.]*|\b\d{1,3}(?:\.\d{3})+\b|\b\d{5,}\b|\b\d+\s*(?:mil|lucas?|millon(?:es)?)\b|\b\d+\s*(?:pesos|clp)\b/g;

const sinFecha = (texto: string) => {
  let t = texto;
  for (const regla of [new RegExp(String.raw`^\s*${CUANDO}(?=\s|,|$)[\s,]*`), new RegExp(String.raw`[\s,]+${CUANDO}\s*$`)]) {
    const m = regla.exec(normalizar(t));
    if (m) t = t.slice(0, m.index) + t.slice(m.index + m[0].length);
  }
  return t;
};

/** Encuentra un gasto ya hecho, como «compré un filtro por 15 mil». */
export function detectarGasto(texto: string, ahora = Date.now()): GastoDicho | GastoDudoso | null {
  const original = texto.normalize("NFC").replace(/\s+/g, " ").trim();
  if (/[¿?]/.test(original)) return null;
  const norma = normalizar(original);
  const m = INICIO.exec(norma);
  if (!m) return null;
  const verboEn = m.index + m[0].length - m[2].length;
  const despues = verboEn + m[2].length;

  // El gasto llega hasta el punto, o hasta que se empieza a contar otra cosa: «…y cambié el aceite».
  const punto = /[.;](?!\d)/.exec(norma.slice(despues));
  let fin = punto ? despues + punto.index : norma.length;
  const union = /\s*,\s*(?:y\s+)?(?!\d)|\s+(?:y|e|pero)\s+/g;
  union.lastIndex = despues;
  for (let u = union.exec(norma); u && u.index < fin; u = union.exec(norma)) {
    const sigue = original.slice(u.index + u[0].length, fin);
    const frase = normalizar(sigue);
    const otraCosa = partesDe(sigue)[0]?.estado !== "otro" || esObservacion(sigue) || detectarCobro(sigue) !== null;
    if ((otraCosa && !/^(?:me |nos )?(?:costo|salio|valio)/.test(frase)) || new RegExp(`^${VERBO_GASTO}`).test(frase)) {
      fin = u.index;
      break;
    }
  }
  const resto = `${original.slice(0, m.index)} ${original.slice(fin)}`
    .replace(/\s+/g, " ").replace(/^[\s,.;:]*(?:(?:y|e|pero)\s+)?/i, "").replace(/[\s,;:]+$/, "").trim();
  const tramo = sinFecha(original.slice(despues, fin).replace(/[\s,;:!]+$/, "")).replace(/[\s,]+$/, "");
  const t = normalizar(tramo);

  const montos = t.match(DINERO)?.length ?? 0;
  // Otro gasto en la misma frase: no se guarda solo uno.
  if (montos > 1 || INICIO.test(normalizar(resto))) return { duda: "varios" };
  if (/\bcada un[oa]?\b|\bc\/u\b|\bpor unidad\b/.test(t) && (montos || /\d{3,}/.test(t))) return { duda: "unidad" };

  let monto = 0;
  let desde = 0;
  let hasta = 0;
  const final = MONTO_FINAL.exec(t);
  if (final) {
    const [, detalle, conector, numero, unidad, pesos] = final;
    const valor = montoDicho(numero, unidad);
    const esDinero = Boolean(conector || unidad || pesos) || /[.$]|\d{5}/.test(t.slice(detalle.length));
    if (esDinero && valor >= MINIMO) {
      monto = valor;
      desde = final[0].indexOf(detalle);
      hasta = desde + detalle.length;
    }
  }
  if (!monto) {
    const primero = MONTO_PRIMERO.exec(t);
    if (!primero) return null;
    monto = montoDicho(primero[1], primero[2]);
    desde = t.length - primero[4].length;
    hasta = t.length;
  }
  if (monto < MINIMO || monto > MAX_MONTO) return null;

  const limpio = sinFecha(tramo.slice(desde, hasta)).replace(/^(?:(?:de|del|en|por|para|un|una|unos|unas|el|la|los|las)\s+)+/i, "").replace(/^[\s,.:]+|[\s,.:]+$/g, "");
  if (limpio.length < 2) return { duda: "detalle" };
  const detalle = capitalizar(limpio).slice(0, MAX_DETALLE);

  // Solo sirve un día: en «el arriendo de este mes», el mes dice qué se pagó y no cuándo.
  const { periodo } = leerPeriodo(normalizar(`${m[1]} ${new RegExp(`${CUANDO}\\s*$`).exec(norma.slice(despues, fin).replace(/[\s,.]+$/, ""))?.[0] ?? ""}`).replace(/,/g, " ").replace(/\s+/g, " ").trim(), ahora);
  const unDia = periodo && periodo.hasta - periodo.desde <= 26 * 3_600_000 && periodo.hasta <= ahora;
  return { monto, detalle, categoria: categoriaDe(detalle), fecha: unDia ? new Date(periodo.desde + 12 * 3_600_000).toISOString() : null, resto };
}
