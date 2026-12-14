import { create } from "zustand";
import { agregarDato, MAX_DATOS_FICHA, type DatoNuevo } from "./guias";
import type { Accion, Contexto, Correccion } from "./acciones";
import { buscarModelo } from "./catalogo";
import { responderConsulta } from "./consultas";
import { buscar, estaActiva, ordenActiva, ordenesDe } from "./busqueda";
import { textoCuando } from "./cuando";
import { MAX_DETALLE } from "./gastos";
import { describirAlta, describirBaja, describirCambio, MAX_EVENTO, ordenDe, textoDeAdjuntos, tipoDeTabla } from "./historial";
import { prepararFoto, revisarVideo } from "./imagen";
import { PIEZA_POR_ID } from "./piezas";
import { buscarPrecios, referencias } from "./precios";
import { crearRepo, quitarEnCascada, supabase, type Repo } from "./repo";
import { quitarVersion, tipoDictado } from "./seleccion";
import { cargarMarca } from "./sii";
import { dinero, fechaCorta, fechaHora, miles, normalizar, placaBonita, placaLimpia, soloDigitos } from "./texto";
import { tiemposAlCambiar } from "./tiempos";
import {
  FICHA_VACIA, NOMBRE_ESTADO, PERFIL_INICIAL,
  type Adjunto, type Cita, type Cliente, type Datos, type Escaneo, type EstadoOrden, type Evento, type Ficha, type Fila, type Foto, type Gasto, type Guia, type MetodoPago, type Orden, type Pago, type Perfil, type Tabla, type TipoCliente, type TipoEvento, type Trabajo, type TrabajoNuevo, type Vehiculo,
} from "./tipos";

export interface Aviso {
  id: number;
  texto: string;
  error: boolean;
  deshacer?: () => void;
}

/** Foto de una orden que todavía no se crea. Vive en la memoria hasta guardar. */
export interface FotoFicha {
  id: string;
  jpg: Blob;
  url: string;
}

interface Estado extends Datos {
  sesion: "cargando" | "sin_sesion" | "lista" | "error";
  correo: string | null;
  errorCarga: string;
  ficha: Ficha;
  fotosFicha: FotoFicha[];
  /** La cita con la que se empezó este ingreso. */
  citaFicha: string | null;
  avisos: Aviso[];
}

const VACIO: Datos = { perfil: PERFIL_INICIAL, clientes: [], vehiculos: [], ordenes: [], trabajos: [], eventos: [], fotos: [], pagos: [], gastos: [], citas: [], guias: [], escaneos: [] };

export const useTaller = create<Estado>(() => ({
  ...VACIO,
  sesion: "cargando",
  correo: null,
  errorCarga: "",
  ficha: FICHA_VACIA,
  fotosFicha: [],
  citaFicha: null,
  avisos: [],
}));

const set = useTaller.setState;
const get = useTaller.getState;
let repo: Repo;

export const modoDemo = supabase === null;
export const nuevoId = () => crypto.randomUUID();
const ahora = () => new Date().toISOString();
const datosActuales = (): Datos => {
  const { perfil, clientes, vehiculos, ordenes, trabajos, eventos, fotos, pagos, gastos, citas, guias, escaneos } = get();
  return { perfil, clientes, vehiculos, ordenes, trabajos, eventos, fotos, pagos, gastos, citas, guias, escaneos };
};

let siguienteAviso = 1;
export function avisar(texto: string, opciones: { error?: boolean; deshacer?: () => void } = {}) {
  const id = siguienteAviso++;
  set((s) => ({ avisos: [...s.avisos.filter((a) => a.deshacer).slice(-1), { id, texto, error: opciones.error ?? false, deshacer: opciones.deshacer }] }));
  setTimeout(() => cerrarAviso(id), opciones.error || opciones.deshacer ? 14_000 : 7000);
}
export function cerrarAviso(id: number) {
  set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) }));
}
const mensaje = (e: unknown) => (e instanceof Error ? e.message : "Ocurrió un error inesperado.");

// --- Sesión ---

let cuenta: string | null | undefined;
let carga = 0;
export async function cargarDatos(userId: string | null, correo: string | null = null) {
  // Supabase avisa varias veces de la misma sesión (por ejemplo, al volver a la pestaña).
  if (cuenta === userId && get().sesion === "lista") return;
  cuenta = userId;
  // Si se pide dos veces seguidas, solo vale la última: si no, parecería que todo cambió.
  const esta = ++carga;
  repo = crearRepo(userId);
  soltarFotosFicha();
  set({ ...VACIO, sesion: "cargando", correo, ficha: FICHA_VACIA });
  try {
    const datos = await repo.cargar();
    if (cuenta === userId && esta === carga) set({ ...datos, sesion: "lista" });
  } catch (e) {
    if (cuenta === userId && esta === carga) set({ sesion: "error", errorCarga: mensaje(e) });
  }
}

export function olvidarSesion() {
  cuenta = undefined;
  soltarFotosFicha();
  set({ ...VACIO, sesion: "sin_sesion", correo: null, ficha: FICHA_VACIA });
}

// --- Cambios. Se ven al instante y se revierten solos si no se pueden guardar. ---

export async function insertar<T extends Tabla>(tabla: T, filas: Fila<T>[]): Promise<boolean> {
  const ids = new Set(filas.map((f) => f.id));
  set((s) => ({ [tabla]: [...s[tabla], ...filas] }) as Partial<Estado>);
  try {
    await repo.insertar(tabla, filas);
    if (filas.length) registrar(ordenDe(tabla, filas[0], get().ordenes), describirAlta(tabla, filas), tabla);
    return true;
  } catch (e) {
    set((s) => ({ [tabla]: (s[tabla] as { id: string }[]).filter((x) => !ids.has(x.id)) }) as Partial<Estado>);
    avisar(mensaje(e), { error: true });
    return false;
  }
}

export async function actualizar<T extends Tabla>(tabla: T, id: string, cambios: Partial<Fila<T>>): Promise<boolean> {
  const previa = (get()[tabla] as Fila<T>[]).find((x) => x.id === id);
  if (!previa) return false;
  const aplicar = (c: Partial<Fila<T>>) =>
    set((s) => ({ [tabla]: (s[tabla] as Fila<T>[]).map((x) => (x.id === id ? { ...x, ...c } : x)) }) as Partial<Estado>);
  aplicar(cambios);
  try {
    await repo.actualizar(tabla, id, cambios);
    registrar(ordenDe(tabla, previa, get().ordenes), describirCambio(tabla, previa, cambios), tabla);
    return true;
  } catch (e) {
    // Solo se devuelven los campos tocados: otro cambio pudo guardarse mientras tanto.
    aplicar(Object.fromEntries(Object.keys(cambios).map((k) => [k, previa[k as keyof Fila<T>]])) as Partial<Fila<T>>);
    avisar(mensaje(e), { error: true });
    return false;
  }
}

