"use client";

import { Activity, Bluetooth, Box, Car, ChevronRight, ChevronUp, CircleAlert, CircuitBoard, ClipboardCheck, ClipboardList, LayoutDashboard, Network, FileDown, FileText, Lightbulb, LoaderCircle, ScanLine, Search, Smartphone, Sparkles, Trash2, TriangleAlert, Wrench, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BuscarCodigo } from "@/componentes/BuscarCodigo";
import { Dictar } from "@/componentes/Dictar";
import { FilaGuia } from "@/componentes/Guias";
import { Pestanas, Titulo } from "@/componentes/Piezas";
import { Busquedas } from "@/componentes/Busquedas";
import { CarroceriaDibujo } from "@/componentes/DiagramaZona";
import { PasosDiagnostico } from "@/componentes/PasosDiagnostico";
import { LeerConElm, RedVehiculo } from "@/componentes/RedVehiculo";
import { ObdExtra } from "@/componentes/ObdExtra";
import { TopologiaInforme } from "@/componentes/Topologia";
import { BloquesResultado, CabeceraEscaner, EncabezadoPaso, PestanasEscaner, ResumenDiagnostico, type OpcionBloque } from "@/componentes/EscanerDiseno";
import { useVivoPc } from "@/lib/vivoPc";

type Bloque = "resumen" | "codigos" | "datos" | "red" | "pruebas" | "3d" | "analisis";
import { SelectorSII } from "@/componentes/SelectorSII";
import type { DatosModelo } from "@/lib/seleccion";
import { VivoContinuo, VolverAlVivo } from "@/componentes/VivoContinuo";
import { AsistenteVivo } from "@/componentes/AsistenteVivo";
import { AnalizarEnChatgpt } from "@/componentes/AnalizarEnChatgpt";
import { FuncionesEspeciales } from "@/componentes/FuncionesEspeciales";
import { leerResultadoElm, resultadoEnDireccion } from "@/lib/obd";
import { colorDe, marcasDe, medidasDe, type Carroceria } from "@/lib/auto3d";

// El 3D se baja solo cuando hay algo que mostrar (la librería pesa).
const Auto3D = dynamic(() => import("@/componentes/Auto3D"), { ssr: false, loading: () => <p className="suave">Cargando el auto en 3D…</p> });
import { BotonesFoto } from "@/componentes/TomarFoto";
import { UbicacionPieza, type ParaVehiculo } from "@/componentes/UbicacionPieza";
import { useDondeEstoy } from "@/lib/android";
import { analizarConIA, buscarVin, leerCapturaConIA, leerInformeConIA, motivoSinApoyo, SinApoyo, useApoyo } from "@/lib/apoyo";
import { buscar, ordenActiva } from "@/lib/busqueda";
import { textoVehiculo } from "@/lib/citas";
import { explicarCodigo, leerCodigos } from "@/lib/codigos";
import { baseDe } from "@/lib/baseCodigo";
import { explicarSubtipo, textoSubtipo } from "@/lib/subtipos";
import {
  antecedentes, codigoBase, compararParametros, MAX_UBICACIONES, juntarLecturas, lecturaVacia, MAX_CAPTURAS, MAX_CODIGOS, NOMBRE_ESTADO_CODIGO, NOMBRE_ORIGEN, revisarParametros, textoParaNota, vehiculoDelInforme,
  type AnalisisEscaner, type Comparacion, type LecturaEscaner,
} from "@/lib/escaner";
import { sitioDe } from "@/lib/fuentes";
import { guiasDelCodigo, guiasPara } from "@/lib/guias";
import { prepararFoto } from "@/lib/imagen";
import { leerPdf } from "@/lib/pdf";
import { fechaHora } from "@/lib/texto";
import { actualizar, anotar, avisar, borrar, guardarEscaneo, useTaller } from "@/lib/store";
import { NOMBRE_TIPO, TIPOS_VEHICULO, type Escaneo, type Guia, type TipoVehiculo, type Vehiculo } from "@/lib/tipos";

