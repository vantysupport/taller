"use client";

import { ArrowDownUp, CalendarClock, CalendarDays, CircleDollarSign, Eye, EyeOff, History, MessageCircle, Mic, NotebookPen, Pencil, Save, Trash2, Wallet, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useBorrador } from "@/lib/borradores";
import { diaDe, esImportante, esTextoDeAdjuntos, MAX_EVENTO, nombreDia, porDia, sinAnidados, textoDeAdjuntos } from "@/lib/historial";
import { borrar, cambiarFecha, corregirEvento, publicar, sumarAdjuntos, useTaller } from "@/lib/store";
import { dinero, fechaHora, paraCampoFecha } from "@/lib/texto";
import type { Evento, Foto, TipoEvento } from "@/lib/tipos";
import { CampoPrecio, EditorNota, leerFecha, leerPrecio } from "./EditorNota";
import { BotonesMedios, Medios } from "./Medios";

const TIPO: Record<TipoEvento, { nombre: string; Icono: typeof Mic }> = {
  nota: { nombre: "Nota", Icono: NotebookPen },
  trabajo: { nombre: "Trabajo", Icono: Wrench },
  cobro: { nombre: "Cobro", Icono: Wallet },
  voz: { nombre: "Lo que se dictó", Icono: Mic },
  cambio: { nombre: "Cambio", Icono: History },
};

const PREGUNTA_ELIMINAR = "¿Eliminar este registro? No se puede recuperar. Solo se borra del historial: no deshace el cambio.";

function Editar({ evento, fotos, comentarios, alTerminar }: { evento: Evento; fotos: Foto[]; comentarios: number; alTerminar: () => void }) {
  const campoInicial = paraCampoFecha(evento.creado_en);
  const esNota = evento.tipo === "nota";
  const [texto, setTexto] = useState(evento.texto);
  const [precio, setPrecio] = useState(evento.precio ? String(Number(evento.precio)).replace(".", ",") : "");
  const [campo, setCampo] = useState(campoInicial);
  const [guardando, setGuardando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    // El campo no muestra los segundos: si no se tocó, se conserva la fecha exacta.
    const fecha = campo === campoInicial ? evento.creado_en : leerFecha(campo);
    if (!fecha) return;
    const monto = leerPrecio(precio);
    if (monto === undefined) return;
    setGuardando(true);
    if (await corregirEvento(evento.id, { texto, creado_en: fecha, ...(esNota ? { precio: monto } : {}) })) alTerminar();
    else setGuardando(false);
  }

  function eliminar() {
    const incluye = [
      fotos.length ? textoDeAdjuntos(fotos) : "", comentarios ? `${comentarios} ${comentarios === 1 ? "comentario, con lo que tenga" : "comentarios, con lo que tengan"}` : "", evento.precio ? "su precio adicional" : "",
    ].filter(Boolean);
    const pregunta = esNota || incluye.length ? `¿Eliminar este registro${incluye.length ? `? También se eliminará: ${incluye.join("; ")}.` : "?"} No se puede recuperar.` : PREGUNTA_ELIMINAR;
    if (window.confirm(pregunta)) void borrar("eventos", evento.id);
  }

  return (
    <form className="registro-formulario" onSubmit={enviar}>
      <label className="campo"><span>Qué dice</span><textarea rows={4} autoFocus maxLength={MAX_EVENTO} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
      {esNota && <CampoPrecio valor={precio} alCambiar={setPrecio} />}
      <label className="campo"><span>Fecha y hora</span><input type="datetime-local" required value={campo} onChange={(e) => setCampo(e.target.value)} /></label>
      {esNota && (
        <fieldset className="editar-medios">
          <legend>Fotos y videos</legend>
          <p className="suave">Se agregan y se eliminan al momento.</p>
          <div className="editor-botones">
            <BotonesMedios
              cuantos={fotos.length} ocupado={guardando} alOcupar={setGuardando}
              alAgregar={async (a) => {
                await sumarAdjuntos(evento, [a]);
                URL.revokeObjectURL(a.url);
              }}
            />
          </div>
          <Medios fotos={fotos} alEliminar={(f) => window.confirm(`¿Eliminar ${f.tipo === "video" ? "este video" : "esta foto"}? No se puede recuperar.`) && void borrar("fotos", f.id)} />
        </fieldset>
      )}
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando || !texto.trim()}><Save size={22} /> Guardar</button>
        <button type="button" className="boton claro" disabled={guardando} onClick={alTerminar}>{esNota ? "Cerrar sin cambiar el texto" : "No cambiar nada"}</button>
        <button type="button" className="boton peligro" disabled={guardando} onClick={eliminar}><Trash2 size={20} /> Eliminar</button>
      </div>
    </form>
  );
}

