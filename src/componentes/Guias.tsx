"use client";

import { BookOpenText, Check, Image as Imagen, MapPin, Video, ChevronRight, FileText, Clock, Copy, MessageCircle, Package, Pencil, Pin, PinOff, Plus, Square, Trash2, TriangleAlert, Volume2, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  agregarPasos, esGeneral, guiasPara, leerAnio, lecturaDeGuia, MAX_DATOS, MAX_FOTOS_GUIA, MAX_PASOS, paraQuien, pasosDe, pasosDictados, textoDeGuia, textoTiempo,
  sitioSeguro,
} from "@/lib/guias";
import { cargarIndice, cargarMarca } from "@/lib/sii";
import { actualizar, borrarGuia, guardarGuia, MAX_PDF_MB, soltarFotosGuia, subirFotoGuia, subirPdfGuia, useTaller, type GuiaNueva } from "@/lib/store";
import { soloDigitos } from "@/lib/texto";
import {
  CATEGORIAS_GUIA, NOMBRE_CATEGORIA_GUIA, NOMBRE_TIPO, TIPOS_VEHICULO,
  type ArchivoGuia, type CategoriaGuia, type DatoGuia, type Guia, type TipoVehiculo, type Vehiculo,
} from "@/lib/tipos";
import { hablar, type Habla } from "@/lib/voz";
import { Combo } from "./Combo";
import { Dictar } from "./Dictar";
import { useArchivo } from "./Medios";
import { BotonesFoto } from "./TomarFoto";
import { medidasDe } from "@/lib/auto3d";
import { CarroceriaDibujo, DiagramaPieza, DiagramaZona } from "./DiagramaZona";
import { PIEZAS, piezaEnTexto } from "@/lib/dibujo";
import { NOMBRE_ZONA, ZONAS, type Zona } from "@/lib/zonas";

const OPCIONES_ZONA = [{ valor: "", texto: "Sin zona" }, ...ZONAS.map((z) => ({ valor: z, texto: NOMBRE_ZONA[z] }))];

export const OPCIONES_CATEGORIA = CATEGORIAS_GUIA.map((c) => ({ valor: c, texto: NOMBRE_CATEGORIA_GUIA[c] }));
const OPCIONES_TIPO = [{ valor: "", texto: "Cualquiera" }, ...TIPOS_VEHICULO.map((t) => ({ valor: t, texto: NOMBRE_TIPO[t] }))];
/** Nombres frecuentes para los datos. Se puede escribir otro. */
const NOMBRES_DATO = ["Torque", "Aceite", "Capacidad", "Refrigerante", "Líquido de frenos", "Medida", "Presión", "Holgura", "Código de falla", "Bujías", "Correa", "Fusible"];

export const enlaceGuia = (id: string) => `/guias?id=${id}`;

// --- Lista ---

export function FilaGuia({ guia: g }: { guia: Guia }) {
  const categoria = g.categoria ? NOMBRE_CATEGORIA_GUIA[g.categoria] : null;
  return (
    <Link href={enlaceGuia(g.id)} className="fila fila-simple">
      <span className={`mas-icono ${esGeneral(g) ? "verde" : ""}`}><BookOpenText aria-hidden="true" /></span>
      <span className="fila-texto">
        <strong>{g.fijada && <Pin size={16} className="fijada" aria-label="Fijada" />} {g.titulo}</strong>
        <span className="suave">{[paraQuien(g), categoria].filter(Boolean).join(" · ")}</span>
      </span>
      <ChevronRight size={26} aria-hidden="true" />
    </Link>
  );
}

/** En la ficha: las guías que sirven para este vehículo. */
export function GuiasDelVehiculo({ vehiculo }: { vehiculo: Vehiculo }) {
  const todas = useTaller((s) => s.guias);
  const suyas = useMemo(() => guiasPara(vehiculo, todas), [vehiculo, todas]);
  const nueva = `/guias?nueva=1&${new URLSearchParams({ marca: vehiculo.marca, modelo: vehiculo.modelo, anio: vehiculo.anio?.toString() ?? "" })}`;
  return (
    <details className="panel" open={suyas.length > 0}>
      <summary>Guías de reparación ({suyas.length})</summary>
      {suyas.length > 0 ? (
        <div className="filas">{suyas.map((g) => <FilaGuia key={g.id} guia={g} />)}</div>
      ) : (
        <p className="suave">No tienes guías para este vehículo. Las guías para todos los vehículos están en Guías.</p>
      )}
      <div className="fila-botones">
        <Link href={nueva} className="boton claro"><Plus size={20} /> Escribir una guía para este vehículo</Link>
        <Link href="/guias" className="boton texto">Ver todas las guías</Link>
      </div>
    </details>
  );
}

