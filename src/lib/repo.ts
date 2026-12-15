import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { borrarArchivo, direccionDe, guardarArchivo } from "./archivos";
import { datosDemo } from "./demo";
import { VIDEOS } from "./imagen";
import {
  PERFIL_INICIAL, TABLAS,
  type Cliente, type Datos, type Evento, type Fila, type Orden, type Perfil, type Tabla, type Trabajo, type Vehiculo,
} from "./tipos";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** null cuando la app corre en modo demo (sin Supabase configurado). */
export const supabase: SupabaseClient | null = url && llave ? createClient(url, llave) : null;

export interface Ingreso {
  cliente: Cliente;
  vehiculo: Vehiculo;
  orden: Orden;
  trabajos: Trabajo[];
  evento: Evento;
}

export interface Repo {
  cargar(): Promise<Datos>;
  guardarPerfil(perfil: Perfil): Promise<void>;
  /** Guarda todo el ingreso o nada, y devuelve el número de orden. */
  registrarIngreso(ingreso: Ingreso): Promise<number>;
  insertar<T extends Tabla>(tabla: T, filas: Fila<T>[]): Promise<void>;
  actualizar<T extends Tabla>(tabla: T, id: string, cambios: Partial<Fila<T>>): Promise<void>;
  borrar(tabla: Tabla, id: string): Promise<void>;
  /** Guarda una foto JPG o un video y devuelve su ruta. */
  subirArchivo(id: string, ordenId: string, archivo: Blob): Promise<string>;
  urlArchivo(ruta: string): Promise<string>;
  borrarArchivo(ruta: string): Promise<void>;
}

function fallar(error: { message: string; code?: string } | null): void {
  if (!error) return;
  if (error.code === "23505" && error.message.includes("placa")) throw new Error("Ya existe un vehículo con esa patente.");
  if (error.code === "23514") throw new Error("Hay un dato fuera de lo permitido. Revisa el formulario.");
  throw new Error(/fetch|network/i.test(error.message) ? "No hay conexión. El cambio no se guardó." : error.message);
}

function repoNube(db: SupabaseClient, userId: string): Repo {
  const TAMANO = 1000; // Supabase entrega como máximo 1000 filas por consulta.
  async function todas<T extends Tabla>(tabla: T): Promise<Fila<T>[]> {
    const filas: Fila<T>[] = [];
    for (let desde = 0; ; desde += TAMANO) {
      const { data, error } = await db.from(tabla).select("*").order("creado_en").order("id").range(desde, desde + TAMANO - 1);
      fallar(error);
      filas.push(...((data ?? []) as Fila<T>[]));
      if (!data || data.length < TAMANO) return filas;
    }
  }

  return {
    async cargar() {
      const [perfil, ...listas] = await Promise.all([
        db.from("perfiles").select("nombre_taller, telefono, direccion, moneda, decimales, prefijo_pais").maybeSingle(),
        ...TABLAS.map((t) => todas(t)),
      ]);
      fallar(perfil.error);
      const tablas = Object.fromEntries(TABLAS.map((t, i) => [t, listas[i]]));
      return { perfil: enPesos(perfil.data as Perfil | null), ...tablas } as Datos;
    },
    async guardarPerfil(perfil) {
      fallar((await db.from("perfiles").upsert({ user_id: userId, ...perfil })).error);
    },
    async registrarIngreso({ cliente, vehiculo, orden, trabajos, evento }) {
      const { data, error } = await db.rpc("registrar_ingreso", {
        p_cliente: cliente, p_vehiculo: vehiculo, p_orden: orden, p_trabajos: trabajos, p_evento: evento,
      });
      fallar(error);
      return data as number;
    },
    async insertar(tabla, filas) {
      fallar((await db.from(tabla).insert(filas as never)).error);
    },
    async actualizar(tabla, id, cambios) {
      fallar((await db.from(tabla).update(cambios as never).eq("id", id)).error);
    },
    async borrar(tabla, id) {
      fallar((await db.from(tabla).delete().eq("id", id)).error);
    },
    async subirArchivo(id, ordenId, archivo) {
      const ruta = `${userId}/${ordenId}/${id}.${archivo.type === "application/pdf" ? "pdf" : (VIDEOS[archivo.type] ?? "jpg")}`;
      fallar((await db.storage.from("fotos").upload(ruta, archivo, { contentType: archivo.type })).error);
      return ruta;
    },
    async urlArchivo(ruta) {
      const { data, error } = await db.storage.from("fotos").createSignedUrl(ruta, 3600);
      fallar(error);
      return data!.signedUrl;
    },
    async borrarArchivo(ruta) {
      fallar((await db.storage.from("fotos").remove([ruta])).error);
    },
  };
}