/** Lo que se publicó: texto, fotos, videos y precio. */
function Contenido({ evento, fotos }: { evento: Evento; fotos: Foto[] }) {
  const perfil = useTaller((s) => s.perfil);
  // «2 fotos» no hace falta si ya se ven.
  const sobra = (fotos.length > 0 || Boolean(evento.precio)) && esTextoDeAdjuntos(evento.texto);
  return (
    <>
      {!sobra && <p>{evento.texto}</p>}
      <Medios fotos={fotos} />
      {Boolean(evento.precio) && <strong className="precio-adicional"><CircleDollarSign size={20} aria-hidden="true" /> Precio adicional: {dinero(Number(evento.precio), perfil)}</strong>}
      {evento.editado_en && <small>Editado el {fechaHora(evento.editado_en)}</small>}
    </>
  );
}

/** La fecha y la hora completas de una nota o un comentario, con un botón para cambiarlas sin abrir todo lo demás. */
function FechaNota({ evento, soloVer }: { evento: Evento; soloVer: boolean }) {
  const inicial = paraCampoFecha(evento.creado_en);
  const [campo, setCampo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (campo === null || guardando) return;
    if (campo === inicial) return setCampo(null);
    const fecha = leerFecha(campo);
    if (!fecha) return;
    setGuardando(true);
    const listo = await cambiarFecha(evento, fecha);
    setGuardando(false);
    if (listo) setCampo(null);
  }

  if (campo === null) {
    return (
      <div className="fecha-nota">
        <time dateTime={evento.creado_en}><CalendarClock size={18} aria-hidden="true" /> {fechaHora(evento.creado_en)}</time>
        {!soloVer && <button type="button" className="boton texto" aria-label={`Cambiar la fecha: ${fechaHora(evento.creado_en)}`} onClick={() => setCampo(inicial)}>Cambiar fecha</button>}
      </div>
    );
  }
  return (
    <form className="fecha-nota abierta" onSubmit={enviar}>
      <label className="campo"><span>Fecha y hora</span><input type="datetime-local" autoFocus value={campo} onChange={(e) => setCampo(e.target.value)} /></label>
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando}><Save size={20} /> Guardar fecha</button>
        <button type="button" className="boton claro" disabled={guardando} onClick={() => setCampo(null)}>Cancelar</button>
      </div>
    </form>
  );
}

const useFotosDe = (id: string) => {
  const fotos = useTaller((s) => s.fotos);
  return useMemo(() => fotos.filter((f) => f.evento_id === id), [fotos, id]);
};

function Comentario({ evento, soloVer }: { evento: Evento; soloVer: boolean }) {
  const [editando, setEditando] = useState(false);
  const fotos = useFotosDe(evento.id);
  if (editando) return <li><Editar evento={evento} fotos={fotos} comentarios={0} alTerminar={() => setEditando(false)} /></li>;
  return (
    <li className="comentario" id={soloVer ? undefined : idDeNota(evento.id)}>
      <div className="comentario-cabecera">
        <FechaNota evento={evento} soloVer={soloVer} />
        {!soloVer && <button type="button" className="boton texto" aria-label={`Editar comentario: ${evento.texto.slice(0, 60)}`} onClick={() => setEditando(true)}><Pencil size={19} /> Editar</button>}
      </div>
      <Contenido evento={evento} fotos={fotos} />
    </li>
  );
}