/** El borrado espera la confirmación de la base antes de quitarlo de la pantalla. */
export async function borrar(tabla: Tabla, id: string): Promise<boolean> {
  try {
    const fila = (get()[tabla] as { id: string }[]).find((x) => x.id === id) as Fila<typeof tabla> | undefined;
    const despues = quitarEnCascada(datosActuales(), tabla, id);
    const quedan = new Set(despues.fotos.map((f) => f.id));
    const rutas = get().fotos.filter((f) => !quedan.has(f.id)).map((f) => f.ruta);
    await repo.borrar(tabla, id);
    set(quitarEnCascada(datosActuales(), tabla, id));
    if (fila) registrar(ordenDe(tabla, fila, get().ordenes), describirBaja(tabla, fila), tabla);
    // Los archivos se limpian al final: si fallara, solo quedaría un archivo suelto y privado.
    await Promise.allSettled(rutas.map((r) => repo.borrarArchivo(r)));
    return true;
  } catch (e) {
    avisar(mensaje(e), { error: true });
    return false;
  }
}

export async function guardarPerfil(perfil: Perfil): Promise<boolean> {
  try {
    await repo.guardarPerfil(perfil);
    set({ perfil });
    avisar("Ajustes guardados");
    return true;
  } catch (e) {
    avisar(mensaje(e), { error: true });
    return false;
  }
}

// --- Historial ---

/** Cada cambio guardado queda en el historial de su orden, con fecha y hora. */
function registrar(orden_id: string | null, texto: string | null, tabla: Tabla) {
  // Si se borró la orden completa, su historial se borra con ella.
  if (texto && orden_id && get().ordenes.some((o) => o.id === orden_id)) void anotar(orden_id, texto, tipoDeTabla(tabla));
}

export async function anotar(orden_id: string, texto: string, tipo: TipoEvento = "nota", creado_en = ahora()): Promise<string | null> {
  const id = nuevoId();
  const listo = await insertar("eventos", [{ id, orden_id, tipo, texto: texto.trim().slice(0, MAX_EVENTO), creado_en, editado_en: null }]);
  return listo ? id : null;
}

/** Sube todos los archivos o ninguno. Devuelve null si alguno falla. */
async function subirAdjuntos(orden_id: string, evento_id: string, adjuntos: Adjunto[], creado_en: string): Promise<Foto[] | null> {
  const subidas: Foto[] = [];
  try {
    for (const a of adjuntos) {
      const id = nuevoId();
      subidas.push({ id, orden_id, ruta: await repo.subirArchivo(id, orden_id, a.archivo), descripcion: null, creado_en, evento_id, tipo: a.tipo });
    }
    return subidas;
  } catch (e) {
    await soltarArchivos(subidas);
    avisar(`No se guardó. ${mensaje(e)}`, { error: true });
    return null;
  }
}
const soltarArchivos = (fotos: Foto[]) => Promise.allSettled(fotos.map((f) => repo.borrarArchivo(f.ruta)));

export interface NotaNueva {
  texto: string;
  precio: number | null;
  adjuntos: Adjunto[];
  /** El registro que se comenta. */
  padre_id?: string | null;
  /** El trabajo en el que se avanzó. */
  trabajo_id?: string | null;
  creado_en?: string;
}

/** Guarda la nota o el comentario con sus fotos, videos y precio. Se guarda todo o nada. */
export async function publicar(orden_id: string, nota: NotaNueva): Promise<boolean> {
  const creado_en = nota.creado_en ?? ahora();
  const id = await guardarNota(orden_id, { ...nota, creado_en });
  if (!id) return false;
  avisar(`${nota.padre_id ? "Comentario guardado" : nota.trabajo_id ? "Avance guardado" : "Nota guardada"}: ${fechaHora(creado_en)}`, { deshacer: () => void borrar("eventos", id) });
  return true;
}

/** `antes` guarda lo que la nota necesita, cuando los archivos ya están listos. Devuelve el id de la nota, o null si no se guardó. */
async function guardarNota(
  orden_id: string, { texto, precio, adjuntos, padre_id = null, trabajo_id = null, creado_en }: NotaNueva & { creado_en: string }, antes?: () => Promise<boolean>,
): Promise<string | null> {
  const id = nuevoId();
  // Primero los archivos, que son lo que más puede fallar.
  const fotos = await subirAdjuntos(orden_id, id, adjuntos, creado_en);
  if (!fotos) return null;
  const evento: Evento = { id, orden_id, tipo: "nota", texto: texto.trim().slice(0, MAX_EVENTO) || textoDeAdjuntos(adjuntos), creado_en, editado_en: null, precio, padre_id, trabajo_id };
  if ((antes && !(await antes())) || !(await insertar("eventos", [evento]))) {
    await soltarArchivos(fotos);
    return null;
  }
  if (fotos.length && !(await insertar("fotos", fotos))) {
    await borrar("eventos", id);
    await soltarArchivos(fotos);
    return null;
  }
  return id;
}

/** Agrega un trabajo con lo que se contó, sus fotos y sus videos. Se guarda todo o nada. */
export async function publicarTrabajo(orden_id: string, trabajo: TrabajoNuevo, nota: NotaNueva & { creado_en: string }): Promise<boolean> {
  const [fila] = filasDeTrabajo(orden_id, [trabajo], nota.creado_en);
  let creado = false;
  const crear = async () => (creado = await insertar("trabajos", [fila]));
  if (!nota.texto.trim() && !nota.adjuntos.length) {
    if (!(await crear())) return false;
    avisar("Trabajo agregado", { deshacer: () => void borrar("trabajos", fila.id) });
    return true;
  }
  const id = await guardarNota(orden_id, { ...nota, trabajo_id: fila.id }, crear);
  if (!id) {
    if (creado) await borrar("trabajos", fila.id);
    return false;
  }
  avisar("Trabajo y avance guardados", {
    deshacer: () => {
      // Primero el avance: si se borrara solo el trabajo, quedaría en Historial.
      void borrar("eventos", id).then((listo) => listo && borrar("trabajos", fila.id));
    },
  });
  return true;
}

