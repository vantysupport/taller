import { SINTOMA } from "./averias";
import { detectarCobro } from "./cuentas";
import { piezasEnTexto } from "./piezas";
import { claveTrabajo } from "./precios";
import { capitalizar, normalizar } from "./texto";
import type { EstadoTrabajo } from "./tipos";

/*
 * Entiende lo que el mecánico cuenta que hizo: «le cambié el aceite y limpié los inyectores, falta revisar los frenos».
 * Separa lo hecho de lo pendiente. Lo que no es ninguna de las dos cosas se avisa, para guardarlo como nota y no perderlo.
 */

/** Trabajos del taller. «Probar» y «comprar» no están: se guardan como nota. */
const REGULARES = (
  "cambiar reemplazar reparar revisar arreglar ajustar limpiar instalar colocar sacar alinear balancear rectificar purgar calibrar escanear soldar pintar " +
  "engrasar lubricar afinar desmontar montar desarmar armar regular rellenar recargar desabollar apretar lavar sellar"
).split(" ");

/** Cada forma del verbo, sin tildes, con su infinitivo. `yo` puede ser «cambié» o «cambie»; `el`, «cambió» o «cambio». */
const FORMAS = new Map<string, { verbo: string; forma: "yo" | "el" | "plural" | "infinitivo" }>();
for (const verbo of REGULARES) {
  const raiz = verbo.slice(0, -2);
  const yo = raiz.replace(/c$/, "qu").replace(/g$/, "gu").replace(/z$/, "c");
  FORMAS.set(`${yo}e`, { verbo, forma: "yo" });
  FORMAS.set(`${raiz}o`, { verbo, forma: "el" });
  for (const fin of ["amos", "aron"]) FORMAS.set(raiz + fin, { verbo, forma: "plural" });
  for (const fin of ["", "le", "les", "lo", "la", "los", "las"]) FORMAS.set(verbo + fin, { verbo, forma: "infinitivo" });
}
for (const [verbo, hechas] of [["poner", "puse puso pusimos pusieron"], ["hacer", "hice hizo hicimos hicieron"], ["medir", "medi midio medimos midieron"], ["pulir", "puli pulio pulimos pulieron"]]) {
  // Estas no se confunden con otra palabra.
  for (const f of hechas.split(" ")) FORMAS.set(f, { verbo, forma: "plural" });
  FORMAS.set(verbo, { verbo, forma: "infinitivo" });
}

const RELLENO = /^(?:hoy|ayer|ya|recien|tambien|ademas|luego|despues|entonces|bueno|ok|listo|mira|primero|al final|por ultimo|y|e|pero|en la (?:manana|tarde))\b[\s,:]*/;
const PENDIENTE =
  /^(?:(?:todavia|aun) no(?: se)?|(?:me )?faltan?(?: por)?|(?:me )?quedan? por|hay que|tengo que|tenemos que|tiene que|voy a|vamos a|toca|(?:el cliente |la clienta |la duena |el dueno )?(?:quiere|quieren|pide|pidio|necesita)(?: que)?)\b\s*/;
const PRONOMBRES = /^(?:(?:me|te|se|le|les|lo|la|los|las|nos)\s+)+/;
/** No son trabajos, aunque nombren una falla: «quedó sin ruido». */
const OBSERVACION = /^(?:quedo|quedaron|esta(?:n)? (?:bien|buen[oa]s?|ok)|anda(?:n)? bien|funciona(?:n)?|no\b|sin|se probo|probe|porque|para que)\b/;
/** Se cambian o se revisan, aunque no estén en la lista de piezas. */
const COSAS =
  /\b(aceites?|refrigerante|anticongelante|liquidos?|balanceo|alineacion|mantencion|afinamiento|limpieza|escaneo|cambio de|neumaticos?|ruedas?|llantas?|filtros?|correas?|cadenas?|bujias?|ampolletas?|focos?|plumillas?|inyectores|inyector|sensor(?:es)?|bombas?|mangueras?|empaquetaduras?|reten(?:es)?|rodamientos?|cables?|fusibles?|tapas?|caja|motor)\b/;
/** De aquí en adelante ya no se dice qué se hizo. */
const COLA = /\s+(?:porque|ya que|para que|debido a|pero|cuando|hoy|ayer|en la (?:manana|tarde)|al (?:auto|carro|vehiculo|cliente)|a la (?:camioneta|clienta))\b.*$/;

