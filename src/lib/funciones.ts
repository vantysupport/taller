/*
 * Funciones especiales (mantenimiento): reseteos, aprendizajes y calibraciones que pide cada fabricante.
 * La app explica cuándo hacen falta y cómo se hacen en ESTE vehículo: a mano, si existe un procedimiento,
 * o en qué menú del escáner. No manda estas rutinas al auto: cada marca usa las suyas.
 */
import { leerPieza, type IdPieza } from "@/lib/dibujo";
import { CERTEZAS, NOMBRE_CERTEZA_IA, type CertezaUbicacion } from "@/lib/escaner";
import { leerZona, type Zona } from "@/lib/zonas";

export type Riesgo = "bajo" | "medio" | "alto";

export interface FuncionEspecial {
  id: string;
  nombre: string;
  sigla: string;
  cuando: string;
  pieza: IdPieza | null;
  zona?: Zona;
  riesgo: Riesgo;
  /** Solo en motores diésel. */
  diesel?: boolean;
}

export const FUNCIONES: FuncionEspecial[] = [
  { id: "aceite", nombre: "Reset de aceite y servicio", sigla: "OIL", cuando: "Después del cambio de aceite o la mantención, para apagar el aviso de servicio del tablero.", pieza: "tablero_instrumentos", riesgo: "bajo" },
  { id: "epb", nombre: "Freno de mano eléctrico (cambio de pastillas)", sigla: "EPB", cuando: "Para cambiar las pastillas traseras: se abren los calipers antes de desarmar y se cierran y ajustan al terminar.", pieza: "freno_estacionamiento", riesgo: "medio" },
  { id: "sas", nombre: "Calibrar el sensor de ángulo de dirección", sigla: "SAS", cuando: "Después de alinear, cambiar la cremallera, la columna o el sensor, o si queda encendida la luz del control de estabilidad.", pieza: "sensor_angulo_direccion", riesgo: "medio" },
  { id: "bms", nombre: "Registrar la batería nueva", sigla: "BMS", cuando: "Al cambiar la batería en autos con sensor de batería o start-stop: el auto debe saber que la batería es nueva.", pieza: "bateria", riesgo: "bajo" },
  { id: "mariposa", nombre: "Aprendizaje de mariposa y ralentí", sigla: "ETS", cuando: "Después de limpiar o cambiar el cuerpo de aceleración, o si el ralentí queda alto o inestable.", pieza: "cuerpo_aceleracion", riesgo: "bajo" },
  { id: "tpms", nombre: "Sensores de presión de neumáticos", sigla: "TPMS", cuando: "Después de rotar o cambiar neumáticos o sensores, o si la luz de presión no se apaga.", pieza: "sensor_tpms", riesgo: "bajo" },
  { id: "egr", nombre: "Adaptación de la válvula EGR", sigla: "EGR", cuando: "Después de limpiar o cambiar la válvula EGR.", pieza: "valvula_egr", riesgo: "medio" },
  { id: "embrague", nombre: "Aprendizaje del embrague o de la caja", sigla: "CLUTCH", cuando: "Después de cambiar el embrague, la caja automática o su aceite, si el auto lo pide (cambios bruscos o tirones).", pieza: "caja_cambios", riesgo: "medio" },
  { id: "faros", nombre: "Faros adaptativos y nivelación", sigla: "AFS", cuando: "Después de cambiar un faro o su nivelador, o de reparar la suspensión.", pieza: null, zona: "motor_adelante", riesgo: "bajo" },
  { id: "ventanas", nombre: "Inicializar alzavidrios y techo", sigla: "WIN", cuando: "Después de desconectar la batería, si el subir o bajar automático ya no funciona.", pieza: null, zona: "tablero_conductor", riesgo: "bajo" },
  { id: "abs", nombre: "Purga del ABS", sigla: "ABS", cuando: "Si se abrió o cambió la unidad del ABS, o entró aire al circuito de frenos.", pieza: "unidad_abs", riesgo: "alto" },
  { id: "airbag", nombre: "Airbag (SRS)", sigla: "SRS", cuando: "Después de reparar la falla del airbag, para borrar el código y apagar la luz. Nunca para tapar una falla.", pieza: "modulo_airbag", riesgo: "alto" },
  { id: "dpf", nombre: "Regeneración del filtro DPF", sigla: "DPF", cuando: "En diésel, cuando el filtro de partículas está tapado (luz del DPF) o después de cambiarlo.", pieza: "filtro_dpf", riesgo: "alto", diesel: true },
  { id: "inyectores", nombre: "Codificar inyectores", sigla: "INJ", cuando: "En diésel common rail, al cambiar un inyector: se graba su código en el computador del motor.", pieza: "inyectores", riesgo: "alto", diesel: true },
  { id: "adblue", nombre: "Reset del AdBlue (urea)", sigla: "SCR", cuando: "En diésel con AdBlue, después de rellenar o cambiar piezas del sistema, si la luz no se apaga.", pieza: null, zona: "bajo_tanque", riesgo: "medio", diesel: true },
];