/** Agrega fotos o videos a una nota ya guardada. */
export async function sumarAdjuntos(evento: Evento, adjuntos: Adjunto[]): Promise<boolean> {
  const fotos = await subirAdjuntos(evento.orden_id, evento.id, adjuntos, ahora());
  if (!fotos) return false;
  if (await insertar("fotos", fotos)) return true;
  await soltarArchivos(fotos);
  return false;
}

/** Sin Supabase, el límite es el espacio de este equipo. Su plan gratis acepta archivos de hasta 50 MB. */
export const MAX_VIDEO_MB = modoDemo ? 200 : 50;

/** Prepara las fotos y revisa los videos. Avisa cuáles no sirven. */
export async function prepararAdjunto(archivo: File): Promise<Adjunto | null> {
  let listo: Blob | null;
  const tipo = archivo.type.startsWith("video/") ? "video" : "foto";
  if (tipo === "video") {
    try {
      await revisarVideo(archivo, MAX_VIDEO_MB);
      listo = archivo;
    } catch (e) {
      avisar(mensaje(e), { error: true });
      return null;
    }
  } else {
    listo = await leerArchivo(archivo);
  }
  return listo && { id: nuevoId(), archivo: listo, tipo, url: URL.createObjectURL(listo) };
}

/** Cambia solo la fecha y la hora. Como pasa a otro día, se puede deshacer desde el aviso. */
export async function cambiarFecha(evento: Evento, creado_en: string): Promise<boolean> {
  if (!(await actualizar("eventos", evento.id, { creado_en, editado_en: ahora() }))) return false;
  avisar(`Fecha cambiada: ${fechaHora(creado_en)}`, { deshacer: () => void actualizar("eventos", evento.id, { creado_en: evento.creado_en, editado_en: evento.editado_en ?? null }) });
  return true;
}

export async function corregirEvento(id: string, cambios: Pick<Evento, "texto" | "creado_en"> & Partial<Pick<Evento, "precio">>): Promise<boolean> {
  const listo = await actualizar("eventos", id, { ...cambios, texto: cambios.texto.trim().slice(0, MAX_EVENTO), editado_en: ahora() });
  if (listo) avisar("Registro corregido");
  return listo;
}

// --- Órdenes ---

export async function registrarCobro(ordenId: string, cobro: { monto: number; metodo: MetodoPago; nota?: string | null; creado_en?: string }): Promise<boolean> {
  const pago: Pago = { id: nuevoId(), orden_id: ordenId, monto: cobro.monto, metodo: cobro.metodo, nota: cobro.nota?.trim().slice(0, 300) || null, creado_en: cobro.creado_en ?? ahora() };
  if (!(await insertar("pagos", [pago]))) return false;
  avisar(`Cobro de ${dinero(pago.monto, get().perfil)} registrado`, { deshacer: () => void borrar("pagos", pago.id) });
  return true;
}

export async function registrarGasto(gasto: Omit<Gasto, "id" | "creado_en"> & { creado_en?: string }): Promise<boolean> {
  const nuevo: Gasto = { ...gasto, id: nuevoId(), detalle: gasto.detalle.trim().slice(0, MAX_DETALLE), creado_en: gasto.creado_en ?? ahora() };
  if (!(await insertar("gastos", [nuevo]))) return false;
  avisar(`Gasto de ${dinero(nuevo.monto, get().perfil)} registrado`, { deshacer: () => void borrar("gastos", nuevo.id) });
  return true;
}

export type DatosCita = Omit<Cita, "id" | "estado" | "creado_en" | "editado_en" | "enlace" | "recordados" | "respuesta" | "respondida_en">;

export async function guardarCita(datos: DatosCita): Promise<Cita | null> {
  const cita: Cita = { ...datos, id: nuevoId(), estado: "pendiente", creado_en: ahora(), editado_en: null, enlace: nuevoId(), recordados: [] };
  if (!(await insertar("citas", [cita]))) return null;
  avisar(`Cita guardada: ${textoCuando(cita.fecha)}`, { deshacer: () => void borrar("citas", cita.id) });
  return cita;
}

/** Si cambia la fecha o el aviso, o se vuelve a programar, el aviso se calcula otra vez. */
export async function cambiarCita(cita: Cita, cambios: Partial<DatosCita> & Partial<Pick<Cita, "estado">>): Promise<boolean> {
  const otra = { ...cita, ...cambios };
  const otraHora = Date.parse(otra.fecha) !== Date.parse(cita.fecha);
  const deNuevo = otraHora || otra.aviso_min !== cita.aviso_min || (otra.estado === "pendiente" && cita.estado !== "pendiente");
  // Con otro día u hora, el cliente tiene que volver a confirmar. La base también lo borra.
  const respuesta = otraHora ? { respuesta: null, respondida_en: null } : {};
  return actualizar("citas", cita.id, deNuevo ? { ...cambios, ...respuesta, editado_en: ahora() } : cambios);
}

/** Trae lo que respondieron los clientes desde su enlace y los WhatsApp que envió solo el servidor, sin tocar nada más. */
export async function refrescarRespuestas(): Promise<void> {
  if (!supabase || get().sesion !== "lista") return;
  const { data, error } = await supabase.from("citas").select("id, respuesta, respondida_en, recordados").eq("estado", "pendiente");
  if (error || !data) return;
  type Fila = Pick<Cita, "id" | "respuesta" | "respondida_en" | "recordados">;
  const nuevas = new Map((data as Fila[]).map((f) => [f.id, f]));
  const distinta = (c: Cita) => {
    const f = nuevas.get(c.id);
    return f !== undefined && ((f.respuesta ?? null) !== (c.respuesta ?? null) || (f.respondida_en ?? null) !== (c.respondida_en ?? null)
      || (f.recordados ?? []).join(" ") !== (c.recordados ?? []).join(" "));
  };
  if (!get().citas.some(distinta)) return;
  set((s) => ({
    citas: s.citas.map((c) => {
      if (!distinta(c)) return c;
      const f = nuevas.get(c.id)!;
      return { ...c, respuesta: f.respuesta ?? null, respondida_en: f.respondida_en ?? null, recordados: f.recordados ?? [] };
    }),
  }));
}

/** Anota que el WhatsApp al cliente se envió o se omitió, para no pedirlo otra vez en ningún equipo. */
export function marcarRecordatorio(cita: Cita, clave: string): Promise<boolean> {
  const actual = get().citas.find((c) => c.id === cita.id) ?? cita;
  const previos = actual.recordados ?? [];
  if (previos.includes(clave)) return Promise.resolve(true);
  return actualizar("citas", cita.id, { recordados: [...previos, clave].slice(-30) });
}