/** Lo que dice la base de códigos, para la IA. */
function ElegirVehiculo({ alElegir }: { alElegir: (v: Vehiculo) => void }) {
  const [texto, setTexto] = useState("");
  const vehiculos = useTaller((s) => s.vehiculos);
  const clientes = useTaller((s) => s.clientes);
  const ordenes = useTaller((s) => s.ordenes);
  const resultados = useMemo(() => buscar(texto, { vehiculos, clientes, ordenes }).filter((r) => r.vehiculo).slice(0, 6), [texto, vehiculos, clientes, ordenes]);
  return (
    <>
      <label className="buscador">
        <Search size={26} aria-hidden="true" />
        <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Patente, marca o cliente" aria-label="Buscar el vehículo" />
      </label>
      {resultados.length > 0 && (
        <div className="filas">
          {resultados.map((r) => (
            <button key={r.clave} type="button" className="fila fila-simple" onClick={() => r.vehiculo && alElegir(r.vehiculo)}>
              <span className="fila-texto"><strong>{textoVehiculo(r.vehiculo!)}</strong><span className="suave">{r.cliente.nombre}</span></span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Lectura({ lectura, combustible, alQuitar, parte }: { lectura: LecturaEscaner; combustible: string; alQuitar?: (codigo: string) => void; parte: "codigos" | "datos" }) {
  const revisiones = useMemo(() => revisarParametros(lectura.parametros), [lectura.parametros]);
  const comparacion = useMemo(() => compararParametros(lectura.parametros, combustible), [lectura.parametros, combustible]);
  const fuera = comparacion.filter((c) => c.estado === "revisar").length;
  return (
    <>
      {parte === "codigos" && <section id="r-codigos" className="apartado">
        <h3>Códigos de falla ({lectura.codigos.length})</h3>
        {lectura.codigos.length === 0 ? (
          <p className="nota">No hay códigos de falla. Si el escáner mostró alguno, escríbelo abajo.</p>
        ) : (
          <ul className="escaner-codigos">
            {lectura.codigos.map((c) => {
              const info = explicarCodigo(codigoBase(c.codigo));
              const sub = explicarSubtipo(c.codigo);
              return (
                <li key={`${c.codigo}-${c.modulo}`}>
                  <span className="codigo-letras">{c.codigo}</span>
                  <span className="fila-texto">
                    <strong>{c.descripcion || info.titulo || (info.generico ? "Código genérico" : "Código de la marca: revisa su descripción en el escáner")}</strong>
                    {sub && <span className="escaner-subtipo"><strong>-{sub.subtipo}:</strong> {sub.significado || sub.categoria}. <span className="suave">{sub.pista}</span></span>}
                    {!info.generico && <span className="suave">Código propio de la marca: vale la descripción del escáner.</span>}
                    <span className="insignias">
                      {c.modulo && <span className="insignia">{c.modulo}</span>}
                      {c.estado && <span className={`insignia ${c.estado === "actual" ? "pago-pendiente" : ""}`}>{NOMBRE_ESTADO_CODIGO[c.estado]}</span>}
                      <Link href={`/escaner?ver=codigos&c=${codigoBase(c.codigo)}`} className="enlace-suave">Ver qué revisar</Link>
                    </span>
                  </span>
                  {alQuitar && (
                    <button type="button" className="boton texto icono" aria-label={`Quitar ${c.codigo}`} onClick={() => alQuitar(c.codigo)}><X size={22} /></button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>}

      {parte === "codigos" && revisiones.length > 0 && (
        <section className="apartado">
          <h3>Datos que llaman la atención</h3>
          {revisiones.map((r) => <p key={r.nombre} className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> <span><strong>{r.nombre}: {r.valor}.</strong> {r.aviso}</span></p>)}
        </section>
      )}

      {parte === "datos" && comparacion.length > 0 && (
        <section id="r-datos" className="apartado">
          <h3>Datos en vivo comparados con lo normal{fuera > 0 && <> · <span className="escaner-fuera">{fuera} para revisar</span></>}</h3>
          <div className="tabla-ancha">
            <table className="escaner-comparacion">
              <thead><tr><th>Dato</th><th>Leído</th><th>Normal</th><th>Estado</th></tr></thead>
              <tbody>
                {comparacion.map((c) => (
                  <tr key={`${c.nombre}-${c.valor}`} className={`dato-${c.estado}`}>
                    <td>{c.nombre}</td><td><strong>{c.valor}</strong></td><td>{c.normal}</td>
                    <td>{c.estado === "bien" ? "Bien" : c.estado === "revisar" ? "Revisar" : "Mirar en vivo"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="suave">Son valores de referencia generales. Confirma con los del fabricante de este motor.</p>
        </section>
      )}

      {parte === "datos" && lectura.parametros.length > 0 && (
        <details>
          <summary>Todos los datos en vivo ({lectura.parametros.length})</summary>
          <dl className="escaner-datos">
            {lectura.parametros.map((p) => (
              <div key={`${p.modulo}-${p.nombre}`}><dt>{p.nombre}</dt><dd>{p.valor}{p.unidad && !p.valor.includes(p.unidad) ? ` ${p.unidad}` : ""}</dd></div>
            ))}
          </dl>
        </details>
      )}
    </>
  );
}

const NOMBRE_PROBABILIDAD = { alta: "Muy probable", media: "Probable", baja: "Menos probable" } as const;

function Analisis({ analisis, codigos, guias, para, vehiculo, comparacion, alUbicacion }: {
  analisis: AnalisisEscaner; codigos: string[]; guias: Guia[]; para: ParaVehiculo | null; vehiculo: string; comparacion: Comparacion[];
  alUbicacion: (donde: "causa" | "paso", i: number, guia: string) => void;
}) {
  return (
    <article className="panel escaner-analisis" id="r-analisis">
      <h2><Sparkles size={24} aria-hidden="true" /> Análisis{analisis.motor && <span className="analisis-motor">{analisis.motor === "chatgpt" ? "Hecho con ChatGPT" : "Hecho con Groq"}</span>}</h2>
      {analisis.resumen && <p className="escaner-resumen">{analisis.resumen}</p>}
      {analisis.ojo.map((o) => <p key={o} className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> {o}</p>)}
      {analisis.sistema && (
        <section className="escaner-sistema">
          <h3>Cómo funciona este sistema</h3>
          <p>{analisis.sistema}</p>
        </section>
      )}
      {analisis.datos_clave && analisis.datos_clave.length > 0 && (
        <section className="escaner-datos-clave">
          <h3>Lo que dicen los datos en vivo, leídos juntos</h3>
          <ul>{analisis.datos_clave.map((d) => <li key={d}>{d}</li>)}</ul>
        </section>
      )}
      {analisis.empezar && (
        <div className="escaner-empezar">
          <strong>Empieza por aquí</strong>
          <p>{analisis.empezar}</p>
        </div>
      )}

      {analisis.causas.length > 0 && (
        <section>
          <h3>Causas probables, de más a menos</h3>
          <ol className="escaner-causas">
            {analisis.causas.map((c, i) => (
              <li key={c.causa}>
                <strong>{c.causa}</strong>
                {c.probabilidad && <span className={`insignia probabilidad-${c.probabilidad}`}>{NOMBRE_PROBABILIDAD[c.probabilidad]}</span>}
                <span className="insignia">{NOMBRE_ORIGEN[c.origen]}</span>
                {c.por_que && <p><span className="suave">Por qué:</span> {c.por_que}</p>}
                <UbicacionPieza causa={c} para={para} vehiculo={vehiculo} disposicion={analisis.disposicion} alGuardada={(id) => alUbicacion("causa", i, id)} />
                {c.revisar && <p><span className="suave">Cómo comprobarlo:</span> {c.revisar}</p>}
                {c.ejemplo && <p className="escaner-ejemplo"><Lightbulb size={20} aria-hidden="true" /> <span>{/^ejemplo/i.test(c.ejemplo) ? c.ejemplo : <><strong>Ejemplo:</strong> {c.ejemplo}</>}</span></p>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {analisis.detalle?.length ? (
        <section>
          <h3>Qué hacer, en orden</h3>
          <PasosDiagnostico pasos={analisis.detalle} comparacion={comparacion} para={para} vehiculo={vehiculo} disposicion={analisis.disposicion} alUbicacion={(i, id) => alUbicacion("paso", i, id)} />
        </section>
      ) : analisis.pasos.length > 0 && (
        <section>
          <h3>Qué hacer, en orden</h3>
          <ol className="pasos">
            {analisis.pasos.map((p, i) => <li key={p} className="paso paso-fijo"><span className="paso-numero" aria-hidden="true">{i + 1}</span><span className="paso-texto">{p}</span></li>)}
          </ol>
        </section>
      )}

      {analisis.buscar && analisis.buscar.length > 0 && (
        <section>
          <h3>Para buscar más: diagramas, fallas conocidas y boletines</h3>
          <Busquedas consultas={analisis.buscar} titulo="Búsquedas sugeridas para este caso" />
        </section>
      )}

      <section className="origen">
        <span>Fuentes de este análisis:</span>
        {codigos.length > 0 && (
          <span>Base de códigos de la app: {codigos.map((c, i) => <span key={c}>{i > 0 && ", "}<Link href={`/escaner?ver=codigos&c=${c}`}>{c}</Link></span>)}</span>
        )}
        {guias.length > 0 && <div className="filas">{guias.map((g) => <FilaGuia key={g.id} guia={g} />)}</div>}
        {analisis.fuentes.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer nofollow"><strong>{sitioDe(f.url)}</strong>{f.titulo !== sitioDe(f.url) && <> {f.titulo}</>}</a>)}
        {analisis.fuentes.length === 0 && <span>No se buscó en internet esta vez.</span>}
      </section>
      <p className="suave">Son posibilidades para revisar, no un diagnóstico seguro. Confirma con mediciones y con los datos del fabricante antes de cambiar piezas.</p>
    </article>
  );
}

function Historial({ escaneos, alAbrir }: { escaneos: Escaneo[]; alAbrir: (e: Escaneo) => void }) {
  if (!escaneos.length) return null;
  return (
    <section className="panel">
      <h2>Escaneos anteriores</h2>
      <div className="filas">
        {escaneos.map((e) => (
          <div key={e.id} className="fila fila-simple escaner-anterior">
            <button type="button" className="fila-texto" onClick={() => alAbrir(e)}>
              <strong>{fechaHora(e.creado_en)} · {[e.marca, e.modelo, e.anio].filter(Boolean).join(" ") || "Vehículo sin datos"}</strong>
              <span className="suave">{e.codigos.length ? e.codigos.map((c) => c.codigo).join(", ") : "Sin códigos de falla"}</span>
            </button>
            <button
              type="button" className="boton texto icono" aria-label="Eliminar este escaneo"
              onClick={() => window.confirm("¿Eliminar este escaneo? No se puede recuperar.") && void borrar("escaneos", e.id)}
            >
              <Trash2 size={20} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Los datos del vehículo: los registrados mandan; si no está registrado, los del informe. */
function datosDe(v: Vehiculo | null, l: LecturaEscaner | null, e: DatosModelo = VACIO) {
  if (v) return { marca: v.marca, modelo: v.modelo, anio: v.anio ? String(v.anio) : "", km: v.km ? String(v.km) : "" };
  // Si el informe no dice el modelo (el ELM327 casi nunca lo dice), vale lo que eligió el mecánico.
  const l0 = l?.vehiculo;
  const mismoModelo = !!(l0?.modelo);
  return {
    marca: (mismoModelo ? l0?.marca : e.marca || l0?.marca) ?? "",
    modelo: l0?.modelo || e.modelo,
    anio: l0?.anio || e.anio,
    km: l0?.km ?? "",
  };
}

const CORTE = { datos: "los datos del motor", congelado: "el cuadro congelado", modulos: "los módulos del auto", pruebas: "las pruebas del computador" } as const;

/** «Hyundai Porter 2014» → marca, modelo y año. */
function leerEscrito(texto: string) {
  const anio = texto.match(/\b(19[5-9]\d|20\d{2})\b/)?.[1] ?? "";
  const [marca = "", ...resto] = texto.replace(anio, " ").trim().split(/\s+/);
  return { marca: marca.slice(0, 40), modelo: resto.join(" ").slice(0, 60), anio };
}

/** El vehículo elegido antes de leer (marca, modelo, año, versión, motor, combustible y carrocería). */
const VACIO: DatosModelo = { tipo: "", marca: "", modelo: "", version: "", codigo_sii: null, puertas: null, anio: "", combustible: "", transmision: "", traccion: "", motor: "", potencia: "" };

function limpiarElegido(x: Record<string, unknown>): DatosModelo {
  const t = (k: keyof DatosModelo, largo = 80) => (typeof x[k] === "string" ? (x[k] as string).slice(0, largo) : "");
  const tipo = t("tipo", 20);
  return {
    tipo: (TIPOS_VEHICULO as readonly string[]).includes(tipo) ? (tipo as TipoVehiculo) : "",
    marca: t("marca", 40), modelo: t("modelo", 60), version: t("version"), anio: /^\d{4}$/.test(t("anio", 4)) ? t("anio", 4) : "",
    codigo_sii: typeof x.codigo_sii === "string" ? x.codigo_sii.slice(0, 20) : null,
    puertas: typeof x.puertas === "number" && Number.isFinite(x.puertas) ? x.puertas : null,
    combustible: t("combustible", 20), transmision: t("transmision", 20), traccion: t("traccion", 20), motor: t("motor", 20), potencia: t("potencia", 20),
  };
}

/** Lo elegido se recuerda unas horas: al volver de la app del ELM327 la página se abre de nuevo. */
const CLAVE_ESCRITO = "repar-vehiculo-escrito";
function elegidoGuardado(): DatosModelo | null {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE_ESCRITO) ?? "null") as { texto?: unknown; datos?: unknown; hora?: unknown } | null;
    if (!x || typeof x.hora !== "number" || Date.now() - x.hora >= 3 * 3600_000) return null;
    if (x.datos && typeof x.datos === "object") return limpiarElegido(x.datos as Record<string, unknown>);
    // Versiones anteriores guardaban el texto escrito («Hyundai Porter 2014»).
    if (typeof x.texto === "string" && x.texto.trim()) return { ...VACIO, ...leerEscrito(x.texto.slice(0, 100)) };
    return null;
  } catch {
    return null;
  }
}

/** «Hyundai Porter 2014 · 2.5 CRDi · 2497 cc · Diésel · Camión». */
function textoElegido(d: DatosModelo): string {
  return [[d.marca, d.modelo, d.anio].filter(Boolean).join(" "), d.version, d.motor, d.potencia, d.combustible, d.transmision, d.tipo && NOMBRE_TIPO[d.tipo]].filter(Boolean).join(" · ");
}

/** Elegir el vehículo con la nómina del SII cuando no está registrado en el taller. */
function ElegirModelo({ datos, alCambiar, alBorrar }: { datos: DatosModelo; alCambiar: (c: Partial<DatosModelo>) => void; alBorrar: () => void }) {
  return (
    <div className="elegir-modelo">
      <p><strong>O elige tipo, marca, modelo y versión</strong> (si no está registrado). Con la versión se sabe el motor, el combustible y la transmisión.</p>
      <SelectorSII datos={datos} alCambiar={alCambiar} />
      {datos.marca && (
        <p className="nota elegido">
          <span>Se leerá como: <strong>{textoElegido(datos)}</strong></span>
          <button type="button" className="boton texto" onClick={alBorrar}>Borrar</button>
        </p>
      )}
    </div>
  );
}

/** Primero las guías que coinciden con los códigos; después las campañas y guías del vehículo. */
function guiasDelEscaneo(v: Vehiculo | null, datos: { marca: string; modelo: string; anio: string }, codigos: string[], todas: Guia[]): Guia[] {
  // Las ubicaciones de piezas van aparte.
  todas = todas.filter((g) => g.categoria !== "ubicacion");
  // Si no está registrado, se usan la marca, el modelo y el año del informe.
  const delVehiculo = v ? guiasPara(v, todas) : datos.marca ? guiasPara({ marca: datos.marca, modelo: datos.modelo, anio: Number(datos.anio) || null, tipo: null as never }, todas) : [];
  // Del vehículo, las que hablan del mismo sistema. De las demás, solo las que nombran el código.
  const delCodigo = codigos.flatMap((c) => [...guiasDelCodigo(explicarCodigo(c), delVehiculo), ...guiasDelCodigo({ ...explicarCodigo(c), familia: null }, todas)]);
  return [...new Set([...delCodigo, ...delVehiculo])].slice(0, 8);
}

/** Las ubicaciones de piezas que el taller confirmó para este modelo. */
function ubicacionesPara(v: Vehiculo | null, datos: { marca: string; modelo: string; anio: string }, todas: Guia[]): Guia[] {
  const lista = todas.filter((g) => g.categoria === "ubicacion" && g.marca);
  const elegidas = v ? guiasPara(v, lista) : datos.marca ? guiasPara({ marca: datos.marca, modelo: datos.modelo, anio: Number(datos.anio) || null, tipo: null as never }, lista) : [];
  return elegidas.slice(0, MAX_UBICACIONES);
}

const codigosDe = (l: LecturaEscaner | null) => [...new Set((l?.codigos ?? []).map((c) => codigoBase(c.codigo)))];
const iaDisponible = () => {
  const s = useApoyo.getState();
  return s.disponible === true && s.activa;
};

/** Lo que se compartió desde otra app. Se borra apenas se lee. */
async function archivosCompartidos(): Promise<File[]> {
  if (!("caches" in window)) return [];
  const cache = await caches.open("compartidos");
  const archivos: File[] = [];
  for (const pedido of await cache.keys()) {
    const r = await cache.match(pedido);
    await cache.delete(pedido);
    if (!r) continue;
    const blob = await r.blob();
    archivos.push(new File([blob], decodeURIComponent(r.headers.get("X-Nombre") ?? "archivo"), { type: blob.type }));
  }
  return archivos;
}

const PESTANAS = [
  { valor: "escanear", texto: "Analizar un informe", detalle: "PDF o fotos del escáner", Icono: ScanLine },
  { valor: "conectar", texto: "Conectar directo", detalle: "ELM327 por Bluetooth o USB", Icono: Bluetooth },
  { valor: "codigos", texto: "Buscar un código", detalle: "Qué significa y qué revisar", Icono: CircuitBoard },
  { valor: "funciones", texto: "Funciones especiales", detalle: "Resets y aprendizajes", Icono: Wrench },
] as const;
type Ver = (typeof PESTANAS)[number]["valor"];
const leerVer = (v: string | null): Ver => (PESTANAS.some((p) => p.valor === v) ? (v as Ver) : "escanear");

const esPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

function Contenido() {
  const parametros = useSearchParams();
  const pedido = parametros.get("vehiculo");
  const compartido = parametros.get("compartido");
  const ver = leerVer(parametros.get("ver"));
  const codigoPedido = parametros.get("c") ?? "";
  const router = useRouter();
  const donde = useDondeEstoy();
  const cambiarVer = (v: Ver) => {
    // El escaneo a medias no se pierde: solo cambia lo que se ve.
    const p = new URLSearchParams();
    if (vehiculoId) p.set("vehiculo", vehiculoId);
    if (v !== "escanear") p.set("ver", v);
    router.replace(`/escaner${p.size ? `?${p}` : ""}`, { scroll: false });
  };
  const vehiculos = useTaller((s) => s.vehiculos);
  const ordenes = useTaller((s) => s.ordenes);
  const trabajos = useTaller((s) => s.trabajos);
  const todasLasGuias = useTaller((s) => s.guias);
  const todos = useTaller((s) => s.escaneos);
  const perfil = useTaller((s) => s.perfil);
  const [elegido, setElegido] = useState<DatosModelo>(VACIO);
  const elegidoActual = useRef<DatosModelo>(VACIO);
  elegidoActual.current = elegido;
  const cambiarElegido = useCallback((c: Partial<DatosModelo>) => setElegido((d) => ({ ...d, ...c })), []);
  const borrarElegido = useCallback(() => {
    setElegido(VACIO);
    try {
      localStorage.removeItem(CLAVE_ESCRITO);
    } catch {
      // Sin almacenamiento.
    }
  }, []);
  useEffect(() => {
    const previo = elegidoGuardado();
    if (previo) setElegido((d) => (d.marca ? d : previo));
  }, []);
  useEffect(() => {
    try {
      if (elegido.marca.trim()) localStorage.setItem(CLAVE_ESCRITO, JSON.stringify({ datos: elegido, hora: Date.now() }));
    } catch {
      // Sin almacenamiento: solo no se recuerda.
    }
  }, [elegido]);
  /** El tipo de carrocería según el VIN (base NHTSA), si no hay vehículo registrado. */
  const [tipoVin, setTipoVin] = useState<TipoVehiculo | null>(null);
  /** La lectura llegó de una app de Android antigua (antes de la 1.3). */
  const [appAntigua, setAppAntigua] = useState(false);
  /** La app de Android sigue con los datos en vivo después de enviar. */
  const [vivoEnApp, setVivoEnApp] = useState(false);
  const iaLista = useApoyo((s) => s.disponible === true && s.activa);
  const iaConsultada = useApoyo((s) => s.disponible !== null);

  const [vehiculoId, setVehiculoId] = useState<string | null>(pedido);
  useEffect(() => {
    if (pedido) setVehiculoId(pedido);
  }, [pedido]);
  const vehiculo = vehiculos.find((v) => v.id === vehiculoId) ?? null;
  const vehiculoActual = useRef(vehiculo);
  vehiculoActual.current = vehiculo;
  const orden = vehiculo ? ordenActiva(vehiculo.id, ordenes) : null;

  const [lectura, setLectura] = useState<LecturaEscaner | null>(null);
  const [analisis, setAnalisis] = useState<AnalisisEscaner | null>(null);
  const [guardado, setGuardadoEstado] = useState<string | null>(null);
  // El id se lee también dentro de tareas largas, que no ven el estado nuevo.
  const guardadoActual = useRef<string | null>(null);
  const setGuardado = (id: string | null) => {
    guardadoActual.current = id;
    setGuardadoEstado(id);
  };
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [escrito, setEscrito] = useState("");
  const [anotado, setAnotado] = useState(false);
  /** El vehículo con que se hizo el análisis: si se elige otro, se puede analizar con su historial. */
  const [analizadoCon, setAnalizadoCon] = useState<string | null>(null);
  const control = useRef<AbortController | null>(null);
  const lecturaActual = useRef<LecturaEscaner | null>(null);
  lecturaActual.current = lectura;
  useEffect(() => () => control.current?.abort(), []);

  const datos = datosDe(vehiculo, lectura, elegido);
  /** Bencina o diésel: del vehículo registrado o del elegido antes de leer. */
  const combustibleAuto = vehiculo ? vehiculo.combustible ?? "" : elegido.combustible;
  const [carroceriaElegida, setCarroceriaElegida] = useState<Carroceria | null>(null);
  const medidas = useMemo(
    () => medidasDe({
      marca: datos.marca, modelo: datos.modelo, anio: datos.anio,
      tipo: vehiculo ? vehiculo.tipo ?? tipoVin : elegido.tipo || tipoVin, version: vehiculo ? vehiculo.version : elegido.version || null,
    }),
    [datos.marca, datos.modelo, datos.anio, vehiculo, elegido.tipo, elegido.version, tipoVin],
  );
  const marcas = useMemo(() => (lectura ? marcasDe(lectura.codigos, analisis?.causas ?? [], lectura.red) : []), [lectura, analisis]);
  const vinDistinto = !!(vehiculo?.vin && lectura?.vehiculo.vin && vehiculo.vin.toUpperCase() !== lectura.vehiculo.vin);
  const codigos = useMemo(() => codigosDe(lectura), [lectura]);
  const { marca, modelo, anio } = datos;
  const guias = useMemo(() => guiasDelEscaneo(vehiculo, { marca, modelo, anio }, codigos, todasLasGuias), [vehiculo, marca, modelo, anio, todasLasGuias, codigos]);
  const parecidos = useMemo(() => (lectura && !vehiculo ? vehiculoDelInforme(lectura.vehiculo, vehiculos).parecidos : []), [lectura, vehiculo, vehiculos]);
  const escaneos = useMemo(
    () => [...todos].filter((e) => !vehiculoId || e.vehiculo_id === vehiculoId).sort((a, b) => b.creado_en.localeCompare(a.creado_en)).slice(0, 10),
    [todos, vehiculoId],
  );

  const [bloque, setBloque] = useState<Bloque>("resumen");
  const [verEntrada, setVerEntrada] = useState(false);
  const hayLectura = !!lectura;
  // Con cada lectura nueva se parte por el resumen y se esconden los pasos para traerla.
  useEffect(() => {
    if (!hayLectura) return;
    setBloque("resumen");
    setVerEntrada(false);
  }, [hayLectura]);
  const vivoPc = useVivoPc();

  const nuevo = () => {
    control.current?.abort();
    setLectura(null);
    setCarroceriaElegida(null);
    setAppAntigua(false);
    setTipoVin(null);
    setAnalisis(null);
    setGuardado(null);
    setAnotado(false);
    setOcupado(null);
  };

  /** Suma lo leído a lo que ya había y devuelve el total. */
  const sumar = (l: LecturaEscaner): LecturaEscaner => {
    const total = juntarLecturas(lecturaActual.current ?? lecturaVacia(), l);
    lecturaActual.current = total;
    setLectura(total);
    setAnalisis(null);
    setGuardado(null);
    setAnotado(false);
    return total;
  };

  const conIA = async (trabajo: (signal: AbortSignal) => Promise<void>) => {
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    try {
      await trabajo(c.signal);
    } catch (e) {
      if (!(e instanceof SinApoyo && e.codigo === "cancelado")) avisar(e instanceof SinApoyo ? motivoSinApoyo(e) : "No se pudo leer el archivo.", { error: true });
    } finally {
      if (control.current === c) setOcupado(null);
    }
  };

  /** Lee fotos y PDF. Devuelve todo lo leído, o null si no se leyó nada. */
  const leerArchivos = async (archivos: File[], signal: AbortSignal): Promise<LecturaEscaner | null> => {
    let total: LecturaEscaner | null = null;
    const fotos = archivos.filter((a) => !esPdf(a)).slice(0, MAX_CAPTURAS);
    if (archivos.filter((a) => !esPdf(a)).length > MAX_CAPTURAS) avisar(`Se leen las primeras ${MAX_CAPTURAS} fotos.`);
    for (const archivo of archivos.filter(esPdf).slice(0, 2)) {
      setOcupado("Abriendo el informe…");
      const pdf = await leerPdf(archivo, (n, t) => setOcupado(`Leyendo la página ${n} de ${t}…`));
      if (signal.aborted) return total;
      if (pdf.texto) {
        if (!iaDisponible()) {
          // Sin IA igual se sacan los códigos del texto.
          const encontrados = leerCodigos(pdf.texto).slice(0, MAX_CODIGOS);
          total = sumar({ ...lecturaVacia(), codigos: encontrados.map((codigo) => ({ codigo, descripcion: "", modulo: "", estado: "" })) });
          avisar("Sin la IA solo se sacaron los códigos, sin los datos en vivo.");
          continue;
        }
        setOcupado("La IA está leyendo el informe…");
        total = sumar(await leerInformeConIA(pdf.texto, signal));
        continue;
      }
      for (const [i, foto] of pdf.fotos.entries()) {
        setOcupado(`La IA está leyendo la página ${i + 1} de ${pdf.fotos.length}…`);
        total = sumar(await leerCapturaConIA(foto, signal));
      }
    }
    for (const [i, archivo] of fotos.entries()) {
      setOcupado(fotos.length > 1 ? `Leyendo la foto ${i + 1} de ${fotos.length}…` : "Leyendo la foto…");
      let jpg: Blob;
      try {
        jpg = await prepararFoto(archivo, 2000);
      } catch {
        avisar("Ese archivo no es una imagen compatible.", { error: true });
        continue;
      }
      total = sumar(await leerCapturaConIA(jpg, signal));
    }
    return total;
  };

  /** Si el informe trae el VIN de un vehículo registrado, se elige solo. */
  const reconocer = (l: LecturaEscaner, actual: Vehiculo | null): Vehiculo | null => {
    if (actual) return actual;
    const { exacto } = vehiculoDelInforme(l.vehiculo, useTaller.getState().vehiculos);
    if (exacto) {
      setVehiculoId(exacto.id);
      avisar(`Reconocí el vehículo por su VIN: ${textoVehiculo(exacto)}.`);
    }
    return exacto;
  };

  const guardar = async (l: LecturaEscaner, a: AnalisisEscaner | null, v: Vehiculo | null, id: string | null): Promise<string | null> => {
    const d = datosDe(v, l, elegidoActual.current);
    const fila = {
      vehiculo_id: v?.id ?? null,
      orden_id: v ? ordenActiva(v.id, useTaller.getState().ordenes)?.id ?? null : null,
      marca: d.marca.slice(0, 40) || null,
      modelo: d.modelo.slice(0, 60) || null,
      anio: Number(d.anio) || null,
      km: Number(d.km) || null,
      codigos: l.codigos,
      parametros: l.parametros,
      analisis: a,
      red: l.red ?? null,
    };
    if (id) return (await actualizar("escaneos", id, fila)) ? id : null;
    const nuevoId = await guardarEscaneo(fila);
    if (nuevoId) {
      setGuardado(nuevoId);
      avisar(v ? "Escaneo guardado en la ficha del vehículo." : "Escaneo guardado.");
    }
    return nuevoId;
  };

  const analizarLectura = async (l: LecturaEscaner, v: Vehiculo | null, signal: AbortSignal) => {
    if (!l.codigos.length && !l.parametros.length) return;
    setOcupado("La IA está analizando…");
    const d = datosDe(v, l, elegidoActual.current);
    const s = useTaller.getState();
    const revisiones = revisarParametros(l.parametros).map((r) => `${r.nombre}: ${r.valor}. ${r.aviso}`);
    const ubicaciones = ubicacionesPara(v, d, s.guias);
    const respuesta = await analizarConIA({
      vehiculo: {
        ...d,
        motor: v ? v.motor ?? "" : [elegidoActual.current.version, elegidoActual.current.motor, elegidoActual.current.potencia].filter(Boolean).join(" · ").slice(0, 80),
        combustible: v ? v.combustible ?? "" : elegidoActual.current.combustible,
      },
      codigos: l.codigos.map((c) => ({ ...c, base: baseDe(c.codigo) })),
      parametros: l.parametros,
      revisiones,
      ...antecedentes(v?.id ?? null, s, guardadoActual.current),
      guias: guiasDelEscaneo(v, d, codigosDe(l), s.guias).map((g) => g.titulo),
      ubicaciones: ubicaciones.map((g) => ({ pieza: g.titulo.replace(/^ubicaci[oó]n:\s*/i, ""), zona: g.zona ?? "", detalle: g.pasos.slice(0, 400) })),
    }, signal);
    // La IA dice el número de la ubicación del taller; se guarda cuál guía es.
    const conGuia = <T extends { taller?: number }>({ taller, ...c }: T) => (taller !== undefined && ubicaciones[taller] ? { ...c, ubicacion_guia: ubicaciones[taller].id } : c);
    const a = { ...respuesta, causas: respuesta.causas.map(conGuia), ...(respuesta.detalle && { detalle: respuesta.detalle.map(conGuia) }) };
    setAnalisis(a);
    setAnalizadoCon(v?.id ?? null);
    await guardar(l, a, v, guardadoActual.current);
  };

  /** Lee los archivos y, si se pide, analiza y guarda sin más pasos. */
  const traer = (archivos: File[], seguido = false) =>
    conIA(async (signal) => {
      const l = await leerArchivos(archivos, signal);
      if (!l || signal.aborted) return;
      const v = reconocer(l, vehiculo);
      if (seguido && iaDisponible()) await analizarLectura(l, v, signal);
    });

  const analizar = () =>
    conIA(async (signal) => {
      if (lectura) await analizarLectura(lectura, vehiculo, signal);
    });

  // Lo que llega con «Compartir → repar.mecanic» se lee, se analiza y se guarda solo.
  const compartidoLeido = useRef(false);
  useEffect(() => {
    if (!compartido || compartidoLeido.current || !iaConsultada) return;
    compartidoLeido.current = true;
    router.replace(pedido ? `/escaner?vehiculo=${pedido}` : "/escaner");
    if (compartido !== "1") {
      avisar(compartido === "vacio" ? "No llegó ningún archivo. Vuelve a compartir el informe." : "No se pudo recibir el archivo. Abre repar.mecanic una vez y vuelve a compartir.", { error: true });
      return;
    }
    void archivosCompartidos().then((archivos) => {
      if (archivos.length) void traer(archivos, true);
      else avisar("El archivo compartido ya no está. Vuelve a compartirlo.", { error: true });
    });
    // Solo una vez por cada envío.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compartido, iaConsultada]);

  // Lo que leyó la app de Android con el ELM327 llega en la dirección (#obd=…): se muestra, se analiza y se guarda.
  useEffect(() => {
    if (!iaConsultada) return;
    // Si el Escáner ya estaba abierto, la app solo cambia el #: no se recarga la página.
    const revisar = () => {
      const datos = resultadoEnDireccion(window.location.hash);
      if (datos) recibirElm(datos);
    };
    revisar();
    window.addEventListener("hashchange", revisar);
    return () => window.removeEventListener("hashchange", revisar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iaConsultada]);

  /** desde: el vehículo elegido, cuando se leyó desde el navegador (la app lo manda en la dirección). */
  const recibirElm = (datos: string, desde?: string | null) => {
    history.replaceState(null, "", window.location.pathname + window.location.search);
    const pedidoAhora = desde !== undefined ? desde : new URLSearchParams(window.location.search).get("vehiculo");
    const v = useTaller.getState().vehiculos.find((x) => x.id === pedidoAhora) ?? null;
    if (v) setVehiculoId(v.id);
    // La marca (registrada o escrita) sirve para nombrar los módulos (ABS, airbag, carrocería…).
    const r = leerResultadoElm(datos, v?.marca ?? (elegidoGuardado() ?? elegidoActual.current).marca);
    if (!r) {
      avisar("No se entendió lo que mandó el ELM327. Vuelve a leer el auto.", { error: true });
      return;
    }
    if (r.sinRespuesta) {
      avisar("El auto no contestó. Revisa que el contacto esté puesto y que el ELM327 esté bien enchufado.", { error: true });
      return;
    }
    control.current?.abort();
    setAppAntigua(!r.app);
    setVivoEnApp(!!r.vivoSigue);
    if (r.corte) avisar(`El ELM327 se desconectó al leer ${CORTE[r.corte]}. Se muestra todo lo que alcanzó a leer antes.`);
    setTipoVin(null);
    const l: LecturaEscaner = { ...r.lectura, red: r.red, ...(r.vivo && { vivo: r.vivo }) };
    // El ELM327 no dice el modelo: si el mecánico lo escribió antes de leer, se usa ese.
    if (!v) {
      const e = elegidoGuardado() ?? elegidoActual.current;
      if (e.marca && !l.vehiculo.modelo) l.vehiculo = { ...l.vehiculo, marca: l.vehiculo.marca || e.marca, modelo: e.modelo, anio: l.vehiculo.anio || e.anio };
    }
    lecturaActual.current = l;
    setLectura(l);
    setAnalisis(null);
    setGuardado(null);
    setAnotado(false);
    avisar(`Leído: ${l.codigos.length} ${l.codigos.length === 1 ? "código" : "códigos"} en ${r.red.modulos.length} ${r.red.modulos.length === 1 ? "módulo" : "módulos"}.`);
    void conIA(async (signal) => {
      const veh = reconocer(l, v);
      // Sin vehículo registrado ni modelo: se busca el modelo por el VIN en la base NHTSA.
      if (!veh && l.vehiculo.vin && !l.vehiculo.modelo) {
        try {
          const info = await buscarVin(l.vehiculo.vin, signal);
          if (info.tipo && (TIPOS_VEHICULO as readonly string[]).includes(info.tipo)) setTipoVin(info.tipo as TipoVehiculo);
          if (info.modelo) {
            l.vehiculo = { ...l.vehiculo, marca: l.vehiculo.marca || info.marca, modelo: info.modelo, anio: l.vehiculo.anio || info.anio };
            lecturaActual.current = l;
            setLectura({ ...l });
            avisar(`Por el VIN: ${l.vehiculo.marca} ${info.modelo}${l.vehiculo.anio ? ` ${l.vehiculo.anio}` : ""}.`);
          }
        } catch {
          // Si la base no contesta, se sigue sin el modelo.
        }
      }
      if (iaDisponible() && l.codigos.length) await analizarLectura(l, veh, signal);
      else await guardar(l, null, veh, null);
    });
  };

  /** El informe para imprimir o guardar en PDF, con todo abierto. */
  const informePdf = () => {
    document.querySelectorAll<HTMLDetailsElement>(".escaner-pagina details").forEach((d) => (d.open = true));
    window.print();
  };

  // Si se elige el vehículo después de guardar, el escaneo pasa a su ficha.
  useEffect(() => {
    if (!guardado || !vehiculo || !lectura) return;
    const actual = useTaller.getState().escaneos.find((e) => e.id === guardado);
    if (actual && actual.vehiculo_id !== vehiculo.id) void guardar(lectura, analisis, vehiculo, guardado).then((id) => id && avisar("Escaneo guardado en la ficha del vehículo."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehiculo?.id, guardado]);

  const agregarEscritos = (texto: string) => {
    const encontrados = leerCodigos(texto);
    if (!encontrados.length) {
      avisar("No encontré códigos. Escríbelos con su letra y cuatro caracteres, por ejemplo P0301.", { error: true });
      return;
    }
    sumar({ ...lecturaVacia(), codigos: encontrados.map((codigo) => ({ codigo, descripcion: "", modulo: "", estado: "" })) });
    setEscrito("");
  };

  const quitar = (codigo: string) => {
    const l = lecturaActual.current;
    if (!l) return;
    const nueva = { ...l, codigos: l.codigos.filter((c) => c.codigo !== codigo) };
    lecturaActual.current = nueva;
    setLectura(nueva);
    setAnalisis(null);
  };

  const abrir = (e: Escaneo) => {
    control.current?.abort();
    setOcupado(null);
    if (e.vehiculo_id) setVehiculoId(e.vehiculo_id);
    const l: LecturaEscaner = { vehiculo: { marca: e.marca ?? "", modelo: e.modelo ?? "", anio: e.anio ? String(e.anio) : "", vin: "", km: e.km ? String(e.km) : "" }, codigos: e.codigos, parametros: e.parametros, ...(e.red && { red: e.red }) };
    lecturaActual.current = l;
    setLectura(l);
    setAnalisis(e.analisis);
    setAnalizadoCon(e.vehiculo_id);
    setGuardado(e.id);
    setAnotado(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const conHistorial = useMemo(() => {
    if (!vehiculo || !analisis || analizadoCon === vehiculo.id) return false;
    const a = antecedentes(vehiculo.id, { escaneos: todos, ordenes, trabajos }, guardado);
    return a.historial.length > 0 || a.trabajos.length > 0;
  }, [vehiculo, analisis, analizadoCon, todos, ordenes, trabajos, guardado]);

  // Para guardar la ubicación real de una pieza hace falta saber de qué modelo es.
  const para: ParaVehiculo | null = datos.marca && datos.modelo ? { marca: datos.marca, modelo: datos.modelo, motor: vehiculo?.motor ?? "" } : null;
  const ubicacionGuardada = (donde: "causa" | "paso", i: number, id: string) => {
    if (!analisis) return;
    const nuevo = donde === "causa"
      ? { ...analisis, causas: analisis.causas.map((c, j) => (j === i ? { ...c, ubicacion_guia: id } : c)) }
      : { ...analisis, detalle: analisis.detalle?.map((p, j) => (j === i ? { ...p, ubicacion_guia: id } : p)) };
    setAnalisis(nuevo);
    if (guardado) void actualizar("escaneos", guardado, { analisis: nuevo });
  };

  // El análisis que ChatGPT guardó por el conector: se muestra y queda en el historial del escaneo.
  const llegoDeChatgpt = useCallback((a: AnalisisEscaner) => {
    setAnalisis(a);
    setAnalizadoCon(vehiculoActual.current?.id ?? null);
    setBloque("analisis");
    const id = guardadoActual.current;
    if (id) void actualizar("escaneos", id, { analisis: a });
  }, []);

  // Para las funciones especiales: el vehículo elegido o el que se escribió («Toyota Yaris 2012»).
  const paraFuncion = useMemo(() => {
    if (vehiculo) return { marca: vehiculo.marca, modelo: vehiculo.modelo, anio: vehiculo.anio ? String(vehiculo.anio) : "", motor: vehiculo.motor ?? "", combustible: vehiculo.combustible ?? "" };
    return { marca: elegido.marca, modelo: elegido.modelo, anio: elegido.anio, motor: [elegido.motor, elegido.version].filter(Boolean).join(" "), combustible: elegido.combustible };
  }, [vehiculo, elegido]);
  // La silueta de los dibujos: la del vehículo del escaneo, o la del que se escribió para las funciones especiales.
  const carroceriaDibujo = carroceriaElegida
    ?? (vehiculo || datos.marca || datos.modelo ? medidas.carroceria : medidasDe({ marca: paraFuncion.marca, modelo: paraFuncion.modelo, anio: paraFuncion.anio }).carroceria);

  const hayAlgo = !!lectura && (lectura.codigos.length > 0 || lectura.parametros.length > 0);
  const hay3d = !!lectura && (lectura.codigos.length > 0 || marcas.length > 0);
  const fueraDatos = useMemo(() => (lectura ? compararParametros(lectura.parametros, combustibleAuto).filter((c) => c.estado === "revisar").length : 0), [lectura, combustibleAuto]);
  const bloques: OpcionBloque[] = !lectura ? [] : [
    { id: "resumen", texto: "Resumen", Icono: LayoutDashboard },
    { id: "codigos", texto: "Códigos", Icono: CircleAlert, cuenta: String(lectura.codigos.length), tono: lectura.codigos.length ? "mal" : "bien" },
    { id: "datos", texto: "Datos en vivo", Icono: Activity, ...(vivoPc.activo ? { cuenta: "en vivo", tono: "vivo" as const } : fueraDatos ? { cuenta: String(fueraDatos), tono: "ojo" as const } : {}) },
    { id: "red", texto: lectura.red ? "Red y módulos" : "Sistemas", Icono: Network },
    ...(lectura.red ? [{ id: "pruebas", texto: "Monitores y pruebas", Icono: ClipboardCheck }] : []),
    ...(hay3d ? [{ id: "3d", texto: "En 3D", Icono: Box }] : []),
    { id: "analisis", texto: "Análisis", Icono: Sparkles, ...(analisis ? { cuenta: "listo", tono: "bien" as const } : ocupado ? { cuenta: "…" } : {}) },
  ];
  const bloqueVisible = bloques.some((b) => b.id === bloque) ? bloque : "resumen";

  return (
    <CarroceriaDibujo.Provider value={carroceriaDibujo}>
    <div className="escaner-pagina">
      <CabeceraEscaner
        vehiculo={vehiculo ? `${textoVehiculo(vehiculo)}${vehiculo.anio ? ` ${vehiculo.anio}` : ""}` : textoElegido(elegido) || [datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ")}
        estado={lectura ? `Lectura lista: ${lectura.codigos.length} ${lectura.codigos.length === 1 ? "código" : "códigos"}${lectura.red ? ` · ${lectura.red.modulos.length} módulos` : ""}` : ""}
        acciones={lectura && ver === "escanear" ? <button type="button" className="boton claro" onClick={nuevo}>Empezar otro</button> : undefined}
      />
      <div className="solo-pantalla"><PestanasEscaner opciones={PESTANAS} actual={ver} alElegir={cambiarVer} /></div>

      {ver === "codigos" && <BuscarCodigo pedido={codigoPedido} />}

      {ver === "funciones" && (
        <>
          <section className="panel paso-escaner">
            <EncabezadoPaso numero={1} titulo="El vehículo" texto="Elige el vehículo: cada marca y modelo tiene su forma de hacer los resets y aprendizajes." />
            {vehiculo ? (
              <div className="fila-botones">
                <strong className="escaner-vehiculo">{textoVehiculo(vehiculo)}{vehiculo.anio ? ` ${vehiculo.anio}` : ""}</strong>
                <button type="button" className="boton texto" onClick={() => setVehiculoId(null)}>Cambiar</button>
              </div>
            ) : (
              <>
                <ElegirVehiculo alElegir={(v) => setVehiculoId(v.id)} />
                <ElegirModelo datos={elegido} alCambiar={cambiarElegido} alBorrar={borrarElegido} />
              </>
            )}
          </section>
          {paraFuncion.marca && paraFuncion.modelo
            ? <section className="panel"><FuncionesEspeciales key={`${paraFuncion.marca}|${paraFuncion.modelo}|${paraFuncion.anio}`} vehiculo={paraFuncion} /></section>
            : <p className="nota">Elige el vehículo o escribe su marca y modelo para ver las funciones.</p>}
        </>
      )}

      {ver === "conectar" && (
        <>
          <p>Lee el auto con un adaptador ELM327 por Bluetooth: desde la tablet o el celular con la app de Android, o desde el computador o notebook con Chrome o Edge.</p>
          <section className="panel paso-escaner">
            <EncabezadoPaso numero={1} titulo="¿Qué vehículo es?" texto="El ELM327 casi nunca dice el modelo: elígelo antes de leer. Así los módulos salen con su nombre, los datos en vivo se revisan según el motor (bencina o diésel) y el análisis, el 3D y los dibujos son de ese modelo." />
            {vehiculo ? (
              <div className="fila-botones">
                <strong className="escaner-vehiculo">{textoVehiculo(vehiculo)}{vehiculo.anio ? ` ${vehiculo.anio}` : ""}</strong>
                <button type="button" className="boton texto" onClick={() => setVehiculoId(null)}>Cambiar</button>
              </div>
            ) : (
              <>
                <ElegirVehiculo alElegir={(v) => setVehiculoId(v.id)} />
                <ElegirModelo datos={elegido} alCambiar={cambiarElegido} alBorrar={borrarElegido} />
              </>
            )}
          </section>
          <section className="panel paso-escaner"><EncabezadoPaso numero={2} titulo="Leer el auto con el ELM327" texto="Enchufa el ELM327 bajo el volante y pon el contacto. Se ve el avance en vivo y la red del vehículo armándose. Leer no cambia nada en el auto." /><LeerConElm vehiculoId={vehiculoId} marca={datos.marca} combustible={combustibleAuto} alLeer={(d) => { recibirElm(d, vehiculoId); cambiarVer("escanear"); }} /></section>
        </>
      )}

      {ver === "escanear" && (<>
      {lectura && !verEntrada ? (
        <section className="panel entrada-resumen solo-pantalla" aria-label="Vehículo y lectura">
          <span className="entrada-icono" aria-hidden="true"><Car /></span>
          <div className="entrada-texto">
            <strong>{vehiculo ? `${textoVehiculo(vehiculo)}${vehiculo.anio ? ` ${vehiculo.anio}` : ""}` : textoElegido(elegido) || [datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ") || "Vehículo sin elegir"}</strong>
            <span className="suave">{lectura.red ? `Leído con el ELM327 · ${lectura.red.nombreRed}` : "Desde el informe del escáner"}{vehiculo ? " · Se guarda en su ficha" : ""}</span>
          </div>
          <button type="button" className="boton claro" onClick={() => setVerEntrada(true)}>{!vehiculo && !datos.modelo ? "Elegir el vehículo" : "Cambiar o agregar"}</button>
          {!vehiculo && !datos.modelo && (
            <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> No se sabe qué modelo es{parecidos.length ? ` (hay ${parecidos.length} del taller que coinciden)` : ""}. Elígelo para que el análisis, el 3D y los dibujos sean de ese modelo.</p>
          )}
          {vinDistinto && <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> El VIN del informe ({lectura.vehiculo.vin}) no es el de este vehículo. Revisa que sea el informe correcto.</p>}
          {ocupado && (
            <p className="cargando escaner-ocupado">
              <LoaderCircle size={22} className="girando" aria-hidden="true" /> {ocupado}
              <button type="button" className="boton texto" onClick={() => { control.current?.abort(); setOcupado(null); }}>Cancelar</button>
            </p>
          )}
        </section>
      ) : (<>
      {lectura && (
        <div className="fila-botones solo-pantalla"><button type="button" className="boton claro" onClick={() => setVerEntrada(false)}><ChevronUp size={20} aria-hidden="true" /> Listo, ver el resultado</button></div>
      )}
      <p className="solo-pantalla">Haz el diagnóstico con el escáner en su app. Después trae aquí el informe en PDF o fotos de la pantalla: la IA lee los códigos y los datos, y te dice qué revisar.</p>
      {donde !== "app" && donde !== null && (
        <div className="panel escaner-app solo-pantalla">
          <p><Smartphone size={22} aria-hidden="true" /> <strong>Lo más rápido es la app de Android:</strong> en la app del escáner tocas <strong>Compartir → repar.mecanic</strong> y el informe llega solo.</p>
          <Link href="/android" className="boton claro">{donde === "android" ? "Instalar la app" : "Instalarla en la tablet"}</Link>
        </div>
      )}

      <section className="panel paso-escaner solo-pantalla">
        <EncabezadoPaso numero={1} titulo="El vehículo" texto="Para guardar el escaneo en su ficha y que el análisis, el 3D y los dibujos sean de ese modelo." />
        {vehiculo ? (
          <div className="fila-botones">
            <strong className="escaner-vehiculo">{textoVehiculo(vehiculo)}{vehiculo.anio ? ` ${vehiculo.anio}` : ""}</strong>
            <button type="button" className="boton texto" onClick={() => setVehiculoId(null)}>Cambiar</button>
          </div>
        ) : (
          <>
            {parecidos.length > 0 && (
              <>
                <p><strong>¿Es alguno de estos?</strong> Coinciden con el informe.</p>
                <div className="filas">
                  {parecidos.map((v) => (
                    <button key={v.id} type="button" className="fila fila-simple" onClick={() => setVehiculoId(v.id)}>
                      <span className="fila-texto"><strong>{textoVehiculo(v)}{v.anio ? ` ${v.anio}` : ""}</strong><span className="suave">Tocar para guardar el escaneo en su ficha</span></span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {lectura?.red && !datos.modelo && (
              <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> El auto no dijo qué modelo es{datos.marca ? ` (solo la marca: ${datos.marca})` : ""}. Elígelo aquí: el análisis, el 3D y los dibujos se ajustan a ese modelo.</p>
            )}
            <p className="suave">Búscalo para guardar el escaneo en su ficha. Si el informe trae el VIN, se reconoce solo. Si no está registrado, se usan la marca y el modelo del informe o lo que escribas abajo.</p>
            <ElegirVehiculo alElegir={(v) => setVehiculoId(v.id)} />
            <ElegirModelo datos={elegido} alCambiar={cambiarElegido} alBorrar={borrarElegido} />
          </>
        )}
        {vinDistinto && <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> El VIN del informe ({lectura?.vehiculo.vin}) no es el de este vehículo. Revisa que sea el informe correcto.</p>}
      </section>

      <section className="panel paso-escaner solo-pantalla">
        <EncabezadoPaso numero={2} titulo="El informe del escáner" texto="Trae el informe en PDF o fotos de la pantalla del escáner, o escribe los códigos. La IA saca los códigos y los datos." />
        <LeerConElm vehiculoId={vehiculoId} combustible={combustibleAuto} soloEnAndroid />
        {!iaLista && <p className="nota">La IA no está disponible ahora. Puedes escribir los códigos o traer el PDF: se sacan los códigos, sin análisis.</p>}
        <div className="fila-botones">
          <label className={`boton subir ${ocupado ? "inactivo" : ""}`}>
            <FileText size={22} aria-hidden="true" /> Informe en PDF
            <input
              type="file" accept="application/pdf,.pdf" disabled={!!ocupado} aria-label="Informe en PDF"
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = "";
                if (archivo) void traer([archivo]);
              }}
            />
          </label>
          <BotonesFoto multiple disabled={!!ocupado || !iaLista} textoCamara="Foto de la pantalla" textoGaleria="Capturas" alElegir={(f) => void traer(f)} />
        </div>
        {ocupado && (
          <p className="cargando escaner-ocupado">
            <LoaderCircle size={22} className="girando" aria-hidden="true" /> {ocupado}
            <button type="button" className="boton texto" onClick={() => { control.current?.abort(); setOcupado(null); }}>Cancelar</button>
          </p>
        )}
        <div className="agregar">
          <label className="campo escaner-escribir">
            <span>O escribe los códigos</span>
            <input value={escrito} onChange={(e) => setEscrito(e.target.value)} onKeyDown={(e) => e.key === "Enter" && agregarEscritos(escrito)} placeholder="Ej.: P0301 P0171" autoCapitalize="characters" />
          </label>
          <Dictar compacto etiqueta="Dictar los códigos" alTexto={(t) => agregarEscritos(t)} />
          <button type="button" className="boton claro" disabled={!escrito.trim()} onClick={() => agregarEscritos(escrito)}>Agregar</button>
        </div>
{donde === "app" && <p className="suave">Lo más rápido: en la app del escáner abre el informe, toca <strong>Compartir</strong> y elige <strong>repar.mecanic</strong>. Se lee, se analiza y se guarda solo.</p>}
      </section>
      </>)}

      {lectura && (
        <header className="solo-papel escaner-portada">
          <h1>Informe de diagnóstico</h1>
          <p><strong>{perfil.nombre_taller || "repar.mecanic"}</strong>{perfil.telefono && ` · ${perfil.telefono}`}{perfil.direccion && ` · ${perfil.direccion}`}</p>
          <p>{fechaHora(new Date().toISOString())} · {[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ") || "Vehículo"}{vehiculo?.placa && ` · Patente ${vehiculo.placa}`}{lectura.vehiculo.vin && ` · VIN ${lectura.vehiculo.vin}`}{datos.km && ` · ${datos.km} km`}</p>
        </header>
      )}
      {!lectura && <VivoContinuo combustible={combustibleAuto} />}
      {lectura && (
        <section className="panel paso-escaner resultado-diagnostico" id="resultado">
          <EncabezadoPaso numero={3} titulo="Resultado del diagnóstico" texto={lectura.red ? `Leído con el ELM327 · ${lectura.red.nombreRed}` : "Según el informe del escáner"} />
          <BloquesResultado bloques={bloques} actual={bloqueVisible} alElegir={(b) => setBloque(b as Bloque)} />

          <div className="bloque-resultado" hidden={bloqueVisible !== "resumen"}>
            <h3 className="solo-papel">Resumen</h3>
            <ResumenDiagnostico lectura={lectura} combustible={combustibleAuto} />
            {!vehiculo && (datos.marca || datos.modelo) && <p className="suave">Vehículo según el informe: {[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ")}{datos.km && ` · ${datos.km} km`}</p>}
            <div className="resumen-atajos solo-pantalla">
              <button type="button" className="atajo-bloque" onClick={() => setBloque("codigos")}>
                <CircleAlert aria-hidden="true" /><span><strong>{lectura.codigos.length ? `${lectura.codigos.length} ${lectura.codigos.length === 1 ? "código" : "códigos"} de falla` : "Sin códigos de falla"}</strong><small>Qué significa cada uno</small></span><ChevronRight aria-hidden="true" />
              </button>
              <button type="button" className="atajo-bloque" onClick={() => setBloque("datos")}>
                <Activity aria-hidden="true" /><span><strong>{vivoPc.activo ? "Datos en vivo" : fueraDatos ? `${fueraDatos} ${fueraDatos === 1 ? "dato" : "datos"} para revisar` : "Datos leídos"}</strong><small>{vivoPc.activo ? "Llegando ahora del ELM327" : "Comparados con lo normal"}</small></span><ChevronRight aria-hidden="true" />
              </button>
              <button type="button" className="atajo-bloque destacado" onClick={() => setBloque("analisis")}>
                <Sparkles aria-hidden="true" /><span><strong>{analisis ? "Análisis listo" : ocupado ? "Analizando…" : "Análisis con IA"}</strong><small>{analisis ? "Causas y qué hacer, paso a paso" : "Causas probables y qué revisar"}</small></span><ChevronRight aria-hidden="true" />
              </button>
            </div>
            {hayAlgo && (
              <div className="fila-botones">
                {!analisis && (
                  <button type="button" className="boton" disabled={!!ocupado || !iaLista} onClick={() => { setBloque("analisis"); void analizar(); }}>
                    <Sparkles size={22} /> Analizar con IA
                  </button>
                )}
                {!guardado && <button type="button" className="boton claro" disabled={!!ocupado} onClick={() => lectura && void guardar(lectura, analisis, vehiculo, null)}>Guardar sin analizar</button>}
                <button type="button" className="boton claro" onClick={informePdf}><FileDown size={22} /> Informe en PDF</button>
              </div>
            )}
            {guardado && orden && (
              <div className="fila-botones">
                <button
                  type="button" className="boton claro" disabled={anotado}
                  onClick={async () => {
                    if (await anotar(orden.id, textoParaNota(lectura, analisis))) {
                      setAnotado(true);
                      avisar(`Anotado en la orden ${orden.numero}.`);
                    }
                  }}
                >
                  {anotado ? "Ya está anotado en la visita" : `Anotar en la visita (orden ${orden.numero})`}
                </button>
              </div>
            )}
          </div>

          <div className="bloque-resultado" hidden={bloqueVisible !== "codigos"}>
            <Lectura parte="codigos" lectura={lectura} combustible={combustibleAuto} alQuitar={analisis ? undefined : quitar} />
          </div>

          <div className="bloque-resultado" hidden={bloqueVisible !== "datos"}>
            <VivoContinuo combustible={combustibleAuto} />
            {vivoEnApp && <VolverAlVivo />}
            <Lectura parte="datos" lectura={lectura} combustible={combustibleAuto} />
            {lectura.parametros.length === 0 && !vivoPc.activo && <p className="nota">Esta lectura no trae datos en vivo. Con el ELM327 conectado se leen y se revisan en tiempo real.</p>}
          </div>

          <div id="r-red" className="bloque-resultado" hidden={bloqueVisible !== "red"}>{lectura.red ? <RedVehiculo red={lectura.red} codigos={lectura.codigos} marca={datos.marca} /> : <TopologiaInforme codigos={lectura.codigos} />}</div>
          {lectura.red && <div id="r-pruebas" className="bloque-resultado" hidden={bloqueVisible !== "pruebas"}><ObdExtra red={lectura.red} vivo={lectura.vivo} appAntigua={appAntigua} /></div>}
          {hay3d && (
            <section id="r-3d" className="bloque-resultado solo-pantalla" hidden={bloqueVisible !== "3d"}>
              <h3>El auto en 3D: dónde está cada falla</h3>
              <Auto3D medidas={medidas} disposicion={analisis?.disposicion} color={colorDe(vehiculo?.color)} marcas={marcas} diesel={/di[eé]sel|petr/i.test(combustibleAuto)} conocido={!!(datos.marca || datos.modelo)} alElegir={setCarroceriaElegida} />
            </section>
          )}

          <div className="bloque-resultado" hidden={bloqueVisible !== "analisis"}>
            {analisis ? (
              <Analisis analisis={analisis} codigos={codigos} guias={guias} para={para} vehiculo={[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ")} comparacion={compararParametros(lectura.parametros, combustibleAuto)} alUbicacion={ubicacionGuardada} />
            ) : (
              <div className="bloque-vacio solo-pantalla">
                {ocupado ? <p className="cargando"><LoaderCircle size={22} className="girando" aria-hidden="true" /> {ocupado}</p> : <p>Todavía no hay análisis. La IA mira los códigos y los datos, y explica las causas probables y qué revisar, paso a paso.</p>}
                {!ocupado && hayAlgo && <button type="button" className="boton" disabled={!iaLista} onClick={() => void analizar()}><Sparkles size={22} /> Analizar con IA</button>}
              </div>
            )}
            {hayAlgo && (
              <AnalizarEnChatgpt
                guardado={guardado} analisis={analisis} alLlegar={llegoDeChatgpt} deshabilitado={!!ocupado}
                vehiculo={[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ")}
                guardar={() => (lectura ? guardar(lectura, analisis, vehiculo, guardadoActual.current) : Promise.resolve(null))}
              />
            )}
            {conHistorial && (
              <div className="fila-botones solo-pantalla">
                <button type="button" className="boton claro" disabled={!!ocupado || !iaLista} onClick={() => void analizar()}>
                  <Sparkles size={22} /> Analizar de nuevo con el historial de este vehículo
                </button>
              </div>
            )}
          </div>
        </section>
      )}


      <div className="solo-pantalla"><Historial escaneos={escaneos} alAbrir={abrir} /></div>
      </>)}
      <AsistenteVivo
        vehiculo={[[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" "), paraFuncion.motor, vehiculo ? vehiculo.transmision ?? "" : elegido.transmision, vehiculo ? vehiculo.tipo : elegido.tipo].filter(Boolean).join(" · ")}
        combustible={combustibleAuto} codigos={lectura?.codigos ?? []} parametros={lectura?.parametros ?? []} grabacion={lectura?.vivo}
      />
    </div>
    </CarroceriaDibujo.Provider>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando el escáner…</p>}>
      <Contenido />
    </Suspense>
  );
}