export const NOMBRE_RIESGO: Record<Riesgo, string> = {
  bajo: "Sencilla",
  medio: "Con cuidado",
  alto: "Delicada: hazla con escáner",
};

export const funcionPorId = (id: string) => FUNCIONES.find((f) => f.id === id) ?? null;

export interface VehiculoFuncion { marca: string; modelo: string; anio: string; motor: string; combustible: string }
export interface PeticionFuncion { funcion: string; vehiculo: VehiculoFuncion }

export type Aplica = "si" | "no" | "no_se";

export interface ProcedimientoFuncion {
  aplica: Aplica;
  /** Si este vehículo la tiene y por qué hace falta. */
  explicacion: string;
  /** Condiciones antes de empezar: contacto, motor, batería, temperatura… */
  antes: string[];
  /** Pasos sin escáner. Vacío si no hay un procedimiento a mano conocido para este modelo. */
  a_mano: string[];
  a_mano_seguro: boolean;
  /** Dónde está en el menú de un escáner y qué pide la pantalla. */
  con_escaner: string[];
  /** Cómo comprobar que quedó bien. */
  comprobar: string[];
  cuidado: string[];
  pieza: string;
  componente: IdPieza | null;
  zona: Zona | null;
  certeza: CertezaUbicacion;
  ubicacion: string;
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, max = 600) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const lista = (x: unknown, max = 10) => (Array.isArray(x) ? x.map((y) => texto(y, 400)).filter(Boolean).slice(0, max) : []);

export function leerPeticionFuncion(x: unknown): PeticionFuncion | null {
  if (!esObjeto(x) || !esObjeto(x.vehiculo) || !funcionPorId(texto(x.funcion, 20))) return null;
  const v = x.vehiculo;
  const vehiculo = { marca: texto(v.marca, 40), modelo: texto(v.modelo, 60), anio: texto(v.anio, 4), motor: texto(v.motor, 60), combustible: texto(v.combustible, 20) };
  if (!vehiculo.marca) return null;
  return { funcion: texto(x.funcion, 20), vehiculo };
}

/** Lee la respuesta de la IA. null si no sirve. */
export function leerProcedimiento(x: unknown): ProcedimientoFuncion | null {
  if (!esObjeto(x)) return null;
  const aplica: Aplica = x.aplica === "si" || x.aplica === "no" ? x.aplica : "no_se";
  const certezaTexto = texto(x.certeza, 120);
  // «Confirmada» solo puede venir de las ubicaciones del taller, y aquí no se mandan.
  const leida = CERTEZAS.find((c) => c === certezaTexto || NOMBRE_CERTEZA_IA[c] === certezaTexto) ?? "habitual";
  const certeza: CertezaUbicacion = leida === "confirmada" ? "habitual" : leida;
  const zona = leerZona(x.zona);
  const p: ProcedimientoFuncion = {
    aplica,
    explicacion: texto(x.explicacion, 800),
    antes: lista(x.antes, 6),
    a_mano: lista(x.a_mano, 12),
    a_mano_seguro: x.a_mano_seguro === true,
    con_escaner: lista(x.con_escaner, 10),
    comprobar: lista(x.comprobar, 5),
    cuidado: lista(x.cuidado, 4),
    pieza: texto(x.pieza, 60),
    componente: leerPieza(x.componente),
    zona,
    certeza,
    ubicacion: texto(x.ubicacion, 500),
  };
  if (!p.explicacion && !p.a_mano.length && !p.con_escaner.length) return null;
  if (!p.a_mano.length) p.a_mano_seguro = false;
  return p;
}