/** Devuelve el cliente creado, o el que ya existía con ese nombre y teléfono. */
export async function crearCliente(nombre: string, telefono: string, tipo: TipoCliente | null): Promise<Cliente | null> {
  const previo = get().clientes.find((c) => normalizar(c.nombre) === normalizar(nombre.trim()) && soloDigitos(c.telefono) === soloDigitos(telefono));
  if (previo) {
    avisar("Ese cliente ya está registrado");
    return previo;
  }
  const cliente: Cliente = {
    id: nuevoId(), tipo, nombre: nombre.trim().slice(0, 120), telefono: telefono.trim().slice(0, 40), correo: null, documento: null, notas: null, creado_en: ahora(),
  };
  if (!(await insertar("clientes", [cliente]))) return null;
  avisar("Cliente guardado");
  return cliente;
}

export async function cambiarEstado(ordenId: string, estado: EstadoOrden, conDeshacer = true) {
  const orden = get().ordenes.find((o) => o.id === ordenId);
  if (!orden || orden.estado === estado) return;
  const { estado: anterior, entregado_en, iniciado_en, terminado_en } = orden;
  const momento = ahora();
  const cambios = { estado, ...(estado === "recibido" && entregado_en ? { entregado_en: null } : {}), ...tiemposAlCambiar(orden, estado, momento) };
  if (!(await actualizar("ordenes", ordenId, cambios))) return;
  avisar(`Orden ${orden.numero}: ${NOMBRE_ESTADO[estado].toLowerCase()}`, {
    deshacer: conDeshacer
      ? () => {
          // También se devuelven los tiempos. Si alguien la cambió después, se respeta ese cambio.
          if (get().ordenes.find((o) => o.id === ordenId)?.estado === estado) void actualizar("ordenes", ordenId, { estado: anterior, entregado_en, iniciado_en, terminado_en });
        }
      : undefined,
  });
}

/** «hecho» no es una columna: se guarda en el estado. */
const filasDeTrabajo = (ordenId: string, nuevos: TrabajoNuevo[], momento: string): Trabajo[] =>
  nuevos.map(({ hecho = false, ...t }) => ({
    ...t,
    titulo: t.titulo.slice(0, 300),
    piezas: t.piezas.filter((p) => PIEZA_POR_ID.has(p)),
    id: nuevoId(), orden_id: ordenId, estado: hecho ? "hecho" : "pendiente", mano_obra: 0, repuestos: 0, iniciado_en: null, hecho_en: hecho ? momento : null, creado_en: momento,
  }));

export async function agregarTrabajos(ordenId: string, nuevos: TrabajoNuevo[]) {
  const filas = filasDeTrabajo(ordenId, nuevos, ahora());
  if (!(await insertar("trabajos", filas))) return;
  avisar(filas.length === 1 ? "Trabajo agregado" : `${filas.length} trabajos agregados`, {
    deshacer: () => filas.forEach((t) => void borrar("trabajos", t.id)),
  });
}

export async function cambiarEstadoTrabajos(ids: string[], estado: Trabajo["estado"]) {
  const trabajos = get().trabajos.filter((t) => ids.includes(t.id) && t.estado !== estado);
  const cambiados: Trabajo[] = [];
  for (const t of trabajos) {
    const momento = ahora();
    const iniciado_en = estado === "pendiente" ? null : estado === "en_proceso" ? (t.iniciado_en ?? momento) : t.iniciado_en;
    if (!(await actualizar("trabajos", t.id, { estado, iniciado_en, hecho_en: estado === "hecho" ? momento : null }))) break;
    cambiados.push(t);
  }
  return cambiados;
}

/** Igual que el cambio a mano, pero con Deshacer: el asistente pudo entender mal. */
async function marcarPorVoz(ids: string[], estado: Trabajo["estado"]) {
  const cambiados = await cambiarEstadoTrabajos(ids, estado);
  if (!cambiados.length) return;
  avisar(cambiados.length === 1 ? "Trabajo actualizado" : `${cambiados.length} trabajos actualizados`, {
    deshacer: () => {
      for (const t of cambiados) {
        // Si alguien lo cambió después, se respeta ese cambio.
        if (get().trabajos.find((x) => x.id === t.id)?.estado !== estado) continue;
        void actualizar("trabajos", t.id, { estado: t.estado, iniciado_en: t.iniciado_en, hecho_en: t.hecho_en });
      }
    },
  });
}

/** Guarda una foto ya preparada y devuelve su id, o null si no se pudo. */
async function guardarFotoId(ordenId: string, jpg: Blob, descripcion: string | null = null): Promise<string | null> {
  try {
    const id = nuevoId();
    const ruta = await repo.subirArchivo(id, ordenId, jpg);
    const guardada = await insertar("fotos", [{ id, orden_id: ordenId, ruta, descripcion, creado_en: ahora() }]);
    if (!guardada) await repo.borrarArchivo(ruta).catch(() => {});
    return guardada ? id : null;
  } catch (e) {
    avisar(mensaje(e), { error: true });
    return null;
  }
}

export const guardarFoto = async (ordenId: string, jpg: Blob): Promise<boolean> => (await guardarFotoId(ordenId, jpg)) !== null;

/** La foto que sube el taller pasa a ser la del vehículo, en lugar de la foto referencial. También queda en las fotos de la visita. */
export async function cambiarFotoVehiculo(vehiculoId: string, ordenId: string, archivo: File): Promise<boolean> {
  const jpg = await leerArchivo(archivo);
  if (!jpg) return false;
  const anterior = get().vehiculos.find((v) => v.id === vehiculoId)?.foto ?? null;
  const id = await guardarFotoId(ordenId, jpg, "Foto del vehículo");
  if (!id || !(await actualizar("vehiculos", vehiculoId, { foto: id }))) return false;
  avisar("Foto del vehículo cambiada", { deshacer: () => void actualizar("vehiculos", vehiculoId, { foto: anterior }) });
  return true;
}

/** Vuelve a la foto referencial del modelo. La foto subida sigue en la visita. */
export async function quitarFotoVehiculo(vehiculoId: string): Promise<void> {
  const anterior = get().vehiculos.find((v) => v.id === vehiculoId)?.foto ?? null;
  if (anterior && (await actualizar("vehiculos", vehiculoId, { foto: null }))) {
    avisar("Se muestra otra vez la foto referencial", { deshacer: () => void actualizar("vehiculos", vehiculoId, { foto: anterior }) });
  }
}

