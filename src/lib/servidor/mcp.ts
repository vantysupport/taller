import { baseDe } from "../baseCodigo";
import { explicarCodigo } from "../codigos";
import { codigoBase, compararParametros, leerAnalisis, REFERENCIAS_GENERALES, sinCifrasInventadas, type AnalisisEscaner, type ParametroLeido } from "../escaner";
import { guiasDelEscaneo, ubicacionesPara } from "../guias";
import type { Guia } from "../tipos";
import { infoDeVpic, type InfoVin } from "../vin";
import { ESQUEMA_ANALISIS, INSTRUCCIONES_ANALISIS } from "./groq";

/*
 * Servidor MCP para conectar ChatGPT (u otro asistente) con el taller.
 * Entrega solo datos técnicos: vehículos, trabajos, notas del mecánico y escaneos.
 * Nunca nombres ni teléfonos de clientes, VIN, cobros ni gastos. Lo único que puede escribir es
 * el análisis de un escaneo (guardar_analisis), para que la respuesta de ChatGPT aparezca en la app.
 * Cada consulta va con la sesión del usuario, así que la base solo devuelve lo de su taller (RLS).
 */

/** Versiones del protocolo que se aceptan (la primera es la preferida). */
export const VERSIONES_MCP = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;

/** Lee una tabla con la sesión del usuario (PostgREST). `consulta` es la parte después de «?». */
export type LeerTabla = (tabla: string, consulta: string) => Promise<unknown[]>;
/** Guarda el análisis de un escaneo. false si no existe o no es del usuario. */
export type GuardarAnalisis = (id: string, analisis: AnalisisEscaner) => Promise<boolean>;

interface Herramienta {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Por omisión, solo lee. */
  escribe?: boolean;
  correr: (args: Record<string, unknown>, leer: LeerTabla, guardar?: GuardarAnalisis) => Promise<unknown>;
}

const MAX_TEXTO = 120_000;
const VEHICULO = "id,placa,tipo,marca,modelo,version,anio,motor,cilindros,potencia,combustible,transmision,traccion,km,aceite,refrigerante,neumaticos,bateria,notas";
const ORDEN = "id,numero,vehiculo_id,estado,motivo,diagnostico,notas,km_ingreso,fecha_prometida,creado_en,terminado_en,entregado_en";
const TRABAJO = "orden_id,titulo,detalle,piezas,estado,urgente,hecho_en,creado_en";
const EVENTO = "orden_id,tipo,texto,creado_en";
/** Guías y ubicaciones de piezas del taller (sin fotos ni archivos). */
const GUIA = "id,titulo,categoria,marca,modelo,anio_desde,anio_hasta,tipo,motor,pasos,datos,repuestos,herramientas,tiempo_min,zona,fijada";

const uuid = (x: unknown) => (typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x) ? x : null);
const entero = (x: unknown, def: number, max: number) => (typeof x === "number" && Number.isInteger(x) && x > 0 ? Math.min(x, max) : def);
const textoArg = (x: unknown, max = 80) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const lista = (ids: string[]) => `(${ids.join(",")})`;
const patenteLimpia = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");

type Fila = Record<string, unknown>;

async function vehiculoPorIdOPatente(args: Record<string, unknown>, leer: LeerTabla): Promise<Fila | null> {
  const id = uuid(args.id);
  if (id) return ((await leer("vehiculos", `select=${VEHICULO}&id=eq.${id}`)) as Fila[])[0] ?? null;
  const patente = patenteLimpia(textoArg(args.patente, 12));
  if (!patente) return null;
  const todos = (await leer("vehiculos", `select=${VEHICULO}&order=creado_en.desc&limit=2000`)) as Fila[];
  return todos.find((v) => patenteLimpia(String(v.placa ?? "")) === patente) ?? null;
}