// --- Ver una guía ---

export function FotoGuia({ ruta, numero, alQuitar }: { ruta: string; numero: number; alQuitar?: () => void }) {
  const { url, fallo, alFallar } = useArchivo(ruta);
  return (
    <div className="foto-ficha">
      <figure className="foto">
        {url && !fallo ? (
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir la foto ${numero} en grande`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Foto ${numero} de la guía`} onError={alFallar} />
          </a>
        ) : <span>{fallo ? "No disponible" : "Cargando…"}</span>}
      </figure>
      {alQuitar && <button type="button" className="boton texto" onClick={alQuitar}><X size={20} /> Quitar foto</button>}
    </div>
  );
}

/** Abre el PDF en otra pestaña, donde el navegador lo muestra. */
function PdfGuia({ archivo, alQuitar }: { archivo: ArchivoGuia; alQuitar?: () => void }) {
  const { url, fallo } = useArchivo(archivo.ruta);
  return (
    <li className="pdf-guia">
      <FileText size={26} aria-hidden="true" />
      <span className="fila-texto"><strong>{archivo.nombre}</strong>{fallo && <span className="suave">No disponible</span>}</span>
      {url && !fallo ? <a className="boton claro" href={url} target="_blank" rel="noopener noreferrer">Abrir</a> : !fallo && <span className="suave">Cargando…</span>}
      {alQuitar && <button type="button" className="boton texto" aria-label={`Quitar ${archivo.nombre}`} onClick={alQuitar}><X size={20} /> Quitar</button>}
    </li>
  );
}

/** Lee la guía en voz alta, para seguirla con las manos ocupadas. */
function LeerGuia({ guia }: { guia: Guia }) {
  const [habla, setHabla] = useState<Habla | null>(null);
  useEffect(() => () => habla?.detener(), [habla]);
  if (habla) {
    return <button type="button" className="boton" onClick={() => { habla.detener(); setHabla(null); }}><Square size={20} /> Dejar de leer</button>;
  }
  return (
    <button
      type="button" className="boton claro"
      onClick={() => {
        const nueva = hablar(lecturaDeGuia(guia));
        setHabla(nueva);
        void nueva.fin.finally(() => setHabla((h) => (h === nueva ? null : h)));
      }}
    >
      <Volume2 size={20} /> Leer en voz alta
    </button>
  );
}