// --- Guías de reparación ---

/** Guarda lo leído con el escáner. Devuelve el id, o null si no se pudo. */
export async function guardarEscaneo(datos: Omit<Escaneo, "id" | "creado_en">): Promise<string | null> {
  const escaneo: Escaneo = { ...datos, id: nuevoId(), creado_en: ahora() };
  return (await insertar("escaneos", [escaneo])) ? escaneo.id : null;
}

export type GuiaNueva = Omit<Guia, "id" | "creado_en" | "editado_en">;

/** Guarda un dato confirmado desde internet en la ficha de su vehículo. Devuelve el id de la ficha. */
export async function guardarDatoDeInternet(d: DatoNuevo): Promise<string | null> {
  const r = agregarDato(get().guias, d);
  if (!r) {
    avisar(`La ficha ya tiene ${MAX_DATOS_FICHA} datos. Borra alguno en Guías.`, { error: true });
    return null;
  }
  return guardarGuia(r.guia, r.id);
}

/** Guarda una guía nueva o los cambios de una existente. Devuelve su id. */
export async function guardarGuia(datos: GuiaNueva, id?: string): Promise<string | null> {
  const limpia: GuiaNueva = { ...datos, titulo: datos.titulo.trim().slice(0, 160) };
  if (id) {
    const listo = await actualizar("guias", id, { ...limpia, editado_en: ahora() });
    if (listo) avisar("Guía guardada");
    return listo ? id : null;
  }
  const nueva: Guia = { ...limpia, id: nuevoId(), creado_en: ahora(), editado_en: null };
  if (!(await insertar("guias", [nueva]))) return null;
  avisar("Guía creada");
  return nueva.id;
}

/** Se borra con sus fotos. */
export async function borrarGuia(id: string): Promise<boolean> {
  const guia = get().guias.find((g) => g.id === id);
  const fotos = [...(guia?.fotos ?? []), ...(guia?.archivos ?? []).map((a) => a.ruta)];
  if (!(await borrar("guias", id))) return false;
  await Promise.allSettled(fotos.map((r) => repo.borrarArchivo(r)));
  avisar("Guía eliminada");
  return true;
}

/** Sube la foto a la carpeta de las guías y devuelve su ruta. Todavía no queda en ninguna guía. */
export async function subirFotoGuia(archivo: File): Promise<string | null> {
  const jpg = await leerArchivo(archivo);
  if (!jpg) return null;
  try {
    return await repo.subirArchivo(nuevoId(), "guias", jpg);
  } catch (e) {
    avisar(mensaje(e), { error: true });
    return null;
  }
}

export const MAX_PDF_MB = 25;

/** Sube un manual o diagrama en PDF y devuelve su ruta. */
export async function subirPdfGuia(archivo: File): Promise<string | null> {
  if (archivo.type !== "application/pdf" && !/\.pdf$/i.test(archivo.name)) {
    avisar("Ese archivo no es un PDF.", { error: true });
    return null;
  }
  if (archivo.size > MAX_PDF_MB * 1024 * 1024) {
    avisar(`El PDF pesa más de ${MAX_PDF_MB} MB. Guarda solo las páginas que necesitas.`, { error: true });
    return null;
  }
  try {
    return await repo.subirArchivo(nuevoId(), "guias", archivo.type === "application/pdf" ? archivo : new Blob([archivo], { type: "application/pdf" }));
  } catch (e) {
    avisar(mensaje(e), { error: true });
    return null;
  }
}

/** Las fotos que se subieron pero no quedaron en la guía, por ejemplo al cancelar. */
export const soltarFotosGuia = (rutas: string[]) => void Promise.allSettled(rutas.map((r) => repo.borrarArchivo(r)));

/** Reduce la foto y avisa si el archivo no sirve. */
export async function leerArchivo(archivo: File): Promise<Blob | null> {
  try {
    return await prepararFoto(archivo);
  } catch (e) {
    avisar(e instanceof DOMException ? "Ese archivo no es una imagen compatible." : mensaje(e), { error: true });
    return null;
  }
}

export async function subirFoto(ordenId: string, archivo: File) {
  const jpg = await leerArchivo(archivo);
  if (jpg && (await guardarFoto(ordenId, jpg))) avisar("Foto agregada");
}

export const MAX_FOTOS_FICHA = 10;

/** Devuelve false si ya se llegó al máximo. */
export function agregarFotoFicha(jpg: Blob): boolean {
  if (get().fotosFicha.length >= MAX_FOTOS_FICHA) {
    avisar(`Puedes agregar hasta ${MAX_FOTOS_FICHA} fotos. Después de crear la orden puedes sumar más.`, { error: true });
    return false;
  }
  set((s) => ({ fotosFicha: [...s.fotosFicha, { id: nuevoId(), jpg, url: URL.createObjectURL(jpg) }] }));
  return true;
}

export function quitarFotoFicha(id: string) {
  const foto = get().fotosFicha.find((f) => f.id === id);
  if (foto) URL.revokeObjectURL(foto.url);
  set((s) => ({ fotosFicha: s.fotosFicha.filter((f) => f.id !== id) }));
}

function soltarFotosFicha() {
  get().fotosFicha.forEach((f) => URL.revokeObjectURL(f.url));
  set({ fotosFicha: [] });
}

export const urlFoto = (ruta: string) => repo.urlArchivo(ruta);

// --- Ingreso ---

export function editarFicha(cambios: Partial<Ficha>) {
  set((s) => ({ ficha: { ...s.ficha, ...cambios } }));
}
export function limpiarFicha() {
  soltarFotosFicha();
  set({ ficha: FICHA_VACIA, citaFicha: null });
}

export function usarVehiculo(v: Vehiculo, c: Cliente) {
  editarFicha({
    cliente_id: c.id, cliente_tipo: "antiguo", nombre: c.nombre, telefono: c.telefono, vehiculo_id: v.id, tipo: v.tipo, marca: v.marca, modelo: v.modelo,
    version: v.version ?? "", codigo_sii: v.codigo_sii, puertas: v.puertas, anio: v.anio?.toString() ?? "", placa: v.placa ?? "", vin: v.vin ?? "",
    color: v.color ?? "", km: "", combustible: v.combustible ?? "", transmision: v.transmision ?? "", traccion: v.traccion ?? "",
    motor: v.motor ?? "", cilindros: v.cilindros?.toString() ?? "", potencia: v.potencia ?? "",
  });
}