/** De un escaneo guardado, lo que sirve para diagnosticar (sin el VIN ni datos del cliente). */
function escaneoParaIA(e: Fila): Fila {
  const red = (e.red ?? null) as Fila | null;
  const modulos = (Array.isArray(red?.modulos) ? red.modulos : []) as Fila[];
  const ident = (red?.identificacion ?? null) as Fila | null;
  const analisis = (e.analisis ?? null) as Fila | null;
  return {
    id: e.id, fecha: e.creado_en, vehiculo_id: e.vehiculo_id, marca: e.marca, modelo: e.modelo, anio: e.anio, km: e.km,
    codigos: e.codigos, parametros: e.parametros,
    red: red
      ? {
          protocolo: red.nombreRed, bateria: red.bateria, busco_modulos: red.buscoModulos, corte: red.corte || undefined,
          modulos: modulos.map((m) => ({ direccion: m.direccion, nombre: m.nombre, nombre_probable: m.probable, pieza: m.pieza || undefined, software: m.software, fallas: m.fallas, sin_lectura: m.sinLectura, cuadro_congelado: m.fotos })),
          monitores: red.monitores, pruebas_modo06: red.pruebas, rendimiento: red.rendimiento, borrado_de_codigos: red.borrado,
          calibracion: ident ? { computador: ident.computador, calibracion: ident.calibracion } : undefined,
        }
      : null,
    analisis_previo: analisis
      ? { resumen: analisis.resumen, empezar: analisis.empezar, sistema: analisis.sistema, datos_clave: analisis.datos_clave, causas: analisis.causas, pasos: analisis.pasos, ojo: analisis.ojo }
      : null,
  };
}

const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;

/**
 * Marca, modelo, año, motor y combustible por el VIN, en la base gratuita NHTSA vPIC (igual que /api/vin).
 * Solo se envía el VIN a NHTSA; a ChatGPT le llega lo que se sacó, nunca el VIN.
 */
async function modeloPorVin(vin: string): Promise<InfoVin | null> {
  try {
    const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000), headers: { Accept: "application/json" },
    });
    if (!r.ok) return null;
    const datos = (await r.json().catch(() => null)) as { Results?: unknown[] } | null;
    const info = infoDeVpic(datos?.Results?.[0]);
    return info.modelo || info.motor || info.combustible ? info : null;
  } catch {
    return null;
  }
}