/** Las funciones delicadas no se hacen a mano aunque la IA proponga algo. */
export function sinAManoSiEsDelicada(f: FuncionEspecial, p: ProcedimientoFuncion): ProcedimientoFuncion {
  return f.riesgo === "alto" ? { ...p, a_mano: [], a_mano_seguro: false } : p;
}

/**
 * Qué pieza se dibuja: la del catálogo de la función manda (el reset de aceite es en el tablero, no en la ECU).
 * Lo que dijo la IA de su ubicación se usa solo si habla de esa misma pieza.
 */
export function piezaDeFuncion(f: FuncionEspecial, p: ProcedimientoFuncion | null): { componente: IdPieza | null; zona: Zona | null; pieza: string; ubicacion: string; certeza: CertezaUbicacion } {
  const coincide = !!p && (!f.pieza || p.componente === f.pieza);
  return {
    componente: f.pieza ?? (coincide ? p!.componente : null),
    zona: coincide && p!.zona ? p!.zona : f.zona ?? null,
    pieza: coincide ? p!.pieza : "",
    ubicacion: coincide ? p!.ubicacion : "",
    certeza: coincide ? p!.certeza : "habitual",
  };
}

/** El texto de la guía que se guarda: un paso por línea, los avisos con «Ojo:». */
export function pasosParaGuia(f: FuncionEspecial, p: ProcedimientoFuncion): string {
  const lineas: string[] = [];
  for (const c of p.cuidado) lineas.push(`Ojo: ${c}`);
  for (const a of p.antes) lineas.push(`Antes: ${a}`);
  if (p.a_mano.length) {
    lineas.push("Nota: a mano, sin escáner (según la IA: compruébalo con el manual o un video)");
    lineas.push(...p.a_mano);
  }
  if (p.con_escaner.length) {
    lineas.push(`Nota: con el escáner (${f.sigla})`);
    lineas.push(...p.con_escaner);
  }
  for (const c of p.comprobar) lineas.push(`Comprobar: ${c}`);
  return lineas.join("\n").slice(0, 4000);
}

const CLAVE_CACHE = "repar-funcion-v1";
const DURA_MS = 30 * 86_400_000;
export const claveFuncion = (funcion: string, v: VehiculoFuncion) => `${funcion}|${[v.marca, v.modelo, v.anio, v.motor].join(" ").toLowerCase().trim()}`;

/** Lo ya consultado se guarda 30 días en el navegador: no se gasta IA dos veces en lo mismo. */
export function procedimientoGuardado(clave: string): ProcedimientoFuncion | null {
  try {
    const todo = JSON.parse(localStorage.getItem(CLAVE_CACHE) ?? "{}") as Record<string, { en: number; p: unknown }>;
    const e = todo[clave];
    return e && Date.now() - e.en < DURA_MS ? leerProcedimiento(e.p) : null;
  } catch {
    return null;
  }
}

export function guardarProcedimiento(clave: string, p: ProcedimientoFuncion) {
  try {
    const todo = JSON.parse(localStorage.getItem(CLAVE_CACHE) ?? "{}") as Record<string, { en: number; p: unknown }>;
    for (const [k, e] of Object.entries(todo)) if (Date.now() - e.en > DURA_MS) delete todo[k];
    todo[clave] = { en: Date.now(), p };
    localStorage.setItem(CLAVE_CACHE, JSON.stringify(todo));
  } catch {
    // Sin espacio: solo no queda guardado.
  }
}