function Comentarios({ evento, comentarios, soloVer }: { evento: Evento; comentarios: Evento[]; soloVer: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const clave = `comentario|${evento.id}`;
  const borrador = useBorrador(clave);
  // Si quedó algo sin guardar, se vuelve a mostrar.
  const escribiendo = abierto || Boolean(borrador.texto || borrador.precio || borrador.adjuntos.length);
  return (
    <div className="comentarios">
      {comentarios.length > 0 && <ol>{comentarios.map((c) => <Comentario key={c.id} evento={c} soloVer={soloVer} />)}</ol>}
      {soloVer ? null : escribiendo ? (
        <EditorNota
          clave={clave} pregunta="Escribe un comentario" dictar="Dictar" boton="Guardar" alCancelar={() => setAbierto(false)}
          alGuardar={async (nota) => {
            const listo = await publicar(evento.orden_id, { ...nota, padre_id: evento.id });
            if (listo) setAbierto(false);
            return listo;
          }}
        />
      ) : (
        <button type="button" className="boton texto" onClick={() => setAbierto(true)}><MessageCircle size={20} /> {comentarios.length ? "Agregar otro comentario" : "Comentar"}</button>
      )}
    </div>
  );
}

export const idDeNota = (id: string) => `nota-${id}`;

/**
 * En Trabajo se puede editar y comentar. En Historial (`soloVer`) las notas solo se ven, y un enlace lleva a Trabajo.
 * Los registros que crea la app no están en Trabajo, así que se corrigen aquí. No se les puede agregar nada.
 * `enTrabajo`: ya se muestra dentro de su trabajo, así que no hace falta nombrarlo.
 */
export function Registro({ evento, cabecera, enTrabajo = false, soloVer = false }: { evento: Evento; cabecera?: ReactNode; enTrabajo?: boolean; soloVer?: boolean }) {
  const [editando, setEditando] = useState(false);
  const eventos = useTaller((s) => s.eventos);
  const trabajo = useTaller((s) => (evento.trabajo_id ? s.trabajos.find((t) => t.id === evento.trabajo_id) : undefined));
  const fotos = useFotosDe(evento.id);
  const comentarios = useMemo(
    () => eventos.filter((e) => e.padre_id === evento.id).sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en)),
    [eventos, evento.id],
  );
  // Un comentario se muestra solo si lo que comenta es de otro día o no calza con la búsqueda.
  const comentado = evento.padre_id ? eventos.find((e) => e.id === evento.padre_id) : undefined;
  if (editando) return <li><Editar evento={evento} fotos={fotos} comentarios={comentarios.length} alTerminar={() => setEditando(false)} /></li>;
  const { nombre, Icono } = comentado ? { nombre: "Comentario", Icono: MessageCircle } : trabajo ? { nombre: "Avance", Icono: Wrench } : TIPO[evento.tipo];
  const publicacion = evento.tipo === "nota";
  return (
    <li className={`registro registro-${evento.tipo} ${publicacion ? "publicacion" : ""}`} id={soloVer ? undefined : idDeNota(evento.id)}>
      <div>
        <span className="registro-tipo"><Icono size={19} aria-hidden="true" /> {nombre}</span>
        {!publicacion && <time dateTime={evento.creado_en}>{fechaHora(evento.creado_en)}</time>}
        {trabajo && !enTrabajo && <small>Trabajo: «{trabajo.titulo}»</small>}
        {cabecera}
        {comentado && <small>Sobre: «{comentado.texto.length > 90 ? `${comentado.texto.slice(0, 90)}…` : comentado.texto}» ({fechaHora(comentado.creado_en)})</small>}
        {!publicacion && <Contenido evento={evento} fotos={fotos} />}
      </div>
      {soloVer && publicacion ? (
        <Link className="boton texto" href={`/orden?id=${evento.orden_id}&ver=trabajo&nota=${evento.id}`} aria-label={`Ver en Trabajo: ${evento.texto.slice(0, 60)}`}><Wrench size={19} /> Ver en Trabajo</Link>
      ) : (
        <button type="button" className="boton texto" aria-label={`Editar registro: ${evento.texto.slice(0, 60)}`} onClick={() => setEditando(true)}><Pencil size={19} /> Editar</button>
      )}
      {publicacion && <FechaNota evento={evento} soloVer={soloVer} />}
      {publicacion && <div className="publicacion-contenido"><Contenido evento={evento} fotos={fotos} /></div>}
      {!evento.padre_id && (soloVer ? comentarios.length > 0 : publicacion) && <Comentarios evento={evento} comentarios={comentarios} soloVer={soloVer} />}
    </li>
  );
}

/** Muestra primero lo importante. Los cambios menores y los dictados quedan a un toque. */
export function Registros({ eventos: lista, cabecera }: { eventos: Evento[]; cabecera?: (e: Evento) => ReactNode }) {
  const [todos, setTodos] = useState(false);
  const eventos = sinAnidados(lista);
  const visibles = todos ? eventos : eventos.filter(esImportante);
  const ocultos = eventos.length - visibles.length;
  return (
    <>
      {visibles.length > 0 && <ol className="registros">{visibles.map((e) => <Registro key={e.id} evento={e} cabecera={cabecera?.(e)} soloVer />)}</ol>}
      {(ocultos > 0 || todos) && <MasDetalle todos={todos} ocultos={ocultos} alCambiar={setTodos} />}
    </>
  );
}