/** Usa un cliente registrado. El vehículo se elige después. */
export function usarCliente(c: Cliente) {
  editarFicha({ cliente_id: c.id, cliente_tipo: "antiguo", nombre: c.nombre, telefono: c.telefono });
}

export function faltantes(f: Ficha): string[] {
  return (
    [
      [f.nombre.trim(), "nombre del cliente"],
      [soloDigitos(f.telefono).length >= 7, "teléfono"],
      [f.marca.trim(), "marca"],
      [f.modelo.trim(), "modelo"],
      [f.tipo, "carrocería"],
    ] as const
  )
    .filter(([ok]) => !ok)
    .map(([, nombre]) => nombre);
}

/** Crea la orden y devuelve su id, o null si falta algo o no se pudo guardar. */
let guardando = false;
export async function guardarFicha(): Promise<string | null> {
  if (guardando) return null;
  const { ficha: f, clientes, vehiculos, citas, citaFicha } = get();
  const cita = citas.find((c) => c.id === citaFicha && c.estado === "pendiente");
  const falta = faltantes(f);
  if (falta.length || !f.tipo) {
    avisar(`Falta: ${falta.join(", ")}`, { error: true });
    return null;
  }
  const texto = (t: string) => t.trim() || null;
  const numero = (t: string) => (soloDigitos(t) ? Number(soloDigitos(t)) : null);
  const anio = numero(f.anio);
  if (anio !== null && (anio < 1900 || anio > 2100)) {
    avisar("Revisa el año del vehículo", { error: true });
    return null;
  }

  const placa = placaLimpia(f.placa) || null;
  if (placa && vehiculos.some((v) => v.placa === placa && v.id !== f.vehiculo_id)) {
    avisar("Esa patente ya está registrada. Toca «Usar sus datos» para crear la orden.", { error: true });
    return null;
  }
  // Si se escribió otro nombre o patente, es otro cliente o vehículo: no se pisa el registrado.
  const nombre = normalizar(f.nombre.trim());
  const telefono = soloDigitos(f.telefono);
  const clientePrevio =
    clientes.find((c) => c.id === f.cliente_id && normalizar(c.nombre) === nombre) ??
    clientes.find((c) => normalizar(c.nombre) === nombre && soloDigitos(c.telefono) === telefono);
  const vehiculoPrevio = vehiculos.find((v) => v.id === f.vehiculo_id && (!v.placa || !placa || v.placa === placa));
  const creado_en = ahora();
  const cliente: Cliente = {
    ...(clientePrevio ?? { id: nuevoId(), tipo: f.cliente_tipo === "antiguo" ? "antiguo" : null, correo: null, documento: null, notas: null, creado_en }),
    nombre: f.nombre.trim(), telefono: f.telefono.trim(),
  };
  const km = numero(f.km);
  const vehiculo: Vehiculo = {
    ...(vehiculoPrevio ?? { id: nuevoId(), aceite: null, refrigerante: null, neumaticos: null, bateria: null, foto: null, notas: null, resumen: null, resumen_clave: null, resumen_en: null, creado_en }),
    cliente_id: cliente.id, tipo: f.tipo, marca: f.marca.trim(), modelo: f.modelo.trim(), version: texto(f.version), codigo_sii: f.codigo_sii,
    puertas: f.puertas, anio, placa, vin: texto(f.vin.toUpperCase()), color: texto(f.color), km: km ?? vehiculoPrevio?.km ?? null,
    combustible: texto(f.combustible), transmision: texto(f.transmision), traccion: texto(f.traccion), motor: texto(f.motor),
    cilindros: numero(f.cilindros), potencia: texto(f.potencia),
  };
  const orden: Orden = {
    id: nuevoId(), numero: 0, cliente_id: cliente.id, vehiculo_id: vehiculo.id, estado: "recibido", motivo: texto(f.motivo), diagnostico: null,
    notas: null, km_ingreso: km, nivel_combustible: f.nivel_combustible, fecha_prometida: texto(f.fecha_prometida),
    valor: null, iniciado_en: null, terminado_en: null, entregado_en: null, creado_en,
  };
  const trabajos: Trabajo[] = f.trabajos.map(({ hecho: _, ...t }) => ({
    ...t, id: nuevoId(), orden_id: orden.id, estado: "pendiente", mano_obra: 0, repuestos: 0, iniciado_en: null, hecho_en: null, creado_en,
  }));
  const evento: Evento = { id: nuevoId(), orden_id: orden.id, tipo: "cambio", creado_en, editado_en: null,
    texto: ["Orden creada y vehículo recibido", orden.motivo && `Motivo: ${orden.motivo}`, trabajos.length && `Trabajos: ${trabajos.map((t) => t.titulo).join("; ")}`]
      .filter(Boolean).join(". ").slice(0, 500),
  };

  guardando = true;
  try {
    orden.numero = await repo.registrarIngreso({ cliente, vehiculo, orden, trabajos, evento });
  } catch (e) {
    avisar(mensaje(e), { error: true });
    return null;
  } finally {
    guardando = false;
  }
  const poner = <F extends { id: string }>(lista: F[], fila: F) => [...lista.filter((x) => x.id !== fila.id), fila];
  set((s) => ({
    clientes: poner(s.clientes, cliente),
    vehiculos: poner(s.vehiculos, vehiculo),
    ordenes: [...s.ordenes, orden],
    trabajos: [...s.trabajos, ...trabajos],
    eventos: [...s.eventos, evento],
    ficha: FICHA_VACIA,
    citaFicha: null,
  }));
  // Si al final se ingresó a otra persona, la cita sigue pendiente.
  if (cita && (cita.cliente_id === cliente.id || normalizar(cita.nombre) === nombre)) await actualizar("citas", cita.id, { estado: "atendida", cliente_id: cliente.id });
  // Desde aquí, las fotos que se agreguen ya son de otra orden.
  const fotos = get().fotosFicha;
  soltarFotosFicha();
  // Si ya existían, también queda escrito qué datos se actualizaron.
  if (clientePrevio) registrar(orden.id, describirCambio("clientes", clientePrevio, cliente), "clientes");
  if (vehiculoPrevio) registrar(orden.id, describirCambio("vehiculos", vehiculoPrevio, vehiculo), "vehiculos");
  let fallidas = 0;
  for (const foto of fotos) if (!(await guardarFoto(orden.id, foto.jpg))) fallidas++;
  if (fallidas) avisar(`La orden ${orden.numero} se creó, pero ${fallidas === 1 ? "no se guardó una foto" : `no se guardaron ${fallidas} fotos`}. Agrégalas de nuevo en la orden.`, { error: true });
  else avisar(`Orden ${orden.numero} creada`);
  return orden.id;
}

