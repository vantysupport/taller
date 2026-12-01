"use client";

import { Camera, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { piezasParaTrabajo } from "@/lib/averias";
import { cambiarBorrador, useBorrador } from "@/lib/borradores";
import { sinAnidados } from "@/lib/historial";
import { publicar, publicarTrabajo, useTaller } from "@/lib/store";
import { capitalizar } from "@/lib/texto";
import type { Trabajo } from "@/lib/tipos";
import { Dictar } from "./Dictar";
import { EditorNota } from "./EditorNota";
import { Registro } from "./Historial";

const MAX_TITULO = 300;

/** Agrega un trabajo y, si se quiere, lo que se hizo con sus fotos y videos. Todo se guarda junto. */
export function NuevoTrabajo({ ordenId }: { ordenId: string }) {
  const clave = `trabajo-nuevo|${ordenId}`;
  const { titulo, hecho, texto, adjuntos } = useBorrador(clave);
  const [abierto, setAbierto] = useState(false);
  const escribir = (t: string) => cambiarBorrador(clave, () => ({ titulo: t.slice(0, MAX_TITULO) }));
  // Empieza cerrado para no mostrar dos formularios. Si quedó algo sin guardar, se vuelve a abrir.
  if (!abierto && !titulo && !texto && !adjuntos.length) {
    return <button type="button" className="boton claro" onClick={() => setAbierto(true)}><Plus size={22} /> Agregar un trabajo</button>;
  }
  return (
    <div className="nuevo-trabajo">
      <h3>Agregar un trabajo</h3>
      <EditorNota
        clave={clave} pregunta="Cuenta lo que se hizo o lo que falta (opcional)" dictar="Dictar los detalles" boton="Agregar trabajo" requisito={titulo.trim() !== ""} sinPrecio alCancelar={() => setAbierto(false)}
        alGuardar={async (nota) => {
          const listo = await publicarTrabajo(ordenId, { titulo: capitalizar(titulo.trim()), detalle: null, piezas: piezasParaTrabajo(titulo), urgente: false, hecho }, nota);
          if (listo) setAbierto(false);
          return listo;
        }}
      >
        <label className="campo campo-titulo">
          <span>¿Qué trabajo es?</span>
          <input value={titulo} maxLength={MAX_TITULO} onChange={(e) => escribir(e.target.value)} placeholder="Ej.: cambiar pastillas" />
        </label>
        <Dictar compacto etiqueta="Dictar el nombre del trabajo" alTexto={(t) => escribir(t.replace(/[.\s]+$/, ""))} />
        <div className="elegir-dos" role="group" aria-label="Estado del trabajo">
          <button type="button" aria-pressed={!hecho} onClick={() => cambiarBorrador(clave, () => ({ hecho: false }))}>Por hacer</button>
          <button type="button" aria-pressed={hecho} onClick={() => cambiarBorrador(clave, () => ({ hecho: true }))}>Ya lo hice</button>
        </div>
      </EditorNota>
    </div>
  );
}

const NOTAS_A_LA_VISTA = 5;

/** Lo que se anotó en esta visita y no es de un trabajo en particular. De lo más nuevo a lo más antiguo. */
export function NotasDeVisita({ ordenId, pedida }: { ordenId: string; /** La nota que se abrió desde Historial. */ pedida: string | null }) {
  const eventos = useTaller((s) => s.eventos);
  const notas = useMemo(
    // Un comentario en un registro de la app no está dentro de otra nota: también se muestra, para poder corregirlo.
    () => sinAnidados(eventos.filter((e) => e.orden_id === ordenId && e.tipo === "nota")).filter((e) => !e.trabajo_id).sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en)),
    [eventos, ordenId],
  );
  const [todas, setTodas] = useState(false);
  if (!notas.length) return null;
  const visibles = todas || pedida ? notas : notas.slice(0, NOTAS_A_LA_VISTA);
  return (
    <section className="seccion">
      <h2>Lo que se anotó ({notas.length})</h2>
      <ol className="registros">{visibles.map((e) => <Registro key={e.id} evento={e} />)}</ol>
      {visibles.length < notas.length && <button type="button" className="boton claro" onClick={() => setTodas(true)}>Ver todo lo anotado ({notas.length})</button>}
    </section>
  );
}

/** Lo que se fue haciendo en un trabajo. Son las mismas publicaciones del Historial. */
export function AvancesTrabajo({ trabajo }: { trabajo: Trabajo }) {
  const eventos = useTaller((s) => s.eventos);
  const avances = useMemo(
    () => eventos.filter((e) => e.trabajo_id === trabajo.id && !e.padre_id).sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en)),
    [eventos, trabajo.id],
  );
  const [abierto, setAbierto] = useState(false);
  const clave = `avance|${trabajo.id}`;
  const borrador = useBorrador(clave);
  // Si quedó algo sin guardar, se vuelve a mostrar.
  const escribiendo = abierto || Boolean(borrador.texto || borrador.precio || borrador.adjuntos.length);
  return (
    <div className="avances">
      {avances.length > 0 && <ol className="registros">{avances.map((e) => <Registro key={e.id} evento={e} enTrabajo />)}</ol>}
      {escribiendo ? (
        <EditorNota
          clave={clave} pregunta="¿Qué se hizo?" dictar="Dictar lo que se hizo" boton="Guardar avance" alCancelar={() => setAbierto(false)}
          alGuardar={async (nota) => {
            const listo = await publicar(trabajo.orden_id, { ...nota, trabajo_id: trabajo.id });
            if (listo) setAbierto(false);
            return listo;
          }}
        />
      ) : (
        <button type="button" className="boton claro" aria-label={`Agregar foto o avance a ${trabajo.titulo}`} onClick={() => setAbierto(true)}>
          <Camera size={20} aria-hidden="true" /> {avances.length ? "Agregar más" : "Agregar foto o avance"}
        </button>
      )}
    </div>
  );
}