/** Todo lo que necesita la IA para analizar un escaneo, armado igual que en la app. */
async function casoDeEscaneo(id: string, leer: LeerTabla): Promise<{ escaneo: Fila; datos: Fila; ubicaciones: Guia[] } | null> {
  const e = ((await leer("escaneos", `select=id,creado_en,vehiculo_id,marca,modelo,anio,km,motor,combustible,codigos,parametros,red,analisis&id=eq.${id}`)) as Fila[])[0];
  if (!e) return null;
  const vid = uuid(e.vehiculo_id);
  const guiasTaller = leer("guias", `select=${GUIA}&order=creado_en.desc&limit=500`)
    .then((f) => (f as Fila[]).map((g) => ({ ...g, datos: Array.isArray(g.datos) ? g.datos : [], pasos: String(g.pasos ?? ""), fotos: [], archivos: [] }) as unknown as Guia))
    .catch(() => [] as Guia[]);
  const [v, anteriores, ordenes] = vid
    ? await Promise.all([
        leer("vehiculos", `select=${VEHICULO}&id=eq.${vid}`).then((f) => (f as Fila[])[0] ?? null),
        leer("escaneos", `select=creado_en,km,codigos,analisis&vehiculo_id=eq.${vid}&id=neq.${id}&order=creado_en.desc&limit=5`) as Promise<Fila[]>,
        leer("ordenes", `select=id&vehiculo_id=eq.${vid}&order=creado_en.desc&limit=10`) as Promise<Fila[]>,
      ])
    : [null, [] as Fila[], [] as Fila[]];
  const trabajos = ordenes.length
    ? ((await leer("trabajos", `select=titulo,estado,hecho_en,creado_en&orden_id=in.${lista(ordenes.map((o) => String(o.id)))}&order=creado_en.desc&limit=12`)) as Fila[])
    : [];
  // Lo que se sabe del vehículo: la ficha y, si no, lo que se guardó con el escaneo.
  const vehiculo = {
    marca: String(v?.marca ?? e.marca ?? ""), modelo: String(v?.modelo ?? e.modelo ?? ""), anio: String(v?.anio ?? e.anio ?? ""),
    motor: [v?.motor, v?.cilindros ? `${v.cilindros} cilindros` : "", v?.potencia].filter(Boolean).join(" · ") || String(e.motor ?? ""),
    combustible: String(v?.combustible || e.combustible || ""), transmision: String(v?.transmision ?? ""), km: String(e.km ?? v?.km ?? ""),
  };
  let tipo = String(v?.tipo ?? "");
  // El VIN está en la ficha del vehículo: se usa solo para consultar NHTSA y nunca se entrega.
  const falta = !vehiculo.modelo || !vehiculo.motor || !vehiculo.combustible;
  const vin = falta && vid ? String(((await leer("vehiculos", `select=vin&id=eq.${vid}`).catch(() => [])) as Fila[])[0]?.vin ?? "").toUpperCase().replace(/\s+/g, "") : "";
  const delVin = VIN.test(vin) ? await modeloPorVin(vin) : null;
  // Si el VIN es de otra marca, no se usa.
  if (delVin && (!vehiculo.marca || !delVin.marca || sinTildes(delVin.marca) === sinTildes(vehiculo.marca))) {
    vehiculo.marca ||= delVin.marca;
    vehiculo.modelo ||= delVin.modelo;
    vehiculo.anio ||= delVin.anio;
    vehiculo.motor ||= delVin.motor;
    vehiculo.combustible ||= delVin.combustible;
    tipo ||= delVin.tipo;
  }
  const combustible = vehiculo.combustible;
  const parametros = (Array.isArray(e.parametros) ? e.parametros : []) as ParametroLeido[];
  const codigos = (Array.isArray(e.codigos) ? e.codigos : []) as Fila[];
  const fecha = (x: unknown) => String(x ?? "").slice(0, 10);
  // Las mismas guías y ubicaciones confirmadas que usa el análisis de la app.
  const todas = await guiasTaller;
  const paraGuias = { marca: vehiculo.marca, modelo: vehiculo.modelo, anio: Number(vehiculo.anio) || null, tipo: (tipo || null) as never };
  const conVehiculo = paraGuias.marca ? paraGuias : null;
  const delInforme = { marca: paraGuias.marca, modelo: paraGuias.modelo, anio: String(paraGuias.anio ?? "") };
  const ubicaciones = ubicacionesPara(conVehiculo, delInforme, todas);
  const guias = guiasDelEscaneo(conVehiculo, delInforme, [...new Set(codigos.map((c) => codigoBase(String(c.codigo ?? ""))).filter(Boolean))], todas);
  const datos = {
    vehiculo,
    ...(delVin && { vehiculo_segun_vin: "El modelo, el motor o el combustible que faltaban se completaron con el VIN de la ficha (base NHTSA)." }),
    faltan: (["marca", "modelo", "anio", "motor", "combustible"] as const).filter((k) => !vehiculo[k]),
    codigos: codigos.map((c) => ({ ...c, base: baseDe(String(c.codigo ?? "")) })),
    parametros,
    comparacion: compararParametros(parametros, combustible),
    referencias: REFERENCIAS_GENERALES,
    historial: anteriores.map((a) => {
      const cods = Array.isArray(a.codigos) && a.codigos.length ? (a.codigos as Fila[]).map((c) => c.codigo).join(", ") : "sin códigos de falla";
      const resumen = String((a.analisis as Fila | null)?.resumen ?? "").split(/(?<=[.!?])\s/)[0];
      return `${fecha(a.creado_en)}${a.km ? ` (${a.km} km)` : ""}: ${cods}${resumen ? `. ${resumen}` : ""}`.slice(0, 400);
    }),
    trabajos: trabajos.map((t) => `${fecha(t.hecho_en ?? t.creado_en)}: ${t.titulo}${t.estado === "hecho" ? " (hecho)" : " (pendiente)"}`.slice(0, 200)),
    ubicaciones: ubicaciones.map((g) => ({ pieza: g.titulo.replace(/^ubicaci[oó]n:\s*/i, ""), zona: g.zona ?? "", detalle: g.pasos.slice(0, 400) })),
    guias: guias.map((g) => g.titulo),
    internet: "",
  };
  return { escaneo: e, datos, ubicaciones };
}

