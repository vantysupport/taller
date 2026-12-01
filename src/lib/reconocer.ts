import type { DatosFicha } from "./acciones";
import { buscarModelo, MARCAS } from "./catalogo";
import { nombreEnChile } from "./fotos";
import { afirma, leerPatente, modeloEnTexto, niega, omite, termina } from "./guia";
import { datosDictados } from "./interprete";
import { DATOS_VACIOS } from "./lectura";
import type { LecturaFoto } from "./protocolo";
import { anioValido, carroceriasDe, tipoDictado } from "./seleccion";
import { cargarIndice, cargarMarca, mismoNombre, type ModeloSII } from "./sii";
import { capitalizar, normalizar, placaLimpia } from "./texto";
import { NOMBRE_TIPO, type Ficha, type TipoVehiculo } from "./tipos";

/*
 * Reconoce el vehículo de una foto. La IA propone y puede equivocarse: siempre se pregunta antes de anotarlo.
 * Los nombres y las carrocerías se comparan con el catálogo chileno.
 */

export interface Candidato {
  marca: string;
  /** Vacío si solo se reconoció la marca. */
  modelo: string;
  /** Vacío si el modelo tiene varias carrocerías y la foto no aclara cuál es. */
  tipo: TipoVehiculo | "";
}

export const MAX_CANDIDATOS = 3;

const clave = (t: string) => normalizar(t).replace(/[^a-z0-9]/g, "");
export const nombreCandidato = (c: Candidato) => [c.marca, c.modelo].filter(Boolean).join(" ");
const nombreTipo = (t: TipoVehiculo) => (t === "suv" ? NOMBRE_TIPO[t] : NOMBRE_TIPO[t].toLowerCase());

/** «Toyota Hilux, camioneta pickup». */
export const descripcion = (c: Candidato) => `${nombreCandidato(c)}${c.tipo ? `, ${nombreTipo(c.tipo)}` : ""}`;

/** El nombre con que aparece en el catálogo chileno y su carrocería. */
export function ajustar(marca: string, modelo: string, pista: TipoVehiculo | "", modelos: ModeloSII[], anio = ""): Candidato {
  const buscar = (nombre: string) => modelos.find((m) => mismoNombre(m.nombre, nombre))?.nombre;
  const chileno = modelo && nombreEnChile(marca, modelo);
  // «Hilux Revo» es una Hilux. Se usa el nombre más largo que calce, y nunca uno muy corto.
  const comienzo = () =>
    modelos.map((m) => m.nombre).filter((m) => clave(m).length >= 3 && clave(modelo).startsWith(clave(m))).sort((a, b) => clave(b).length - clave(a).length)[0];
  const nombre = !modelo ? "" : (buscar(modelo) ?? (chileno ? (buscar(chileno) ?? chileno) : undefined) ?? comienzo() ?? buscarModelo(marca, modelo)?.modelo ?? modelo);
  return { marca, modelo: nombre, tipo: tipoDictado(modelos, { modelo: nombre, anio }, pista || (nombre ? (buscarModelo(marca, nombre)?.tipo ?? null) : null), Boolean(pista)) };
}