/** Modo demo: todo queda en el navegador, con datos de ejemplo. */
function repoDemo(): Repo {
  const CLAVE = "repar-mecanic-demo-v1";
  const leer = (): Datos => {
    try {
      const guardado = localStorage.getItem(CLAVE);
      if (guardado) return completarDatos(JSON.parse(guardado) as Datos);
    } catch {
      // Sin almacenamiento o dañado: se empieza con los ejemplos.
    }
    return datosDemo();
  };
  let datos: Datos | null = null;
  const actual = () => (datos ??= leer());
  const cambiar = (nuevo: Datos) => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(nuevo));
    } catch {
      throw new Error("El modo demo se quedó sin espacio en este navegador.");
    }
    datos = nuevo;
  };
  const reemplazar = <F extends { id: string }>(lista: F[], fila: F) => [...lista.filter((x) => x.id !== fila.id), fila];

  return {
    cargar: async () => structuredClone(actual()),
    guardarPerfil: async (perfil) => cambiar({ ...actual(), perfil }),
    async registrarIngreso({ cliente, vehiculo, orden, trabajos, evento }) {
      const d = actual();
      if (vehiculo.placa && d.vehiculos.some((v) => v.placa === vehiculo.placa && v.id !== vehiculo.id)) {
        throw new Error("Ya existe un vehículo con esa patente.");
      }
      const numero = d.ordenes.reduce((max, o) => Math.max(max, o.numero), 0) + 1;
      cambiar({
        ...d,
        clientes: reemplazar(d.clientes, cliente),
        vehiculos: reemplazar(d.vehiculos, vehiculo),
        ordenes: [...d.ordenes, { ...orden, numero }],
        trabajos: [...d.trabajos, ...trabajos],
        eventos: [...d.eventos, evento],
      });
      return numero;
    },
    async insertar(tabla, filas) {
      const d = actual();
      cambiar({ ...d, [tabla]: [...d[tabla], ...filas] });
    },
    async actualizar(tabla, id, cambios) {
      const d = actual();
      const placa = (cambios as Partial<Vehiculo>).placa;
      if (tabla === "vehiculos" && placa && d.vehiculos.some((v) => v.placa === placa && v.id !== id)) {
        throw new Error("Ya existe un vehículo con esa patente.");
      }
      cambiar({ ...d, [tabla]: d[tabla].map((x) => (x.id === id ? { ...x, ...cambios } : x)) });
    },
    async borrar(tabla, id) {
      const d = actual();
      cambiar(quitarEnCascada(d, tabla, id));
    },
    subirArchivo: (id, _orden, archivo) => guardarArchivo(id, archivo),
    urlArchivo: direccionDe,
    borrarArchivo,
  };
}

const ETAPAS_ANTERIORES = ["diagnostico", "aprobacion", "repuestos", "reparacion", "listo", "entregado"];
/** Solo las que dicen algo que no queda en otra parte. */
const ETAPA_PARA_ANOTAR: Record<string, string> = { diagnostico: "En diagnóstico", aprobacion: "Por aprobar", repuestos: "Esperando repuestos" };

/** Pasa las etapas anteriores a Recibido o Terminado. Conserva las fechas y anota la etapa que tenía. */
function simplificarEtapa(o: Orden): Orden {
  const etapa = o.estado as string;
  if (!ETAPAS_ANTERIORES.includes(etapa)) return o.estado === "recibido" && o.terminado_en ? { ...o, estado: "terminado" } : o;
  const anotar = ETAPA_PARA_ANOTAR[etapa];
  return {
    ...o,
    // Si el trabajo ya se había terminado, la orden también.
    estado: etapa === "listo" || etapa === "entregado" || o.terminado_en ? "terminado" : "recibido",
    notas: anotar ? [o.notas, `Etapa anterior: ${anotar}.`].filter(Boolean).join("\n") : o.notas,
  };
}

/** Los montos siempre se muestran en pesos chilenos, sin decimales. */
const enPesos = (p: Partial<Perfil> | null | undefined): Perfil => ({ ...PERFIL_INICIAL, ...p, moneda: PERFIL_INICIAL.moneda, decimales: PERFIL_INICIAL.decimales });