// --- Búsqueda ---

export function buscarOrdenes(consulta: string, s: Pick<Datos, "ordenes" | "clientes" | "vehiculos">): Orden[] {
  const limpia = normalizar(consulta).trim();
  const placa = placaLimpia(limpia);
  const recientes = [...s.ordenes].sort((a, b) => b.numero - a.numero);
  if (!limpia) return recientes;
  const clientes = new Map(s.clientes.map((c) => [c.id, c]));
  const vehiculos = new Map(s.vehiculos.map((v) => [v.id, v]));
  return recientes.filter((o) => {
    const v = vehiculos.get(o.vehiculo_id);
    const c = clientes.get(o.cliente_id);
    if (/^#?\d{1,5}$/.test(limpia) && o.numero === Number(limpia.replace("#", ""))) return true;
    if (placa.length >= 3 && v?.placa?.includes(placa)) return true;
    const texto = normalizar([c?.nombre, c?.telefono, v?.marca, v?.modelo, v?.anio, o.motivo].filter(Boolean).join(" "));
    return limpia.split(/\s+/).every((p) => texto.includes(p));
  });
}

// --- Asistente ---

/** La orden que se ve en pantalla. De un vehículo, la que está sin terminar o la última: el pago suele llegar después de terminar. */
export function ordenDePantalla(ruta: string, busqueda: string): string | null {
  const id = new URLSearchParams(busqueda).get("id");
  if (!id) return null;
  if (ruta === "/orden") return id;
  if (ruta !== "/vehiculo") return null;
  const orden = ordenActiva(id, get().ordenes) ?? ordenesDe(id, get().ordenes)[0];
  return orden && orden.estado !== "cancelado" ? orden.id : null;
}

export function contextoPara(ruta: string, ordenId: string | null): Contexto {
  const s = get();
  const vehiculos = new Map(s.vehiculos.map((v) => [v.id, v]));
  const nombre = (o: Orden) => {
    const v = vehiculos.get(o.vehiculo_id);
    return v ? `${v.marca} ${v.modelo}` : "Vehículo";
  };
  const orden = ruta === "/orden" || ruta === "/vehiculo" ? s.ordenes.find((o) => o.id === ordenId) : undefined;
  return {
    pantalla: orden ? "orden" : ruta.startsWith("/nueva") ? "ficha" : "otra",
    orden: orden
      ? {
          numero: orden.numero,
          vehiculo: nombre(orden),
          estado: orden.estado,
          motivo: orden.motivo,
          trabajos: s.trabajos.filter((t) => t.orden_id === orden.id).map(({ id, titulo, estado, piezas }) => ({ id, titulo, estado, piezas })),
        }
      : null,
    faltantes: faltantes(s.ficha),
    taller: s.ordenes
      .filter(estaActiva)
      .map((o) => ({ numero: o.numero, vehiculo: nombre(o), estado: o.estado })),
  };
}

/** Corrige datos del cliente o del vehículo de la orden, con Deshacer. Devuelve lo que se dice en voz alta. */
async function corregirDatos(ordenId: string, datos: Correccion): Promise<string> {
  const s = get();
  const orden = s.ordenes.find((o) => o.id === ordenId);
  const cliente = s.clientes.find((c) => c.id === orden?.cliente_id);
  const vehiculo = s.vehiculos.find((v) => v.id === orden?.vehiculo_id);
  if (!orden || !cliente || !vehiculo) return "No pude hacer la corrección.";
  const { nombre, telefono, placa, color, vin, km, anio } = datos;
  const delCliente: Partial<Cliente> = { ...(nombre ? { nombre } : {}), ...(telefono ? { telefono } : {}) };
  const delVehiculo: Partial<Vehiculo> = {
    ...(placa ? { placa } : {}), ...(color ? { color } : {}), ...(vin ? { vin } : {}), ...(km ? { km: Number(km) } : {}),
    // La versión del SII corresponde al año anterior.
    ...(anio ? { anio: Number(anio), version: null, codigo_sii: null } : {}),
  };
  if (placa && s.vehiculos.some((v) => v.placa === placa && v.id !== vehiculo.id)) return "Esa patente ya es de otro vehículo. No la cambié.";
  const previos = <F extends object>(fila: F, cambios: Partial<F>) => Object.fromEntries(Object.keys(cambios).map((k) => [k, fila[k as keyof F]])) as Partial<F>;
  if (Object.keys(delCliente).length && !(await actualizar("clientes", cliente.id, delCliente))) return "No pude hacer la corrección.";
  if (Object.keys(delVehiculo).length && !(await actualizar("vehiculos", vehiculo.id, delVehiculo))) return "No pude hacer toda la corrección. Revisa los datos.";
  avisar("Datos corregidos", {
    deshacer: () => {
      if (Object.keys(delCliente).length) void actualizar("clientes", cliente.id, previos(cliente, delCliente));
      if (Object.keys(delVehiculo).length) void actualizar("vehiculos", vehiculo.id, previos(vehiculo, delVehiculo));
    },
  });
  return `Listo, quedó así: ${Object.entries(datos).map(([k, v]) => (k === "km" ? `${miles(Number(v))} km` : v)).join(", ")}.`;
}

/** Ejecuta lo que entendió el asistente. Devuelve un texto si el resultado cambia la respuesta hablada. */
export async function ejecutar(acciones: Accion[], ordenId: string | null, ir: (ruta: string) => void): Promise<string | null> {
  let respuesta: string | null = null;
  for (const a of acciones) {
    switch (a.tipo) {
      case "completar_ficha": {
        const { tipo: pista, tipoDicho = false, ...campos } = a.datos;
        const modelos = await cargarMarca(a.datos.marca ?? get().ficha.marca).catch(() => []);
        const f = get().ficha;
        const nuevos = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== null)) as Partial<Ficha>;
        if (nuevos.motivo && f.motivo) nuevos.motivo = `${f.motivo}. ${nuevos.motivo}`;
        const cambiaModelo = (nuevos.marca && nuevos.marca !== f.marca) || (nuevos.modelo && nuevos.modelo !== f.modelo);
        const cambiaAnio = Boolean(nuevos.anio && nuevos.anio !== f.anio);
        // Los datos de la versión anterior ya no corresponden; lo recién dictado sí.
        const limpieza: Partial<Ficha> = cambiaModelo || cambiaAnio ? quitarVersion(f) : {};
        if (cambiaModelo) {
          if (nuevos.marca && !nuevos.modelo) nuevos.modelo = "";
        }
        const marca = nuevos.marca ?? f.marca;
        const modelo = nuevos.modelo ?? f.modelo;
        if (cambiaModelo || cambiaAnio || tipoDicho) {
          const conocida = pista ?? buscarModelo(marca, modelo)?.tipo ?? null;
          const tipo = tipoDictado(modelos, { modelo, anio: nuevos.anio ?? f.anio }, conocida, tipoDicho);
          // Al cambiar solo el año, se conserva la carrocería si sigue siendo una opción.
          nuevos.tipo = !cambiaModelo && !tipo && f.tipo ? tipoDictado(modelos, { modelo, anio: nuevos.anio ?? f.anio }, f.tipo, true) : tipo;
        }
        editarFicha({ ...limpieza, ...nuevos, trabajos: [...f.trabajos, ...a.trabajos] });
        ir("/nueva");
        break;
      }
      case "guardar_ficha": {
        const id = await guardarFicha();
        if (id) {
          respuesta = "Orden creada.";
          ir(`/orden?id=${id}`);
        } else {
          const falta = faltantes(get().ficha);
          respuesta = falta.length ? `Todavía falta: ${falta.join(", ")}.` : "No se pudo guardar. Revisa el aviso en pantalla.";
        }
        break;
      }
      case "agregar_trabajos":
        if (ordenId) await agregarTrabajos(ordenId, a.trabajos);
        break;
      case "estado_trabajos":
        await marcarPorVoz(a.ids, a.estado);
        break;
      case "cambiar_estado":
        if (ordenId) await cambiarEstado(ordenId, a.estado);
        break;
      case "cobro":
        if (!ordenId || !(await registrarCobro(ordenId, a))) respuesta = "No pude registrar el cobro.";
        break;
      case "gasto":
        if (!(await registrarGasto({ monto: a.monto, detalle: a.detalle, categoria: a.categoria, orden_id: a.orden_id, ...(a.fecha ? { creado_en: a.fecha } : {}) }))) respuesta = "No pude registrar el gasto.";
        break;
      case "valor": {
        const orden = get().ordenes.find((o) => o.id === ordenId);
        if (!orden || !(await actualizar("ordenes", orden.id, { valor: a.monto }))) respuesta = "No pude guardar el valor.";
        else avisar(`Valor acordado: ${dinero(a.monto, get().perfil)}`, { deshacer: () => void actualizar("ordenes", orden.id, { valor: orden.valor }) });
        break;
      }
      case "tiempo": {
        const orden = get().ordenes.find((o) => o.id === ordenId);
        if (!orden) break;
        if (a.iniciar) {
          respuesta = orden.estado === "recibido" ? "No hace falta: los días se cuentan solos desde que llegó el vehículo." : "Para seguir contando, primero vuelve la orden a Recibido.";
        } else if (orden.estado === "terminado") {
          respuesta = "La orden ya estaba terminada.";
        } else if (orden.estado === "cancelado") {
          respuesta = "La orden está cancelada. No cambié nada.";
        } else {
          await cambiarEstado(orden.id, "terminado");
        }
        break;
      }
      case "corregir":
        respuesta = ordenId ? await corregirDatos(ordenId, a.datos) : null;
        break;
      case "nota": {
        const id = ordenId ? await anotar(ordenId, a.texto) : null;
        if (id) avisar("Nota guardada en el historial", { deshacer: () => void borrar("eventos", id) });
        else respuesta = "No pude guardar la nota.";
        break;
      }
      case "diagnostico": {
        const orden = get().ordenes.find((o) => o.id === ordenId);
        if (!orden) break;
        const previo = orden.diagnostico;
        const nuevo = previo ? `${previo}\n${a.texto}` : a.texto;
        if (!(await actualizar("ordenes", orden.id, { diagnostico: nuevo }))) break;
        avisar("Diagnóstico guardado", {
          deshacer: () => {
            if (get().ordenes.find((o) => o.id === orden.id)?.diagnostico === nuevo) void actualizar("ordenes", orden.id, { diagnostico: previo });
            else avisar("El texto cambió después. Corrígelo a mano.", { error: true });
          },
        });
        break;
      }
      case "consulta":
        respuesta = responderConsulta(a.consulta, get(), ordenId);
        break;
      case "precio": {
        const [ultimo, ...otros] = buscarPrecios(a.consulta, referencias(get()));
        respuesta = ultimo
          ? `La última vez cobraste ${dinero(ultimo.total, get().perfil)} por ${ultimo.titulo.toLowerCase()}, en un ${ultimo.marca} ${ultimo.modelo}, el ${fechaCorta(ultimo.fecha)}.${otros.length ? " Hay más precios en pantalla." : ""}`
          : `Todavía no hay un precio guardado para ${a.consulta}.`;
        ir(`/precios?q=${encodeURIComponent(a.consulta)}`);
        break;
      }
      case "buscar": {
        // «Buscar orden 12» abre esa orden. Lo demás busca vehículos y clientes.
        const numero = /^#?\d{1,5}$/.test(a.consulta.trim()) ? Number(a.consulta.replace("#", "")) : null;
        const orden = numero === null ? undefined : get().ordenes.find((o) => o.numero === numero);
        const hallados = orden ? [] : buscar(a.consulta, get());
        if (orden) {
          respuesta = `Abriendo la orden ${orden.numero}.`;
          ir(`/orden?id=${orden.id}`);
        } else if (hallados.length === 1 && hallados[0].vehiculo) {
          const v = hallados[0].vehiculo;
          respuesta = `Este es el historial del ${v.marca} ${v.modelo} de ${hallados[0].cliente.nombre}.`;
          ir(`/vehiculo?id=${v.id}`);
        } else {
          const patente = /^(?:[A-Z]{4}\d{2}|[A-Z]{2}\d{4})$/.test(placaLimpia(a.consulta)) ? placaBonita(placaLimpia(a.consulta)) : "";
          respuesta = hallados.length ? `Encontré ${hallados.length}. Elige uno en pantalla.` : patente ? `No tengo registrada la patente ${patente}. Si llegó ese vehículo, di «nueva orden, patente ${patente}».` : `No encontré nada con ${a.consulta}.`;
          ir(`/?q=${encodeURIComponent(a.consulta)}`);
        }
        break;
      }
    }
  }
  return respuesta;
}