/** Lo que se agrega a las reglas cuando analiza ChatGPT, que puede buscar en internet por su cuenta. */
export const PARA_CHATGPT = `Además, como tú puedes buscar en internet: antes de escribir, busca para esta misma marca, modelo, año y motor dónde está cada pieza que vas a nombrar (y cómo se llega a ella), el conector con sus pines y colores de cables, los valores del fabricante que necesites y los boletines técnicos (TSB) o fallas conocidas con estos códigos. Usa solo lo que encuentres en una fuente para este modelo; si no lo encuentras, sigue las reglas de arriba (ubicación habitual o «No estoy seguro…», pin y color vacíos, comparar con el manual).
Lo que confirmes en una fuente para este modelo: certeza «Confirmada…», origen "internet" y, en los cables, seguro true. Pon esas páginas en «fuentes» (hasta 3, con título y dirección) y en «internet» copia los datos que sacaste de ellas, con sus cifras (presiones, voltajes, resistencias, torques, pines, colores). Las cifras que no estén en los datos del escaneo ni en «internet» se borran al guardar.
Si en «faltan» viene el modelo o el motor, antes de analizar pregúntale al mecánico en el chat el modelo y el motor (cilindrada y si es bencina o diésel) y espera su respuesta; con eso busca en internet. No le pidas el VIN, la patente ni datos del cliente. Si no lo sabe, analiza con lo que hay y dilo en el resumen.
Llena siempre pieza, componente, zona, certeza y ubicacion en cada causa y en cada paso que se haga en una pieza: con eso la app dibuja dónde está la pieza en el vehículo. Si la pieza es una de las «ubicaciones» del taller, usa su número en «taller».`;

