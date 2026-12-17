"use client";

import { Bluetooth, CircuitBoard, FileDown, FileText, Lightbulb, LoaderCircle, ScanLine, Search, Smartphone, Sparkles, Trash2, TriangleAlert, Wrench, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { BuscarCodigo } from "@/componentes/BuscarCodigo";
import { Dictar } from "@/componentes/Dictar";
import { FilaGuia } from "@/componentes/Guias";
import { Pestanas, Titulo } from "@/componentes/Piezas";
import { Busquedas } from "@/componentes/Busquedas";
import { CarroceriaDibujo } from "@/componentes/DiagramaZona";
import { PasosDiagnostico } from "@/componentes/PasosDiagnostico";
import { ProbarThinkDiag } from "@/componentes/ProbarThinkDiag";
import { LeerConElm, RedVehiculo } from "@/componentes/RedVehiculo";
import { FuncionesEspeciales } from "@/componentes/FuncionesEspeciales";
import { leerResultadoElm, resultadoEnDireccion } from "@/lib/obd";
import { colorDe, marcasDe, medidasDe, type Carroceria } from "@/lib/auto3d";

// El 3D se baja solo cuando hay algo que mostrar (la librería pesa).
const Auto3D = dynamic(() => import("@/componentes/Auto3D"), { ssr: false, loading: () => <p className="suave">Cargando el auto en 3D…</p> });
import { BotonesFoto } from "@/componentes/TomarFoto";
import { UbicacionPieza, type ParaVehiculo } from "@/componentes/UbicacionPieza";
import { useDondeEstoy } from "@/lib/android";
import { analizarConIA, leerCapturaConIA, leerInformeConIA, motivoSinApoyo, SinApoyo, useApoyo } from "@/lib/apoyo";
import { buscar, ordenActiva } from "@/lib/busqueda";
import { textoVehiculo } from "@/lib/citas";
import { explicarCodigo, leerCodigos } from "@/lib/codigos";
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
import type { Escaneo, Guia, Vehiculo } from "@/lib/tipos";

/** Lo que dice la base de códigos, para la IA. */
function baseDe(codigo: string): string {
  const info = explicarCodigo(codigoBase(codigo));
  const subtipo = textoSubtipo(codigo);
  const marca = info.generico ? "" : "Código propio del fabricante: su significado es el que da el escáner para esta marca.";
  const base = info.familia
    ? `${info.titulo ?? info.sistema}. Causas comunes: ${info.familia.causas.join("; ")}. Revisar: ${info.familia.revisar.join("; ")}.`
    : info.titulo ?? "";
  // El subtipo va primero: si no, se cortaría al final.
  return [subtipo, marca, base].filter(Boolean).join(" ").slice(0, 600);
}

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

function Lectura({ lectura, combustible, alQuitar }: { lectura: LecturaEscaner; combustible: string; alQuitar?: (codigo: string) => void }) {
  const revisiones = useMemo(() => revisarParametros(lectura.parametros), [lectura.parametros]);
  const comparacion = useMemo(() => compararParametros(lectura.parametros, combustible), [lectura.parametros, combustible]);
  const fuera = comparacion.filter((c) => c.estado === "revisar").length;
  return (
    <>
      <section>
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
      </section>

      {revisiones.length > 0 && (
        <section>
          <h3>Datos que llaman la atención</h3>
          {revisiones.map((r) => <p key={r.nombre} className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> <span><strong>{r.nombre}: {r.valor}.</strong> {r.aviso}</span></p>)}
        </section>
      )}

      {comparacion.length > 0 && (
        <section>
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

      {lectura.parametros.length > 0 && (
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
    <article className="panel escaner-analisis">
      <h2><Sparkles size={24} aria-hidden="true" /> Análisis</h2>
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
function datosDe(v: Vehiculo | null, l: LecturaEscaner | null) {
  return v
    ? { marca: v.marca, modelo: v.modelo, anio: v.anio ? String(v.anio) : "", km: v.km ? String(v.km) : "" }
    : { marca: l?.vehiculo.marca ?? "", modelo: l?.vehiculo.modelo ?? "", anio: l?.vehiculo.anio ?? "", km: l?.vehiculo.km ?? "" };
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
  { valor: "escanear", texto: "Analizar un informe", Icono: ScanLine },
  { valor: "codigos", texto: "Buscar un código", Icono: CircuitBoard },
  { valor: "conectar", texto: "Conectar directo", Icono: Bluetooth },
  { valor: "funciones", texto: "Funciones especiales", Icono: Wrench },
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
  const [vehiculoEscrito, setVehiculoEscrito] = useState("");
  const iaLista = useApoyo((s) => s.disponible === true && s.activa);
  const iaConsultada = useApoyo((s) => s.disponible !== null);

  const [vehiculoId, setVehiculoId] = useState<string | null>(pedido);
  useEffect(() => {
    if (pedido) setVehiculoId(pedido);
  }, [pedido]);
  const vehiculo = vehiculos.find((v) => v.id === vehiculoId) ?? null;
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

  const datos = datosDe(vehiculo, lectura);
  const [carroceriaElegida, setCarroceriaElegida] = useState<Carroceria | null>(null);
  const medidas = useMemo(
    () => medidasDe({ marca: datos.marca, modelo: datos.modelo, anio: datos.anio, tipo: vehiculo?.tipo, version: vehiculo?.version }),
    [datos.marca, datos.modelo, datos.anio, vehiculo?.tipo, vehiculo?.version],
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

  const nuevo = () => {
    control.current?.abort();
    setLectura(null);
    setCarroceriaElegida(null);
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
    const d = datosDe(v, l);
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
    const d = datosDe(v, l);
    const s = useTaller.getState();
    const revisiones = revisarParametros(l.parametros).map((r) => `${r.nombre}: ${r.valor}. ${r.aviso}`);
    const ubicaciones = ubicacionesPara(v, d, s.guias);
    const respuesta = await analizarConIA({
      vehiculo: { ...d, motor: v?.motor ?? "", combustible: v?.combustible ?? "" },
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

  const recibirElm = (datos: string) => {
    history.replaceState(null, "", window.location.pathname + window.location.search);
    const pedidoAhora = new URLSearchParams(window.location.search).get("vehiculo");
    const v = useTaller.getState().vehiculos.find((x) => x.id === pedidoAhora) ?? null;
    if (v) setVehiculoId(v.id);
    const r = leerResultadoElm(datos, v?.marca ?? "");
    if (!r) {
      avisar("No se entendió lo que mandó el ELM327. Vuelve a leer el auto.", { error: true });
      return;
    }
    if (r.sinRespuesta) {
      avisar("El auto no contestó. Revisa que el contacto esté puesto y que el ELM327 esté bien enchufado.", { error: true });
      return;
    }
    control.current?.abort();
    const l: LecturaEscaner = { ...r.lectura, red: r.red };
    lecturaActual.current = l;
    setLectura(l);
    setAnalisis(null);
    setGuardado(null);
    setAnotado(false);
    avisar(`Leído: ${l.codigos.length} ${l.codigos.length === 1 ? "código" : "códigos"} en ${r.red.modulos.length} ${r.red.modulos.length === 1 ? "módulo" : "módulos"}.`);
    void conIA(async (signal) => {
      const veh = reconocer(l, v);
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

  // Para las funciones especiales: el vehículo elegido o el que se escribió («Toyota Yaris 2012»).
  const paraFuncion = useMemo(() => {
    if (vehiculo) return { marca: vehiculo.marca, modelo: vehiculo.modelo, anio: vehiculo.anio ? String(vehiculo.anio) : "", motor: vehiculo.motor ?? "", combustible: vehiculo.combustible ?? "" };
    const anio = vehiculoEscrito.match(/\b(19[5-9]\d|20\d{2})\b/)?.[1] ?? "";
    const [marca = "", ...resto] = vehiculoEscrito.replace(anio, " ").trim().split(/\s+/);
    return { marca: marca.slice(0, 40), modelo: resto.join(" ").slice(0, 60), anio, motor: "", combustible: "" };
  }, [vehiculo, vehiculoEscrito]);
  // La silueta de los dibujos: la del vehículo del escaneo, o la del que se escribió para las funciones especiales.
  const carroceriaDibujo = carroceriaElegida
    ?? (vehiculo || datos.marca || datos.modelo ? medidas.carroceria : medidasDe({ marca: paraFuncion.marca, modelo: paraFuncion.modelo, anio: paraFuncion.anio }).carroceria);

  const hayAlgo = !!lectura && (lectura.codigos.length > 0 || lectura.parametros.length > 0);

  return (
    <CarroceriaDibujo.Provider value={carroceriaDibujo}>
    <div className="escaner-pagina">
      <Titulo acciones={lectura && ver === "escanear" ? <button type="button" className="boton claro" onClick={nuevo}>Empezar otro</button> : undefined}>Escáner y códigos</Titulo>
      <div className="solo-pantalla"><Pestanas nombre="Qué hacer" opciones={PESTANAS} actual={ver} alElegir={cambiarVer} /></div>

      {ver === "codigos" && <BuscarCodigo pedido={codigoPedido} />}

      {ver === "funciones" && (
        <>
          <section className="panel">
            <h2>El vehículo</h2>
            {vehiculo ? (
              <div className="fila-botones">
                <strong className="escaner-vehiculo">{textoVehiculo(vehiculo)}{vehiculo.anio ? ` ${vehiculo.anio}` : ""}</strong>
                <button type="button" className="boton texto" onClick={() => setVehiculoId(null)}>Cambiar</button>
              </div>
            ) : (
              <>
                <ElegirVehiculo alElegir={(v) => setVehiculoId(v.id)} />
                <label className="campo">
                  <span>O escribe marca, modelo y año</span>
                  <input value={vehiculoEscrito} onChange={(e) => setVehiculoEscrito(e.target.value)} placeholder="Ej.: Toyota Yaris 2012" />
                </label>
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
          <p>Para leer el auto sin la app del escáner, conectando la tablet directo al conector OBD2 por Bluetooth.</p>
          <p className="nota">El ThinkDiag no acepta conexión directa (ya se probó): con él, usa su app y trae aquí el informe. La conexión directa es con un adaptador ELM327, desde la app de Android.</p>
          <section className="panel"><h2>Con un adaptador ELM327 (Bluetooth)</h2><LeerConElm vehiculoId={vehiculoId} /></section>
          <details className="panel"><summary>Probar otro equipo Bluetooth</summary><ProbarThinkDiag /></details>
        </>
      )}

      {ver === "escanear" && (<>
      <p className="solo-pantalla">Haz el diagnóstico con el escáner en su app. Después trae aquí el informe en PDF o fotos de la pantalla: la IA lee los códigos y los datos, y te dice qué revisar.</p>
      {donde !== "app" && donde !== null && (
        <div className="panel escaner-app solo-pantalla">
          <p><Smartphone size={22} aria-hidden="true" /> <strong>Lo más rápido es la app de Android:</strong> en la app del escáner tocas <strong>Compartir → repar.mecanic</strong> y el informe llega solo.</p>
          <Link href="/android" className="boton claro">{donde === "android" ? "Instalar la app" : "Instalarla en la tablet"}</Link>
        </div>
      )}

      <section className="panel solo-pantalla">
        <h2>1. El vehículo</h2>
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
            <p className="suave">Búscalo para guardar el escaneo en su ficha. Si el informe trae el VIN, se reconoce solo. Si no está registrado, se usan la marca y el modelo del informe.</p>
            <ElegirVehiculo alElegir={(v) => setVehiculoId(v.id)} />
          </>
        )}
        {vinDistinto && <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> El VIN del informe ({lectura?.vehiculo.vin}) no es el de este vehículo. Revisa que sea el informe correcto.</p>}
      </section>

      <section className="panel solo-pantalla">
        <h2>2. El informe del escáner</h2>
        <LeerConElm vehiculoId={vehiculoId} soloEnAndroid />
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

      {lectura && (
        <header className="solo-papel escaner-portada">
          <h1>Informe de diagnóstico</h1>
          <p><strong>{perfil.nombre_taller || "repar.mecanic"}</strong>{perfil.telefono && ` · ${perfil.telefono}`}{perfil.direccion && ` · ${perfil.direccion}`}</p>
          <p>{fechaHora(new Date().toISOString())} · {[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ") || "Vehículo"}{vehiculo?.placa && ` · Patente ${vehiculo.placa}`}{lectura.vehiculo.vin && ` · VIN ${lectura.vehiculo.vin}`}{datos.km && ` · ${datos.km} km`}</p>
        </header>
      )}
      {lectura && (
        <section className="panel">
          <h2>3. Lo que se leyó</h2>
          {lectura.red && <RedVehiculo red={lectura.red} codigos={lectura.codigos} />}
          {(lectura.codigos.length > 0 || marcas.length > 0) && (
            <section className="solo-pantalla">
              <h3>El auto en 3D: dónde está cada falla</h3>
              <Auto3D medidas={medidas} disposicion={analisis?.disposicion} color={colorDe(vehiculo?.color)} marcas={marcas} diesel={/di[eé]sel|petr/i.test(vehiculo?.combustible ?? "")} conocido={!!(datos.marca || datos.modelo)} alElegir={setCarroceriaElegida} />
            </section>
          )}
          {!vehiculo && (datos.marca || datos.modelo) && <p className="suave">Vehículo según el informe: {[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ")}{datos.km && ` · ${datos.km} km`}</p>}
          <Lectura lectura={lectura} combustible={vehiculo?.combustible ?? ""} alQuitar={analisis ? undefined : quitar} />
          {hayAlgo && (
            <div className="fila-botones">
              {!analisis && (
                <button type="button" className="boton" disabled={!!ocupado || !iaLista} onClick={() => void analizar()}>
                  <Sparkles size={22} /> Analizar con IA
                </button>
              )}
              {!guardado && <button type="button" className="boton claro" disabled={!!ocupado} onClick={() => lectura && void guardar(lectura, analisis, vehiculo, null)}>Guardar sin analizar</button>}
              <button type="button" className="boton claro" onClick={informePdf}><FileDown size={22} /> Informe en PDF</button>
            </div>
          )}
        </section>
      )}

      {conHistorial && (
        <div className="fila-botones">
          <button type="button" className="boton" disabled={!!ocupado || !iaLista} onClick={() => void analizar()}>
            <Sparkles size={22} /> Analizar de nuevo con el historial de este vehículo
          </button>
        </div>
      )}

      {analisis && lectura && <Analisis analisis={analisis} codigos={codigos} guias={guias} para={para} vehiculo={[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ")} comparacion={compararParametros(lectura.parametros, vehiculo?.combustible ?? "")} alUbicacion={ubicacionGuardada} />}

      {lectura && guardado && orden && (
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

      <div className="solo-pantalla"><Historial escaneos={escaneos} alAbrir={abrir} /></div>
      </>)}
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