export interface Parte {
  texto: string;
  /** «no_hecho»: se contó que algo no se hizo. No es un pedido. */
  estado: "hecho" | "pendiente" | "no_hecho" | "otro";
  /** En infinitivo: «Cambiar el aceite». */
  titulo: string | null;
  /** Se dijo algo más, que no cabe en el título. */
  resto: boolean;
}

function recortarInicio(original: string, regla: RegExp): string {
  const m = regla.exec(normalizar(original));
  return m ? original.slice(m[0].length) : original;
}

function objeto(original: string): { texto: string; resto: boolean } {
  const limpio = original.replace(/[\s,.;:!]+$/, "").trim();
  const cola = COLA.exec(normalizar(limpio));
  return { texto: (cola ? limpio.slice(0, cola.index) : limpio).trim(), resto: cola !== null };
}

export const esCosa = (texto: string) => piezasEnTexto(texto, { generales: true }).length > 0 || COSAS.test(normalizar(texto));

function tituloDe(verbo: string, cosa: string): string | null {
  if (cosa.length < 3 || /\b(orden|estado|etapa|telefono|patente|nombre|fecha|hora|precio)\b/.test(normalizar(cosa))) return null;
  // «Hice la alineación» es el trabajo «Alineación».
  if (verbo === "hacer") return esCosa(cosa) ? capitalizar(cosa.replace(/^(?:el|la|los|las|un|una)\s+/i, "")) : null;
  return capitalizar(`${verbo} ${cosa}`);
}