/** Agrega lo que no existía cuando se guardaron los datos y simplifica las etapas, sin tocar lo demás. */
export function completarDatos(d: Datos): Datos {
  const con = <F extends object>(filas: F[] | undefined, inicial: Partial<F>): F[] => (filas ?? []).map((f) => ({ ...inicial, ...f }));
  const { perfil, vehiculos, clientes, ordenes, trabajos, eventos, fotos, pagos, gastos, citas, guias, escaneos } = d;
  return {
    perfil: enPesos(perfil),
    clientes: con(clientes, { tipo: null, calificacion: null }),
    vehiculos: con(vehiculos, { resumen: null, resumen_clave: null, resumen_en: null }),
    ordenes: con(ordenes, { valor: null, iniciado_en: null, terminado_en: null }).map(simplificarEtapa),
    trabajos: con(trabajos, { iniciado_en: null, hecho_en: null }),
    // Antes no se guardaba el tipo. Los registros automáticos de trabajos se reconocen por cómo empiezan.
    eventos: (eventos ?? []).map((e) => ({ ...e, tipo: e.tipo ?? (/^Trabajos? (?:«|agregad|eliminad)/.test(e.texto) ? "trabajo" : "cambio") })),
    fotos: fotos ?? [],
    pagos: pagos ?? [],
    gastos: gastos ?? [],
    citas: con(citas, { recordados: [], respuesta: null, respondida_en: null }),
    guias: con(guias, { archivos: [], zona: null }),
    escaneos: escaneos ?? [],
  };
}

/** Replica en memoria los borrados en cascada de la base de datos. */
export function quitarEnCascada(d: Datos, tabla: Tabla, id: string): Datos {
  const nuevo: Datos = { ...d, [tabla]: d[tabla].filter((x) => x.id !== id) };
  if (tabla === "clientes") nuevo.vehiculos = nuevo.vehiculos.filter((v) => v.cliente_id !== id);
  const vehiculos = new Set(nuevo.vehiculos.map((v) => v.id));
  nuevo.ordenes = nuevo.ordenes.filter((o) => vehiculos.has(o.vehiculo_id));
  const ordenes = new Set(nuevo.ordenes.map((o) => o.id));
  nuevo.trabajos = nuevo.trabajos.filter((t) => ordenes.has(t.orden_id));
  nuevo.eventos = nuevo.eventos.filter((e) => ordenes.has(e.orden_id));
  // Lo que se contó y las fotos se conservan en Historial aunque se borre el trabajo.
  const trabajos = new Set(nuevo.trabajos.map((t) => t.id));
  nuevo.eventos = nuevo.eventos.map((e) => (e.trabajo_id && !trabajos.has(e.trabajo_id) ? { ...e, trabajo_id: null } : e));
  // Una nota se borra con sus comentarios, y todos con sus fotos y videos.
  const principales = new Set(nuevo.eventos.map((e) => e.id));
  nuevo.eventos = nuevo.eventos.filter((e) => !e.padre_id || principales.has(e.padre_id));
  const eventos = new Set(nuevo.eventos.map((e) => e.id));
  nuevo.fotos = nuevo.fotos.filter((f) => ordenes.has(f.orden_id) && (!f.evento_id || eventos.has(f.evento_id)));
  nuevo.pagos = nuevo.pagos.filter((p) => ordenes.has(p.orden_id));
  // Ese dinero ya se gastó: el gasto se conserva, sin la visita.
  nuevo.gastos = nuevo.gastos.map((g) => (g.orden_id && !ordenes.has(g.orden_id) ? { ...g, orden_id: null } : g));
  // Una cita tiene datos del cliente: se borra con él. Si solo se borra el vehículo, se conserva.
  if (tabla === "clientes") nuevo.citas = nuevo.citas.filter((c) => c.cliente_id !== id);
  nuevo.citas = nuevo.citas.map((c) => (c.vehiculo_id && !vehiculos.has(c.vehiculo_id) ? { ...c, vehiculo_id: null } : c));
  // Un escaneo se conserva aunque se borre el vehículo o la visita: tiene su marca, modelo y año.
  // Los datos guardados antes del escáner no traen la lista.
  if (nuevo.escaneos) nuevo.escaneos = nuevo.escaneos.map((e) => ({
    ...e,
    vehiculo_id: e.vehiculo_id && vehiculos.has(e.vehiculo_id) ? e.vehiculo_id : null,
    orden_id: e.orden_id && ordenes.has(e.orden_id) ? e.orden_id : null,
  }));
  return nuevo;
}

export function crearRepo(userId: string | null): Repo {
  return supabase && userId ? repoNube(supabase, userId) : repoDemo();
}