function MasDetalle({ todos, ocultos, alCambiar }: { todos: boolean; ocultos: number; alCambiar: (todos: boolean) => void }) {
  return (
    <button type="button" className="boton texto" aria-pressed={todos} onClick={() => alCambiar(!todos)}>
      {todos ? <><EyeOff size={20} /> Ver solo lo importante</> : <><Eye size={20} /> Ver {ocultos === 1 ? "1 detalle más" : `${ocultos} detalles más`}</>}
    </button>
  );
}

/** Registros agrupados por fecha. Cada fecha se puede tocar. */
export function Historial({ eventos: lista, cabecera, alElegirDia, cuantos = 20 }: {
  eventos: Evento[];
  cabecera?: (e: Evento) => ReactNode;
  alElegirDia: (dia: string) => void;
  cuantos?: number;
}) {
  const [recientes, setRecientes] = useState(true);
  const [todos, setTodos] = useState(false);
  const [visibles, setVisibles] = useState(cuantos);
  const eventos = useMemo(() => sinAnidados(lista), [lista]);
  const elegidos = useMemo(() => (todos ? eventos : eventos.filter(esImportante)), [eventos, todos]);
  const dias = useMemo(() => {
    let quedan = visibles;
    return porDia(elegidos, recientes).flatMap((d) => {
      const mostrados = d.eventos.slice(0, Math.max(quedan, 0));
      quedan -= mostrados.length;
      return mostrados.length ? [{ ...d, eventos: mostrados }] : [];
    });
  }, [elegidos, recientes, visibles]);
  const ocultos = eventos.length - elegidos.length;

  return (
    <div className="historial">
      {dias.length === 0 && <p className="suave">No hay registros.</p>}
      {dias.map((d) => (
        <section key={d.clave}>
          <h3>
            <button type="button" className="dia-boton" onClick={() => alElegirDia(d.clave)}>
              <CalendarDays size={22} aria-hidden="true" /> {d.titulo} <small>Abrir este día</small>
            </button>
          </h3>
          <ol className="registros">{d.eventos.map((e) => <Registro key={e.id} evento={e} cabecera={cabecera?.(e)} soloVer />)}</ol>
        </section>
      ))}
      {elegidos.length > visibles && <button type="button" className="boton claro" onClick={() => setVisibles(visibles + cuantos)}>Ver más</button>}
      <div className="fila-botones">
        {elegidos.length > 1 && (
          <button type="button" className="boton texto" onClick={() => setRecientes(!recientes)}>
            <ArrowDownUp size={20} /> {recientes ? "Ver primero lo más antiguo" : "Ver primero lo más reciente"}
          </button>
        )}
        {(ocultos > 0 || todos) && <MasDetalle todos={todos} ocultos={ocultos} alCambiar={setTodos} />}
      </div>
    </div>
  );
}

/** Historial de un vehículo, solo para ver. Al tocar una fecha se ve ese día. */
export function Bitacora({ eventos, antes, cabecera }: {
  eventos: Evento[];
  /** Se muestra antes de los registros. */
  antes?: ReactNode;
  cabecera?: (e: Evento) => ReactNode;
}) {
  const [dia, setDia] = useState<string | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const delDia = useMemo(() => (dia ? eventos.filter((e) => diaDe(e.creado_en) === dia) : eventos), [eventos, dia]);
  const hoy = diaDe(Date.now());

  return (
    <div className="bitacora" ref={caja}>
      {!dia && antes}
      <section className="panel">
        <h2>{dia ? nombreDia(dia) : "Qué se ha hecho"}</h2>
        <div className="fila-botones">
          <label className="campo">
            <span>Ir a una fecha</span>
            <input type="date" max={hoy} value={dia ?? ""} onChange={(e) => setDia(e.target.value && e.target.value <= hoy ? e.target.value : null)} />
          </label>
          {dia && <button type="button" className="boton claro" onClick={() => setDia(null)}><X size={22} /> Ver todas las fechas</button>}
        </div>
        {!dia ? (
          <Historial
            eventos={eventos} cabecera={cabecera}
            alElegirDia={(d) => {
              setDia(d);
              caja.current?.scrollIntoView({ block: "start" });
            }}
          />
        ) : delDia.length === 0 ? (
          <p className="suave">No hay nada registrado este día.</p>
        ) : (
          <Registros key={dia} eventos={porDia(delDia, true).flatMap((d) => d.eventos)} cabecera={cabecera} />
        )}
      </section>
    </div>
  );
}