/** Divide lo dicho e indica qué está hecho y qué falta. */
export function partesDe(dictado: string): Parte[] {
  const original = dictado.normalize("NFC");
  const trozos = original.split(/[,.;]+(?!\d)|\s+(?:y|e|también|además|luego|después|pero)\s+/i).map((t) => t.trim()).filter(Boolean);
  const partes: Parte[] = [];
  let anterior = null as { verbo: string; estado: "hecho" | "pendiente" } | null;

  for (const trozo of trozos) {
    let t = trozo.replace(/^[¿¡"«\s]+/, "");
    let seguro = false;
    for (let m = RELLENO.exec(normalizar(t)); m?.[0]; m = RELLENO.exec(normalizar(t))) {
      // «Ya» y «hoy» dejan claro que se cuenta algo que pasó.
      if (/^(?:ya|hoy|ayer|recien|listo)\b/.test(m[0])) seguro = true;
      t = t.slice(m[0].length);
    }
    const falta = PENDIENTE.test(normalizar(t));
    if (falta) t = recortarInicio(t, PENDIENTE);
    const negado = !falta && /^no\b/.test(normalizar(t));
    const pronombres = PRONOMBRES.exec(normalizar(t))?.[0] ?? "";
    t = t.slice(pronombres.length);
    const palabra = /^\S+/.exec(t)?.[0].replace(/[^\p{L}]+$/u, "") ?? "";
    const agregar = (estado: Parte["estado"], titulo: string | null = null, resto = false) => partes.push({ texto: trozo, estado, titulo, resto });
    if (negado) {
      const dicha = normalizar(t).replace(/^no\s+/, "").replace(PRONOMBRES, "").split(" ")[0];
      // «No cambié el aceite» sí. «No frena» es una falla.
      agregar(FORMAS.has(dicha) ? "no_hecho" : "otro");
      anterior = null;
      continue;
    }
    const forma = FORMAS.get(normalizar(palabra));

    if (forma) {
      const conTilde = /[éó]$/i.test(palabra);
      const hecho: boolean =
        !falta &&
        (forma.forma === "plural" ||
          // Sin tilde, «limpie» puede ser un pedido: cuenta como hecho si lo demás lo aclara.
          (forma.forma === "yo" && (conTilde || seguro || pronombres !== "" || anterior?.estado === "hecho")) ||
          // «Cambio de aceite» es el nombre de un trabajo; «se cambió» ya pasó.
          (forma.forma === "el" && (conTilde || /\bse\b/.test(pronombres))));
      const { texto, resto } = objeto(t.slice(palabra.length));
      const titulo = tituloDe(forma.verbo, texto);
      if (!titulo || (!hecho && !falta)) {
        agregar("otro");
        anterior = null;
        continue;
      }
      const estado: "hecho" | "pendiente" = hecho ? "hecho" : "pendiente";
      agregar(estado, titulo, resto);
      anterior = { verbo: forma.verbo, estado };
      continue;
    }

    // «Cambié el aceite y el filtro»: el filtro también se cambió.
    const { texto, resto } = objeto(pronombres + t);
    const norma = normalizar(texto);
    if (anterior && !falta && !OBSERVACION.test(norma) && !SINTOMA.test(norma) && norma.split(" ").length <= 6 && esCosa(texto) && !/\b(cliente|clienta|duen[oa]|viene|esta|estan|quedo|quedaron|llam\w*|pag\w*|compr\w*)\b/.test(norma)) {
      const titulo = tituloDe(anterior.verbo, texto);
      if (titulo) {
        agregar(anterior.estado, titulo, resto);
        continue;
      }
    }
    agregar("otro");
    anterior = null;
  }
  return partes;
}

/** Una observación, que no debe quedar como un trabajo por hacer. */
export const esObservacion = (texto: string) => OBSERVACION.test(normalizar(texto).replace(/^[^a-z0-9]+/, ""));

/** Cuenta algo que ya pasó: un trabajo hecho, un pago o una nota. */
export const esReporte = (texto: string) =>
  /^(?:(?:agrega|guarda|anota)\s+(?:una\s+)?nota|nota|observacion|anota que|apunta que)\b/.test(normalizar(texto).trim()) ||
  detectarCobro(texto) !== null ||
  partesDe(texto).some((p) => p.estado === "hecho");

// --- Comparar con los trabajos que ya tiene la orden ---

const POSICION = new Set(["delantero", "trasero"]);
/** Poner un alternador nuevo es cambiarlo. */
const IGUALES: Record<string, string> = { poner: "cambiar", colocar: "cambiar", instalar: "cambiar", montar: "cambiar" };

function claves(titulo: string) {
  const todas = claveTrabajo(titulo).split(" ").filter(Boolean).map((p) => IGUALES[p] ?? (POSICION.has(p) ? p : p.replace(/s$/, "")));
  return { base: [...new Set(todas.filter((p) => !POSICION.has(p)))].sort().join(" "), posicion: todas.filter((p) => POSICION.has(p)) };
}

type Existente = { id: string; titulo: string; estado: EstadoTrabajo };

/**
 * Los trabajos de la orden que son el mismo. «Pastillas» calza con «pastillas delanteras», pero «traseras» no.
 * Si hay pendientes, se eligen esos: puede haberse hecho antes el mismo trabajo.
 */
export function mismosTrabajos<T extends Existente>(titulo: string, trabajos: T[]): T[] {
  const dicho = claves(titulo);
  if (!dicho.base) return [];
  const iguales = trabajos.filter((t) => {
    const suyo = claves(t.titulo);
    return suyo.base === dicho.base && (!suyo.posicion.length || !dicho.posicion.length || suyo.posicion.some((p) => dicho.posicion.includes(p)));
  });
  const abiertos = iguales.filter((t) => t.estado !== "hecho");
  return abiertos.length ? abiertos : iguales;
}

/** Las palabras importantes, por su comienzo, para reconocer «frenos» y «freno». */
const raices = (texto: string) => new Set(normalizar(texto).split(/[^a-z0-9]+/).filter((p) => p.length > 3 && !FORMAS.has(p)).map((p) => p.slice(0, 5)));

/** La parte del dictado que habla de este trabajo dice que ya se hizo. Sirve para los títulos que redacta la IA. */
export function dichoComoHecho(titulo: string, dictado: string): boolean {
  const buscadas = raices(titulo);
  let mejor: { puntos: number; hecho: boolean } = { puntos: 0, hecho: false };
  for (const p of partesDe(dictado)) {
    const puntos = [...raices(p.titulo ?? p.texto)].filter((r) => buscadas.has(r)).length;
    if (puntos > mejor.puntos) mejor = { puntos, hecho: p.estado === "hecho" };
  }
  return mejor.hecho;
}

/** El trabajo se nombró en el dictado, o se habló de todos. */
export function seNombro(titulo: string, dictado: string): boolean {
  if (/\btod[oa]s?\b/.test(normalizar(dictado))) return true;
  const dichas = raices(dictado);
  return [...raices(titulo)].some((r) => dichas.has(r));
}