/** Los vehículos a los que se parece, del más al menos probable. Lo que se leyó en el auto va primero. */
export async function reconocer(lectura: LecturaFoto, ficha: Pick<Ficha, "marca" | "modelo" | "anio">): Promise<Candidato[]> {
  // Lo que ya se escribió no se vuelve a adivinar.
  if (ficha.marca.trim() && ficha.modelo.trim()) return [];
  const indice = await cargarIndice().catch(() => null);
  const marcas = [...MARCAS, ...(indice?.marcas.map(([nombre]) => nombre) ?? [])];
  const marcaReal = (m: string) => marcas.find((x) => clave(x) === clave(m)) ?? capitalizar(m.trim());
  const leida = lectura.marca ? marcaReal(lectura.marca) : "";
  const vistos = lectura.probables.map((p) => ({ marca: marcaReal(p.marca), modelo: p.modelo, tipo: p.tipo || lectura.tipo }));
  const deLaLeida = vistos.filter((p) => leida && clave(p.marca) === clave(leida));
  const orden = [
    ...(leida && lectura.modelo ? [{ marca: leida, modelo: lectura.modelo, tipo: lectura.tipo }] : []),
    ...deLaLeida,
    // También se puede leer mal un logo, así que las otras opciones no se descartan.
    ...vistos.filter((p) => !deLaLeida.includes(p)),
    ...(leida ? [{ marca: leida, modelo: "", tipo: lectura.tipo }] : []),
  ].filter((p) => p.marca && (!ficha.marca.trim() || clave(p.marca) === clave(ficha.marca)));

  const candidatos: Candidato[] = [];
  for (const p of orden) {
    const c = ajustar(p.marca, p.modelo, p.tipo, await cargarMarca(p.marca).catch(() => []), ficha.anio);
    // La marca sola no aporta nada si ya hay un modelo de esa marca, o si ya estaba escrita.
    const repetido = candidatos.some((x) => clave(x.marca) === clave(c.marca) && (!c.modelo || clave(x.modelo) === clave(c.modelo)));
    if (!repetido && (c.modelo || !ficha.marca.trim())) candidatos.push(c);
    if (candidatos.length === MAX_CANDIDATOS) break;
  }
  return candidatos;
}

/** «Parece un Toyota Hilux, camioneta pickup. ¿Es correcto?» */
export function preguntaVehiculo(c: Candidato, otro = false): string {
  const nombre = descripcion(c);
  if (!c.modelo) return `Parece un ${nombre}, pero no reconozco el modelo. ¿Es un ${c.marca}?`;
  return otro ? `¿Entonces es un ${nombre}?` : `Parece un ${nombre}. ¿Es correcto?`;
}

export const SI_VEHICULO = "Sí, es correcto";
export const NO_VEHICULO = "No, es otro";
/** Botones para responder sin hablar. */
export const respuestasVehiculo = (otros: Candidato[]) => [SI_VEHICULO, ...otros.map((o) => `Es ${nombreCandidato(o)}`), NO_VEHICULO];

export type RespuestaVehiculo = { tipo: "si" | "no" | "omitir" | "terminar" | "nada" } | { tipo: "otro"; vehiculo: Candidato };

const NIEGA_PRIMERO = /^[^a-z0-9]*no\b(?! (?:se|lo se|estoy segur[oa])\b)/;
const SIN_NEGAR = /^[^a-z0-9]*(?:no\b[^a-z0-9]*)+(?:(?:es|seria|sino|en realidad|mejor dicho)\b\s*)*/;
const DE_MAS = /\b(?:si|que|claro|correcto|exacto|asi|eso|esa|ese|es|un|una|el|la|pero|auto|carro|vehiculo|por favor|gracias)\b/g;

/** «No es Toyota, es Nissan»: vale lo que viene después. null si no corrige nada. */
function corregido(texto: string): string | null {
  const m = /^[^a-z0-9]*no (?:es|parece)\b.+?\b(?:sino(?: que)?|pero|es|seria)\s+(.+)$/.exec(normalizar(texto).replace(/\s+/g, " ").trim());
  return m && `es ${m[1].replace(/^(?:es|seria) /, "")}`;
}

/** La marca nombrada, aunque no esté entre las frecuentes. */
export function marcaNombrada(dicho: string, marcas: string[]): string | null {
  const texto = corregido(dicho) ?? dicho;
  const dicha = datosDictados(texto).marca;
  if (dicha) return dicha;
  const palabras = ` ${normalizar(texto).replace(/[^a-z0-9]+/g, " ").trim()} `;
  return marcas.filter((m) => palabras.includes(` ${normalizar(m).replace(/[^a-z0-9]+/g, " ").trim()} `)).sort((a, b) => b.length - a.length)[0] ?? null;
}

/**
 * Entiende «sí», «no», «no, es un Nissan Navara», «es un Yaris» o «es sedán».
 * `marca` es la que se nombró, si hay una. `modelos` son los de esa marca o, si no se nombró, los de la propuesta.
 */