export function VerGuia({ guia: g, alEditar, alCopiar, alBorrar }: { guia: Guia; alEditar: () => void; alCopiar: () => void; alBorrar: () => void }) {
  const pasos = useMemo(() => pasosDe(g.pasos), [g.pasos]);
  // Lo que se va terminando. No se guarda: es para el trabajo de hoy.
  const [hechos, setHechos] = useState<Set<number>>(new Set());
  useEffect(() => setHechos(new Set()), [g.id]);
  const numerados = pasos.filter((p) => !p.aviso).length;
  // La pieza que nombra cada paso, para mostrar dónde está. Si varios pasos nombran la misma, el dibujo va solo en el primero.
  const piezas = useMemo(() => {
    const vistas = new Set<string>();
    return pasos.map((p) => {
      // «Antes:» y «Comprobar:» son condiciones, no lugares.
      const id = p.aviso || /^(?:antes|comprobar)\s*:/i.test(p.texto) ? null : piezaEnTexto(p.texto);
      if (!id || vistas.has(id)) return null;
      vistas.add(id);
      return id;
    });
  }, [pasos]);
  const [dibujos, setDibujos] = useState<Set<number>>(new Set());
  const verDibujo = (i: number) => setDibujos((d) => {
    const nuevo = new Set(d);
    if (nuevo.has(i)) nuevo.delete(i);
    else nuevo.add(i);
    return nuevo;
  });
  const vehiculoGuia = [g.marca, g.modelo].filter(Boolean).join(" ");
  const consulta = encodeURIComponent([vehiculoGuia, g.titulo.replace(/\(.*?\)/g, "")].filter(Boolean).join(" "));
  const cambiar = (i: number) => setHechos((h) => {
    const nuevo = new Set(h);
    if (nuevo.has(i)) nuevo.delete(i);
    else nuevo.add(i);
    return nuevo;
  });

  const carroceria = medidasDe({ marca: g.marca ?? "", modelo: g.modelo ?? "", anio: g.anio_desde ?? "", tipo: g.tipo ?? undefined }).carroceria;

  return (
    <CarroceriaDibujo.Provider value={carroceria}>
    <article className="guia">
      <header className="guia-cabecera">
        <h1>{g.titulo}</h1>
        <p className="insignias">
          <span className={`insignia ${esGeneral(g) ? "estado-terminado" : ""}`}>{paraQuien(g)}</span>
          {g.categoria && <span className="insignia">{NOMBRE_CATEGORIA_GUIA[g.categoria]}</span>}
          {g.tiempo_min && <span className="insignia"><Clock size={14} aria-hidden="true" /> {textoTiempo(g.tiempo_min)}</span>}
        </p>
      </header>

      <div className="fila-botones">
        <LeerGuia guia={g} />
        <button type="button" className="boton claro" onClick={alEditar}><Pencil size={20} /> Editar</button>
        <button type="button" className="boton claro" aria-pressed={g.fijada} onClick={() => void actualizar("guias", g.id, { fijada: !g.fijada })}>
          {g.fijada ? <><PinOff size={20} /> Desfijar</> : <><Pin size={20} /> Fijar arriba</>}
        </button>
      </div>

      {g.zona && (
        <section className="panel">
          <h2>Dónde está</h2>
          <DiagramaZona zona={g.zona} />
        </section>
      )}

      {g.datos.length > 0 && (
        <section className="panel">
          <h2>Datos</h2>
          <dl className="datos-guia">{g.datos.map((d, i) => <div key={i}><dt>{d.nombre}</dt><dd>{d.valor}</dd>{d.fuente && <dd className="dato-fuente"><a href={d.fuente} target="_blank" rel="noopener noreferrer nofollow">Fuente: {sitioSeguro(d.fuente) || "página"}</a></dd>}</div>)}</dl>
        </section>
      )}

      {(g.repuestos || g.herramientas) && (
        <section className="panel">
          {g.repuestos && <p className="con-icono"><Package size={22} aria-hidden="true" /><span><strong>Repuestos:</strong> {g.repuestos}</span></p>}
          {g.herramientas && <p className="con-icono"><Wrench size={22} aria-hidden="true" /><span><strong>Herramientas:</strong> {g.herramientas}</span></p>}
        </section>
      )}

      <section className="panel">
        <div className="titulo">
          <h2>Pasos</h2>
          {numerados > 0 && <span className={hechos.size ? "progreso-pasos" : "suave"}>{hechos.size ? `${hechos.size} de ${numerados} hechos` : "Toca cada paso al terminarlo"}</span>}
        </div>
        {pasos.length === 0 ? (
          <p className="suave">Esta guía todavía no tiene pasos. Toca «Editar» para escribirlos o dictarlos.</p>
        ) : (
          <ol className="pasos">
            {pasos.map((p, i) => (
              <li key={i}>
                {p.aviso ? (
                  <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> {p.texto}</p>
                ) : (
                  <>
                    <button type="button" className="paso" aria-pressed={hechos.has(i)} onClick={() => cambiar(i)}>
                      <span className="paso-numero" aria-hidden="true">{p.numero}</span>
                      <span className="paso-texto">{p.texto}</span>
                    </button>
                    {piezas[i] && (
                      <button type="button" className="boton texto paso-donde" aria-expanded={dibujos.has(i)} onClick={() => verDibujo(i)}>
                        <MapPin size={18} aria-hidden="true" /> {dibujos.has(i) ? "Ocultar el dibujo" : `Ver dónde está: ${PIEZAS[piezas[i]!].corto}`}
                      </button>
                    )}
                    {piezas[i] && dibujos.has(i) && <DiagramaPieza componente={piezas[i]} compacto />}
                  </>
                )}
              </li>
            ))}
          </ol>
        )}
        {hechos.size > 0 && <button type="button" className="boton texto" onClick={() => setHechos(new Set())}>Desmarcar todos</button>}
        {pasos.length > 0 && (
          <div className="fila-botones guia-buscar">
            <a className="boton claro" href={`https://www.youtube.com/results?search_query=${consulta}`} target="_blank" rel="noopener noreferrer"><Video size={20} /> Videos de este trabajo</a>
            <a className="boton claro" href={`https://www.google.com/search?tbm=isch&q=${consulta}`} target="_blank" rel="noopener noreferrer"><Imagen size={20} /> Fotos y diagramas</a>
          </div>
        )}
      </section>

      {g.archivos.length > 0 && (
        <section className="panel">
          <h2>Manuales y diagramas</h2>
          <ul className="pdfs-guia">{g.archivos.map((a) => <PdfGuia key={a.ruta} archivo={a} />)}</ul>
        </section>
      )}

      {g.fotos.length > 0 && (
        <section className="panel">
          <h2>Fotos</h2>
          <div className="fotos">{g.fotos.map((r, i) => <FotoGuia key={r} ruta={r} numero={i + 1} />)}</div>
        </section>
      )}

      <div className="fila-botones">
        <a className="boton whatsapp suelto" href={`https://wa.me/?text=${encodeURIComponent(textoDeGuia(g))}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={20} /> Enviar por WhatsApp
        </a>
        <button type="button" className="boton claro" onClick={alCopiar}><Copy size={20} /> Copiar para otro vehículo</button>
        <button type="button" className="boton peligro" onClick={alBorrar}><Trash2 size={20} /> Eliminar</button>
      </div>
      <p className="suave">{g.editado_en ? "Editada" : "Creada"} el {new Date(g.editado_en ?? g.creado_en).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}.</p>
    </article>
    </CarroceriaDibujo.Provider>
  );
}

// --- Escribir o editar ---

export interface Borrador {
  titulo: string;
  categoria: CategoriaGuia | "";
  marca: string;
  modelo: string;
  anio_desde: string;
  anio_hasta: string;
  tipo: TipoVehiculo | "";
  motor: string;
  pasos: string;
  datos: DatoGuia[];
  repuestos: string;
  herramientas: string;
  tiempo: string;
  fotos: string[];
  archivos: ArchivoGuia[];
  zona: Zona | "";
  fijada: boolean;
}

export const BORRADOR_VACIO: Borrador = {
  titulo: "", categoria: "", marca: "", modelo: "", anio_desde: "", anio_hasta: "", tipo: "", motor: "", pasos: "", datos: [], repuestos: "", herramientas: "", tiempo: "", fotos: [], archivos: [], zona: "", fijada: false,
};

export function borradorDe(g: Guia): Borrador {
  return {
    titulo: g.titulo, categoria: g.categoria ?? "", marca: g.marca ?? "", modelo: g.modelo ?? "",
    anio_desde: g.anio_desde?.toString() ?? "", anio_hasta: g.anio_hasta?.toString() ?? "", tipo: g.tipo ?? "", motor: g.motor ?? "",
    pasos: g.pasos, datos: g.datos.map((d) => ({ ...d })), repuestos: g.repuestos ?? "", herramientas: g.herramientas ?? "",
    tiempo: g.tiempo_min?.toString() ?? "", fotos: [...g.fotos], archivos: g.archivos.map((a) => ({ ...a })), zona: g.zona ?? "", fijada: g.fijada,
  };
}

const SIN_VEHICULO: Partial<Borrador> = { marca: "", modelo: "", anio_desde: "", anio_hasta: "", tipo: "", motor: "" };
const tieneVehiculo = (b: Borrador) => Boolean(b.marca.trim() || b.modelo.trim() || b.tipo || b.anio_desde.trim() || b.anio_hasta.trim() || b.motor.trim());

const MAX_PDFS = 10;

const textoONull = (t: string, max: number) => t.trim().slice(0, max) || null;

/** Lo que se guarda. Devuelve un error para mostrar si falta algo. */
export function guiaDeBorrador(b: Borrador): GuiaNueva | string {
  if (!b.titulo.trim()) return "Escribe un título para la guía.";
  let desde = leerAnio(b.anio_desde);
  let hasta = leerAnio(b.anio_hasta);
  if ((b.anio_desde.trim() && !desde) || (b.anio_hasta.trim() && !hasta)) return "Revisa los años: escribe el año completo, por ejemplo 2015.";
  if (desde && hasta && desde > hasta) [desde, hasta] = [hasta, desde];
  const minutos = soloDigitos(b.tiempo) ? Number(soloDigitos(b.tiempo)) : null;
  if (minutos !== null && (minutos < 1 || minutos > 10_000)) return "Revisa el tiempo: escríbelo en minutos, por ejemplo 90.";
  return {
    titulo: b.titulo.trim().slice(0, 160),
    categoria: b.categoria || null,
    marca: textoONull(b.marca, 60),
    // Sin marca, el modelo no dice nada.
    modelo: b.marca.trim() ? textoONull(b.modelo, 80) : null,
    anio_desde: desde,
    anio_hasta: hasta,
    tipo: b.tipo || null,
    motor: textoONull(b.motor, 60),
    pasos: b.pasos.split(/\r?\n/).map((l) => l.trimEnd()).join("\n").trim().slice(0, MAX_PASOS),
    datos: b.datos
      .map((d) => ({ nombre: d.nombre.trim().slice(0, 60), valor: d.valor.trim().slice(0, 200), fuente: d.fuente }))
      .filter((d) => d.nombre || d.valor)
      .map((d) => ({ nombre: d.nombre || "Dato", valor: d.valor, ...(d.fuente ? { fuente: d.fuente } : {}) }))
      .slice(0, MAX_DATOS),
    repuestos: textoONull(b.repuestos, 2000),
    herramientas: textoONull(b.herramientas, 2000),
    tiempo_min: minutos,
    fotos: b.fotos.slice(0, MAX_FOTOS_GUIA),
    archivos: b.archivos.slice(0, MAX_PDFS),
    // La zona solo tiene sentido en una ubicación de pieza.
    zona: b.categoria === "ubicacion" ? b.zona || null : null,
    fijada: b.fijada,
  };
}

/** Marcas y modelos de la nómina del SII. También se puede escribir uno que no esté. */
function useCatalogo(marca: string) {
  const [marcas, setMarcas] = useState<string[]>([]);
  const [modelos, setModelos] = useState<string[]>([]);
  useEffect(() => {
    let vigente = true;
    cargarIndice().then((i) => vigente && setMarcas(i.marcas.map(([nombre]) => nombre)), () => {});
    return () => {
      vigente = false;
    };
  }, []);
  useEffect(() => {
    let vigente = true;
    setModelos([]);
    if (marca.trim()) cargarMarca(marca).then((m) => vigente && setModelos(m.map((x) => x.nombre)), () => {});
    return () => {
      vigente = false;
    };
  }, [marca]);
  return { marcas, modelos };
}

export function EditorGuia({ guia, inicial, alTerminar }: {
  /** La guía que se edita. Sin ella, se crea una nueva. */
  guia?: Guia;
  inicial?: Partial<Borrador>;
  alTerminar: (id: string | null) => void;
}) {
  const [b, setB] = useState<Borrador>(() => (guia ? borradorDe(guia) : { ...BORRADOR_VACIO, ...inicial }));
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  const { marcas, modelos } = useCatalogo(b.marca);
  const cambiar = (c: Partial<Borrador>) => setB((x) => ({ ...x, ...c }));

  // Las fotos subidas que no quedan en la guía se borran al salir sin guardar.
  const subidas = useRef<string[]>([]);
  const guardada = useRef(false);
  useEffect(() => () => {
    if (!guardada.current && subidas.current.length) soltarFotosGuia(subidas.current);
  }, []);

  const conVehiculo = tieneVehiculo(b);
  // Empieza en «Todos los vehículos», salvo que la guía ya tenga uno o se abra desde la ficha de un vehículo.
  const [paraUno, setParaUno] = useState(() => tieneVehiculo(b));
  // Si se vuelve a «Todos», lo escrito se recuerda por si se arrepiente.
  const vehiculoEscrito = useRef<Partial<Borrador>>({});
  const elegirVehiculo = (uno: boolean) => {
    if (uno === paraUno) return;
    if (uno) cambiar(vehiculoEscrito.current);
    else {
      vehiculoEscrito.current = { marca: b.marca, modelo: b.modelo, anio_desde: b.anio_desde, anio_hasta: b.anio_hasta, tipo: b.tipo, motor: b.motor };
      cambiar(SIN_VEHICULO);
    }
    setParaUno(uno);
  };
  const cambiarDato = (i: number, c: Partial<DatoGuia>) => cambiar({ datos: b.datos.map((d, j) => (j === i ? { ...d, ...c } : d)) });

  async function guardar() {
    const lista = guiaDeBorrador(b);
    if (typeof lista === "string") {
      setError(lista);
      return;
    }
    setError("");
    setGuardando(true);
    const id = await guardarGuia(lista, guia?.id);
    setGuardando(false);
    if (!id) return;
    guardada.current = true;
    // Las fotos que se quitaron de la guía ya no se usan.
    const quedan = new Set([...lista.fotos, ...lista.archivos.map((a) => a.ruta)]);
    const antes = [...(guia?.fotos ?? []), ...(guia?.archivos ?? []).map((a) => a.ruta)];
    const quitadas = antes.filter((r) => !quedan.has(r));
    const sinUsar = subidas.current.filter((r) => !quedan.has(r));
    if (quitadas.length || sinUsar.length) soltarFotosGuia([...quitadas, ...sinUsar]);
    alTerminar(id);
  }

  return (
    <form className="formulario guia-editor" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
      <h1>{guia ? "Editar guía" : "Nueva guía"}</h1>

      <section className="panel">
        <div className="agregar">
          <label className="campo">
            <span>¿Qué trabajo es?</span>
            <input value={b.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} maxLength={160} placeholder="Ej.: Cambio de embrague" required />
          </label>
          <Dictar compacto etiqueta="Dictar el título" alTexto={(t) => cambiar({ titulo: t.replace(/[.!?]+$/, "").trim() })} />
        </div>
        <div className="rejilla">
          <Combo etiqueta="Categoría (opcional)" estricto valor={b.categoria} opciones={[{ valor: "", texto: "Sin categoría" }, ...OPCIONES_CATEGORIA]} alCambiar={(c) => cambiar({ categoria: c as CategoriaGuia | "" })} />
          {b.categoria === "ubicacion" && (
            <Combo etiqueta="Zona del vehículo" estricto valor={b.zona} opciones={OPCIONES_ZONA} alCambiar={(z) => cambiar({ zona: z as Zona | "" })} />
          )}
          <label className="campo">
            <span>Tiempo aproximado, en minutos (opcional)</span>
            <input value={b.tiempo} onChange={(e) => cambiar({ tiempo: e.target.value })} inputMode="numeric" maxLength={5} placeholder="Ej.: 90" />
          </label>
        </div>
        {b.categoria === "ubicacion" && b.zona && <DiagramaZona zona={b.zona} compacto />}
      </section>

      <section className="panel">
        <h2>¿Para qué vehículo? <span className="suave">(opcional)</span></h2>
        <div className="elegir-dos" role="group" aria-label="Para qué vehículo">
          <button type="button" aria-pressed={!paraUno} onClick={() => elegirVehiculo(false)}>{!paraUno && <Check size={20} aria-hidden="true" />} Todos los vehículos</button>
          <button type="button" aria-pressed={paraUno} onClick={() => elegirVehiculo(true)}>{paraUno && <Check size={20} aria-hidden="true" />} Uno en particular</button>
        </div>
        {!paraUno && <p className="suave">No hace falta poner marca ni modelo. Si después quieres, toca «Uno en particular».</p>}
        {paraUno && <>
        <p className="suave">Llena solo lo que sepas: puede ser solo la marca, solo la carrocería o el modelo con sus años.</p>
        <div className="rejilla">
          <Combo
            etiqueta="Marca" valor={b.marca} opciones={marcas} placeholder="Todas las marcas" maxLength={60}
            alCambiar={(marca) => cambiar(marca.trim() ? { marca } : { marca, modelo: "" })} mensajeVacio="No está en la lista. Puedes escribirla igual."
          />
          <Combo
            etiqueta="Modelo" valor={b.modelo} opciones={modelos} placeholder={b.marca.trim() ? "Todos los modelos" : "Elige antes la marca"} maxLength={80}
            alCambiar={(modelo) => cambiar({ modelo })} mensajeVacio={b.marca.trim() ? "No está en la lista. Puedes escribirlo igual." : "Elige antes la marca."}
          />
          <label className="campo"><span>Desde el año</span><input value={b.anio_desde} onChange={(e) => cambiar({ anio_desde: e.target.value })} inputMode="numeric" maxLength={4} placeholder="Ej.: 2011" /></label>
          <label className="campo"><span>Hasta el año</span><input value={b.anio_hasta} onChange={(e) => cambiar({ anio_hasta: e.target.value })} inputMode="numeric" maxLength={4} placeholder="Ej.: 2020" /></label>
          <Combo etiqueta="Carrocería" estricto valor={b.tipo} opciones={OPCIONES_TIPO} alCambiar={(t) => cambiar({ tipo: t as TipoVehiculo | "" })} />
          <label className="campo"><span>Motor</span><input value={b.motor} onChange={(e) => cambiar({ motor: e.target.value })} maxLength={60} placeholder="Ej.: 1.6 diésel" /></label>
        </div>
        <p className="nota">Servirá para: <strong>{conVehiculo ? paraQuien(guiaDeBorradorParcial(b)) : "Todos los vehículos, hasta que elijas algo"}</strong></p>
        </>}
      </section>

      <section className="panel">
        <h2>Pasos</h2>
        <p className="suave">Un paso por línea. Si una línea empieza con «Ojo:», se destaca como aviso. Puedes dictarlos: cada oración queda como un paso.</p>
        <textarea
          className="pasos-editor" rows={Math.min(18, Math.max(6, b.pasos.split("\n").length + 1))} value={b.pasos} maxLength={MAX_PASOS}
          onChange={(e) => cambiar({ pasos: e.target.value })}
          placeholder={"Ej.:\nSoltar el borne negativo de la batería.\nSacar las ruedas delanteras.\nOjo: el perno de la horquilla se corta fácil."}
          aria-label="Pasos, uno por línea"
        />
        <Dictar largo etiqueta="Dictar pasos" alTexto={(t) => setB((x) => ({ ...x, pasos: agregarPasos(x.pasos, pasosDictados(t)) }))} />
      </section>

      <section className="panel">
        <h2>Datos para tener a mano</h2>
        <p className="suave">Torques, capacidades, medidas o códigos. Por ejemplo: «Pernos de culata» y «25 Nm + 90° + 90°».</p>
        <datalist id="nombres-dato">{NOMBRES_DATO.map((n) => <option key={n} value={n} />)}</datalist>
        {b.datos.map((d, i) => (
          <div key={i} className="dato-fila">
            <label className="campo"><span>Nombre</span><input list="nombres-dato" value={d.nombre} maxLength={60} onChange={(e) => cambiarDato(i, { nombre: e.target.value })} placeholder="Ej.: Aceite" /></label>
            <label className="campo"><span>Valor</span><input value={d.valor} maxLength={200} onChange={(e) => cambiarDato(i, { valor: e.target.value })} placeholder="Ej.: 4,2 L 5W-30" /></label>
            <button type="button" className="boton texto" aria-label={`Quitar el dato ${d.nombre || i + 1}`} onClick={() => cambiar({ datos: b.datos.filter((_, j) => j !== i) })}><X size={22} /></button>
          </div>
        ))}
        {b.datos.length < MAX_DATOS && (
          <button type="button" className="boton claro" onClick={() => cambiar({ datos: [...b.datos, { nombre: "", valor: "" }] })}><Plus size={20} /> Agregar un dato</button>
        )}
      </section>

      <section className="panel">
        <div className="rejilla">
          <label className="campo"><span>Repuestos (opcional)</span><textarea rows={2} value={b.repuestos} maxLength={2000} onChange={(e) => cambiar({ repuestos: e.target.value })} placeholder="Ej.: Kit de embrague, retén de cigüeñal" /></label>
          <label className="campo"><span>Herramientas (opcional)</span><textarea rows={2} value={b.herramientas} maxLength={2000} onChange={(e) => cambiar({ herramientas: e.target.value })} placeholder="Ej.: Gata de caja, centrador" /></label>
        </div>
      </section>

      <section className="panel">
        <h2>Fotos ({b.fotos.length})</h2>
        <p className="suave">Cómo va armado, dónde está la pieza o las marcas de distribución.</p>
        {b.fotos.length < MAX_FOTOS_GUIA && (
          <div className="fila-botones">
            <BotonesFoto
              multiple ocupado={subiendo} textoOcupado="Subiendo…"
              alElegir={async (archivos) => {
                setSubiendo(true);
                for (const a of archivos) {
                  const ruta = await subirFotoGuia(a);
                  if (!ruta) continue;
                  subidas.current.push(ruta);
                  setB((x) => (x.fotos.length < MAX_FOTOS_GUIA ? { ...x, fotos: [...x.fotos, ruta] } : x));
                }
                setSubiendo(false);
              }}
            />
          </div>
        )}
        {b.fotos.length > 0 && (
          <div className="fotos">{b.fotos.map((r, i) => <FotoGuia key={r} ruta={r} numero={i + 1} alQuitar={() => cambiar({ fotos: b.fotos.filter((x) => x !== r) })} />)}</div>
        )}
      </section>

      <section className="panel">
        <h2>Manuales y diagramas en PDF ({b.archivos.length})</h2>
        <p className="suave">Un manual, un diagrama eléctrico o una hoja de datos que tengas. Hasta {MAX_PDFS} archivos de {MAX_PDF_MB} MB cada uno.</p>
        {b.archivos.length > 0 && <ul className="pdfs-guia">{b.archivos.map((a) => <PdfGuia key={a.ruta} archivo={a} alQuitar={() => cambiar({ archivos: b.archivos.filter((x) => x.ruta !== a.ruta) })} />)}</ul>}
        {b.archivos.length < MAX_PDFS && (
          <div className="fila-botones">
            <label className={`boton claro subir ${subiendo ? "inactivo" : ""}`}>
              <FileText size={22} aria-hidden="true" /> {subiendo ? "Subiendo…" : "Agregar PDF"}
              <input
                type="file" accept="application/pdf,.pdf" multiple disabled={subiendo} aria-label="Agregar PDF"
                onChange={async (e) => {
                  const elegidos = [...(e.target.files ?? [])];
                  e.target.value = "";
                  setSubiendo(true);
                  for (const a of elegidos) {
                    const ruta = await subirPdfGuia(a);
                    if (!ruta) continue;
                    subidas.current.push(ruta);
                    const nombre = a.name.replace(/\.pdf$/i, "").trim().slice(0, 120) || "Documento";
                    setB((x) => (x.archivos.length < MAX_PDFS ? { ...x, archivos: [...x.archivos, { ruta, nombre }] } : x));
                  }
                  setSubiendo(false);
                }}
              />
            </label>
          </div>
        )}
      </section>

      {error && <p className="alerta" role="alert">{error}</p>}
      <div className="fila-botones barra-guardar">
        <button type="submit" className="boton grande" disabled={guardando || subiendo}>{guardando ? "Guardando…" : "Guardar guía"}</button>
        <button type="button" className="boton claro grande" onClick={() => alTerminar(null)}>Cancelar</button>
      </div>
    </form>
  );
}

/** Para el resumen de «Servirá para», aunque falten datos. */
function guiaDeBorradorParcial(b: Borrador) {
  return {
    marca: b.marca.trim() || null, modelo: b.marca.trim() ? b.modelo.trim() || null : null,
    anio_desde: leerAnio(b.anio_desde), anio_hasta: leerAnio(b.anio_hasta), tipo: b.tipo || null, motor: b.motor.trim() || null,
  };
}

/** Pregunta antes de borrar. */
export async function confirmarBorrarGuia(g: Guia): Promise<boolean> {
  if (!window.confirm(`¿Eliminar la guía «${g.titulo}»${g.fotos.length || g.archivos.length ? " con sus fotos y archivos" : ""}? No se puede recuperar.`)) return false;
  return borrarGuia(g.id);
}