export const HERRAMIENTAS: Herramienta[] = [
  {
    name: "vehiculos_en_taller",
    title: "Vehículos en el taller",
    description: "Lista los vehículos que están ahora en el taller (órdenes sin terminar), con su motivo de ingreso, diagnóstico y los trabajos y su estado.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async correr(_a, leer) {
      const ordenes = (await leer("ordenes", `select=${ORDEN}&estado=eq.recibido&order=creado_en.asc&limit=100`)) as Fila[];
      if (!ordenes.length) return { vehiculos: [] };
      const ids = ordenes.map((o) => String(o.id));
      const vids = [...new Set(ordenes.map((o) => String(o.vehiculo_id)))];
      const [vehiculos, trabajos] = await Promise.all([
        leer("vehiculos", `select=${VEHICULO}&id=in.${lista(vids)}`) as Promise<Fila[]>,
        leer("trabajos", `select=${TRABAJO}&orden_id=in.${lista(ids)}&order=creado_en.asc`) as Promise<Fila[]>,
      ]);
      return {
        vehiculos: ordenes.map((o) => ({
          orden: o, vehiculo: vehiculos.find((v) => v.id === o.vehiculo_id) ?? null,
          trabajos: trabajos.filter((t) => t.orden_id === o.id).map(({ orden_id: _o, ...t }) => t),
        })),
      };
    },
  },
  {
    name: "buscar_vehiculos",
    title: "Buscar vehículos",
    description: "Busca vehículos del taller por patente, marca o modelo (o lista los últimos si no se indica texto). Devuelve sus datos técnicos y el id para consultarlos.",
    inputSchema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Patente, marca o modelo. Ej.: «Porter», «KXRT21»." },
        limite: { type: "integer", minimum: 1, maximum: 50, description: "Cuántos devolver (por omisión 20)." },
      },
      additionalProperties: false,
    },
    async correr(args, leer) {
      const texto = sinTildes(textoArg(args.texto));
      const limite = entero(args.limite, 20, 50);
      const todos = (await leer("vehiculos", `select=${VEHICULO}&order=creado_en.desc&limit=2000`)) as Fila[];
      const hallados = texto
        ? todos.filter((v) => {
            const en = sinTildes(`${v.placa ?? ""} ${patenteLimpia(String(v.placa ?? ""))} ${v.marca ?? ""} ${v.modelo ?? ""} ${v.version ?? ""} ${v.anio ?? ""}`);
            return texto.split(/\s+/).every((p) => en.includes(p) || en.includes(patenteLimpia(p).toLowerCase()));
          })
        : todos;
      return { total: hallados.length, vehiculos: hallados.slice(0, limite) };
    },
  },
  {
    name: "ver_vehiculo",
    title: "Ficha de un vehículo",
    description: "Ficha técnica de un vehículo y su historial en el taller: cada visita con su motivo, diagnóstico, trabajos y notas del mecánico, y la lista de sus escaneos. Indica id o patente.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Id del vehículo." }, patente: { type: "string", description: "Patente, si no se sabe el id." } },
      additionalProperties: false,
    },
    async correr(args, leer) {
      const v = await vehiculoPorIdOPatente(args, leer);
      if (!v) return { error: "No encontré ese vehículo. Usa buscar_vehiculos." };
      const ordenes = (await leer("ordenes", `select=${ORDEN}&vehiculo_id=eq.${v.id}&order=creado_en.desc&limit=30`)) as Fila[];
      const ids = ordenes.map((o) => String(o.id));
      const [trabajos, eventos, escaneos] = await Promise.all([
        ids.length ? (leer("trabajos", `select=${TRABAJO}&orden_id=in.${lista(ids)}&order=creado_en.asc`) as Promise<Fila[]>) : Promise.resolve([] as Fila[]),
        ids.length ? (leer("eventos", `select=${EVENTO}&orden_id=in.${lista(ids)}&tipo=in.(nota,trabajo,voz)&order=creado_en.asc&limit=300`) as Promise<Fila[]>) : Promise.resolve([] as Fila[]),
        leer("escaneos", `select=id,creado_en,km,codigos&vehiculo_id=eq.${v.id}&order=creado_en.desc&limit=30`) as Promise<Fila[]>,
      ]);
      return {
        vehiculo: v,
        visitas: ordenes.map((o) => ({
          ...o,
          trabajos: trabajos.filter((t) => t.orden_id === o.id).map(({ orden_id: _o, ...t }) => t),
          notas_del_mecanico: eventos.filter((e) => e.orden_id === o.id).map(({ orden_id: _o, ...e }) => e),
        })),
        escaneos: escaneos.map((e) => ({ id: e.id, fecha: e.creado_en, km: e.km, codigos: Array.isArray(e.codigos) ? (e.codigos as Fila[]).map((c) => c.codigo) : [] })),
      };
    },
  },
  {
    name: "listar_escaneos",
    title: "Escaneos guardados",
    description: "Lista los escaneos guardados (los más recientes primero), de todo el taller o de un vehículo, con sus códigos de falla. Usa ver_escaneo para el detalle.",
    inputSchema: {
      type: "object",
      properties: {
        vehiculo_id: { type: "string", description: "Solo los de este vehículo." },
        limite: { type: "integer", minimum: 1, maximum: 50, description: "Cuántos devolver (por omisión 15)." },
      },
      additionalProperties: false,
    },
    async correr(args, leer) {
      const vid = uuid(args.vehiculo_id);
      const limite = entero(args.limite, 15, 50);
      const filas = (await leer("escaneos", `select=id,creado_en,vehiculo_id,marca,modelo,anio,km,codigos${vid ? `&vehiculo_id=eq.${vid}` : ""}&order=creado_en.desc&limit=${limite}`)) as Fila[];
      return {
        escaneos: filas.map((e) => ({
          id: e.id, fecha: e.creado_en, vehiculo_id: e.vehiculo_id, marca: e.marca, modelo: e.modelo, anio: e.anio, km: e.km,
          codigos: Array.isArray(e.codigos) ? (e.codigos as Fila[]).map((c) => `${c.codigo}${c.descripcion ? ` ${c.descripcion}` : ""}`) : [],
        })),
      };
    },
  },
  {
    name: "ver_escaneo",
    title: "Detalle de un escaneo",
    description: "Detalle de un escaneo para diagnosticarlo: el vehículo, los códigos de falla con lo que dice la base de la app, todos los datos leídos comparados con lo normal, la red de módulos, monitores y pruebas, escaneos y trabajos anteriores del vehículo, y las reglas para analizarlo. Después de analizar, guarda el resultado con guardar_analisis.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Id del escaneo." } }, required: ["id"], additionalProperties: false },
    async correr(args, leer) {
      const id = uuid(args.id);
      if (!id) return { error: "Falta el id del escaneo. Usa listar_escaneos." };
      const caso = await casoDeEscaneo(id, leer);
      if (!caso) return { error: "No encontré ese escaneo." };
      return {
        ...escaneoParaIA(caso.escaneo),
        para_analizar: caso.datos,
        como_analizar: `Analiza este escaneo con estas reglas. Los datos de entrada están en «para_analizar». Entrega el resultado llamando a guardar_analisis con id "${id}" y el JSON en «analisis»; así aparece en la app del taller. Después, resume al mecánico lo principal en el chat.\n\n${INSTRUCCIONES_ANALISIS}\n\n${PARA_CHATGPT}`,
      };
    },
  },
  {
    name: "guardar_analisis",
    title: "Guardar el análisis en la app",
    description: "Guarda en la app del taller el análisis que hiciste de un escaneo (sigue las reglas de «como_analizar» de ver_escaneo), con las páginas de internet que usaste. Con la ubicación de cada pieza, la app dibuja dónde está. Reemplaza el análisis anterior de ese escaneo. Es lo único que este conector puede escribir.",
    escribe: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id del escaneo analizado." },
        analisis: ESQUEMA_ANALISIS,
        fuentes: {
          type: "array", maxItems: 3, description: "Las páginas de internet de donde sacaste datos para este modelo.",
          items: { type: "object", properties: { titulo: { type: "string" }, url: { type: "string" } }, required: ["titulo", "url"], additionalProperties: false },
        },
        internet: { type: "string", description: "Los datos que sacaste de esas páginas, con sus cifras, pines y colores." },
      },
      required: ["id", "analisis"],
      additionalProperties: false,
    },
    async correr(args, leer, guardar) {
      const id = uuid(args.id);
      if (!id) return { error: "Falta el id del escaneo." };
      if (!guardar) return { error: "Este conector no puede guardar." };
      const caso = await casoDeEscaneo(id, leer);
      if (!caso) return { error: "No encontré ese escaneo." };
      const leido = leerAnalisis({ ...(typeof args.analisis === "object" && args.analisis !== null ? args.analisis : {}), fuentes: Array.isArray(args.fuentes) ? args.fuentes : [] });
      if (!leido) return { error: "El análisis viene vacío: falta al menos el resumen o una causa." };
      // Las cifras que no vienen en los datos del escaneo ni en lo encontrado en internet (con sus páginas) se quitan.
      const internet = leido.fuentes.length ? textoArg(args.internet, 6000) : "";
      const limpio = sinCifrasInventadas(leido, JSON.stringify(caso.datos) + internet);
      // El número de la ubicación del taller pasa a ser la guía, igual que en la app.
      const conGuia = <T extends { taller?: number; ubicacion_guia?: string }>({ taller, ...c }: T): T =>
        (taller !== undefined && caso.ubicaciones[taller] ? { ...c, ubicacion_guia: caso.ubicaciones[taller].id } : c) as T;
      const analisis: AnalisisEscaner = {
        ...limpio,
        causas: limpio.causas.map(conGuia),
        ...(limpio.detalle && { detalle: limpio.detalle.map(conGuia) }),
        motor: "chatgpt",
      };
      if (!(await guardar(id, analisis))) return { error: "No se pudo guardar. Revisa que el escaneo sea de tu taller." };
      return { guardado: true, mensaje: "Listo: el análisis ya está en la app, en la pestaña Análisis del escaneo." };
    },
  },
  {
    name: "explicar_codigo",
    title: "Explicar un código de falla",
    description: "Qué significa un código OBD2 (P, B, C o U) según la base de la app: título, sistema y si es genérico o propio de la marca.",
    inputSchema: { type: "object", properties: { codigo: { type: "string", description: "Ej.: P0087" } }, required: ["codigo"], additionalProperties: false },
    async correr(args) {
      const codigo = textoArg(args.codigo, 12).toUpperCase().replace(/[^A-Z0-9-]/g, "");
      if (!/^[PBCU][0-9A-F]{4}/.test(codigo)) return { error: "Código no válido. Ej.: P0087." };
      return explicarCodigo(codigo.slice(0, 5));
    },
  },
];