export function leerVehiculo(texto: string, actual: Candidato, otros: Candidato[], marca: string | null, modelos: ModeloSII[], anio = ""): RespuestaVehiculo {
  if (termina(texto)) return { tipo: "terminar" };
  const norma = normalizar(texto).replace(/\s+/g, " ").trim();
  if (omite(texto) || /\bno (?:lo )?se\b|\bno estoy segur[oa]\b/.test(norma)) return { tipo: "omitir" };
  const negado = NIEGA_PRIMERO.test(norma);
  const correccion = corregido(texto);
  const resto = correccion ?? norma.replace(SIN_NEGAR, "");

  const limpio = clave(resto.replace(/^(?:es|seria) (?:un |una )?/, ""));
  const elegido = otros.find((o) => clave(nombreCandidato(o)) === limpio);
  if (elegido) return { tipo: "otro", vehiculo: elegido };

  // Un nombre muy corto, como «ES», se confunde con otras palabras.
  const claros = modelos.filter((m) => clave(m.nombre).length >= 3 || /\d/.test(m.nombre));
  const datos = datosDictados(resto);
  const conocido = datos.marca && datos.modelo && (!marca || clave(marca) === clave(datos.marca)) ? buscarModelo(datos.marca, datos.modelo) : null;
  // «Es un Toyota correcto» no es un modelo llamado Correcto: debe estar en un catálogo.
  const modelo = modeloEnTexto(claros, resto) ?? (conocido && clave(resto).includes(clave(conocido.modelo)) ? conocido.modelo : null);
  const tipo = datos.tipoDicho ? datos.tipo : null;
  if (marca || modelo || tipo) {
    const deMarca = marca ?? actual.marca;
    const mismaMarca = clave(deMarca) === clave(actual.marca);
    const suyo = modelo ?? (mismaMarca ? actual.modelo : "");
    const mismoModelo = mismaMarca && clave(suyo) === clave(actual.modelo);
    const opciones = carroceriasDe(modelos.find((m) => mismoNombre(m.nombre, suyo)), anioValido(anio));
    // Si el catálogo no admite la carrocería que se dijo, se mantiene la suya.
    const otraCarroceria = tipo !== null && tipo !== actual.tipo && (!opciones.length || opciones.includes(tipo));
    if (mismoModelo && !otraCarroceria) return { tipo: negado && !correccion ? "no" : "si" };
    const nuevo = ajustar(deMarca, suyo, tipo ?? (mismoModelo ? actual.tipo : ""), modelos, anio);
    return { tipo: "otro", vehiculo: otraCarroceria && tipo ? { ...nuevo, tipo } : nuevo };
  }
  if (negado || niega(texto) || /\b(?:es|seria) otr[oa]\b/.test(norma)) return { tipo: "no" };
  // «Sí, es correcto» y «sí, ese es», pero no «sí, pero es otro».
  if (afirma(texto) || (/^[^a-z0-9]*(?:si|claro|correcto|exacto|asi es)\b/.test(norma) && !/\bpero\b/.test(norma) && !clave(norma.replace(DE_MAS, " ")))) return { tipo: "si" };
  return { tipo: "nada" };
}

/** Lo que se anota cuando la persona confirma el vehículo. */
export function datosDeVehiculo(c: Candidato): DatosFicha {
  return { ...DATOS_VACIOS, marca: c.marca, modelo: c.modelo || null, tipo: c.tipo || null, tipoDicho: Boolean(c.tipo) };
}

/** «No, es BBCL 46». null si no se dijo una patente completa. */
export const patenteCorregida = (texto: string): string | null => leerPatente(normalizar(texto).replace(SIN_NEGAR, "").replace(/^(?:(?:la|patente|placa|correcta|es)\s+)+/, ""));

export const patenteValida = (texto: string): string => {
  const placa = placaLimpia(texto);
  return /^(?:[A-Z]{4}\d{2}|[A-Z]{2}\d{4})$/.test(placa) ? placa : "";
};