export interface MensajeMcp { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown }

const error = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const resultado = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });

const INSTRUCCIONES = "Datos del taller mecánico repar.mecanic (Chile): vehículos, visitas, trabajos, notas del mecánico y escaneos OBD2 con códigos y datos en vivo. No incluye datos personales de clientes ni dinero. Para analizar un escaneo: ver_escaneo (trae los datos y las reglas) → analizar → guardar_analisis, para que el análisis aparezca en la app. Para buscar un vehículo: buscar_vehiculos → ver_vehiculo.";

/** Responde un mensaje JSON-RPC. null si era una notificación (no lleva respuesta). */
export async function responderMcp(m: MensajeMcp, leer: LeerTabla, guardar?: GuardarAnalisis): Promise<object | null> {
  if (typeof m !== "object" || m === null || m.jsonrpc !== "2.0" || typeof m.method !== "string") return error(m?.id, -32600, "Solicitud no válida");
  const esNotificacion = m.id === undefined;
  if (esNotificacion) return null;
  const params = (typeof m.params === "object" && m.params !== null ? m.params : {}) as Record<string, unknown>;
  switch (m.method) {
    case "initialize": {
      const pedida = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const version = (VERSIONES_MCP as readonly string[]).includes(pedida) ? pedida : VERSIONES_MCP[0];
      return resultado(m.id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "repar-mecanic", title: "repar.mecanic", version: "1.0.0" },
        instructions: INSTRUCCIONES,
      });
    }
    case "ping":
      return resultado(m.id, {});
    case "tools/list":
      return resultado(m.id, {
        tools: HERRAMIENTAS.map(({ name, title, description, inputSchema, escribe }) => ({
          name, title, description, inputSchema, annotations: { title, readOnlyHint: !escribe, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const h = HERRAMIENTAS.find((x) => x.name === params.name);
      if (!h) return error(m.id, -32602, `Herramienta desconocida: ${String(params.name).slice(0, 60)}`);
      const args = (typeof params.arguments === "object" && params.arguments !== null ? params.arguments : {}) as Record<string, unknown>;
      try {
        const datos = await h.correr(args, leer, guardar);
        let texto = JSON.stringify(datos);
        if (texto.length > MAX_TEXTO) texto = `${texto.slice(0, MAX_TEXTO)}… (recortado: pide menos resultados)`;
        const fallo = typeof datos === "object" && datos !== null && "error" in datos;
        return resultado(m.id, { content: [{ type: "text", text: texto }], isError: fallo });
      } catch {
        return resultado(m.id, { content: [{ type: "text", text: "No se pudo leer la base del taller. Intenta de nuevo." }], isError: true });
      }
    }
    default:
      return error(m.id, -32601, "Método no disponible");
  }
}
