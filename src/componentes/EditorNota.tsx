"use client";

import { CircleDollarSign, Clock, LoaderCircle, Save } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { agregarTexto, cambiarBorrador, limpiarBorrador, useBorrador } from "@/lib/borradores";
import { leerMonto } from "@/lib/cuentas";
import { MAX_EVENTO } from "@/lib/historial";
import { avisar, type NotaNueva } from "@/lib/store";
import { capitalizar, deCampoFecha, paraCampoFecha } from "@/lib/texto";
import type { Adjunto } from "@/lib/tipos";
import { Dictar } from "./Dictar";
import { BotonesMedios, VistaPrevia } from "./Medios";
import { useAhora } from "./Tiempo";

export type NotaEscrita = Pick<NotaNueva, "texto" | "precio" | "adjuntos"> & { creado_en: string };

/** Vacío es null. Si no es un monto válido, avisa y devuelve undefined. */
export function leerPrecio(texto: string): number | null | undefined {
  if (!texto.trim()) return null;
  const n = leerMonto(texto);
  if (n) return n;
  avisar("Escribe un precio válido, por ejemplo 25.000", { error: true });
  return undefined;
}

/** Si no es una fecha válida o es futura, avisa y devuelve null. */
export function leerFecha(campo: string): string | null {
  const fecha = deCampoFecha(campo);
  if (!fecha) avisar("Escribe una fecha y una hora válidas", { error: true });
  else if (Date.parse(fecha) > Date.now() + 60_000) avisar("La fecha no puede ser futura", { error: true });
  else return fecha;
  return null;
}

export function CampoPrecio({ valor, alCambiar, enfocar = false }: { valor: string; alCambiar: (v: string) => void; enfocar?: boolean }) {
  return (
    <label className="campo">
      <span>Precio adicional, en pesos (opcional)</span>
      <input inputMode="numeric" autoFocus={enfocar} maxLength={15} value={valor} onChange={(e) => alCambiar(e.target.value)} placeholder="Ej.: 25.000" />
      <small className="suave">Se suma al total que debe pagar el cliente. No lo pongas si ya está en un trabajo o en el precio acordado.</small>
    </label>
  );
}

/** Para publicar una nota o un comentario: texto o dictado, fotos, videos y un precio opcional. */
export function EditorNota({ clave, pregunta, dictar, boton, alGuardar, alCancelar, requisito, sinPrecio = false, children }: {
  /** Identifica el borrador. */
  clave: string;
  pregunta: string;
  dictar: string;
  boton: string;
  /** Devuelve si se guardó. Si no, el borrador se conserva. */
  alGuardar: (nota: NotaEscrita) => Promise<boolean>;
  alCancelar?: () => void;
  /** Si se indica, es lo único obligatorio para guardar, y `children` va arriba y siempre se ve. */
  requisito?: boolean;
  sinPrecio?: boolean;
  /** Se muestra al empezar a escribir. */
  children?: ReactNode;
}) {
  const { texto, precio, adjuntos, fecha } = useBorrador(clave);
  const ahora = useAhora();
  const [preparando, setPreparando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [conPrecio, setConPrecio] = useState(false);
  const hayAlgo = Boolean(texto.trim() || precio.trim() || adjuntos.length || requisito);
  const completo = requisito ?? hayAlgo;
  const ocupado = preparando || guardando;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!completo || ocupado) return;
    const monto = leerPrecio(precio);
    if (monto === undefined) return;
    // Si no se tocó, se guarda el momento exacto.
    const creado_en = fecha === null ? new Date().toISOString() : leerFecha(fecha);
    if (!creado_en) return;
    setGuardando(true);
    const listo = await alGuardar({ texto: capitalizar(texto.trim()), precio: monto, adjuntos, creado_en });
    setGuardando(false);
    if (!listo) return;
    limpiarBorrador(clave);
    setConPrecio(false);
  }

  function cancelar() {
    if (hayAlgo && !window.confirm("¿Borrar lo que escribiste y agregaste, sin guardarlo?")) return;
    limpiarBorrador(clave);
    setConPrecio(false);
    alCancelar?.();
  }

  const quitar = (a: Adjunto) => {
    URL.revokeObjectURL(a.url);
    cambiarBorrador(clave, (b) => ({ adjuntos: b.adjuntos.filter((x) => x.id !== a.id) }));
  };

  return (
    <form className="editor-nota" onSubmit={guardar}>
      {requisito !== undefined && <div className="editor-arriba">{children}</div>}
      <textarea
        rows={hayAlgo ? 4 : 2} aria-label={pregunta} maxLength={MAX_EVENTO} disabled={guardando} value={texto} placeholder={pregunta}
        onChange={(e) => {
          const escrito = e.target.value;
          cambiarBorrador(clave, () => ({ texto: escrito }));
        }}
      />
      <Dictar etiqueta={texto ? "Dictar más" : dictar} largo alTexto={(t) => cambiarBorrador(clave, (b) => ({ texto: agregarTexto(b.texto, t) }))} />
      <div className="editor-botones">
        <BotonesMedios cuantos={adjuntos.length} ocupado={ocupado} alOcupar={setPreparando} alAgregar={(a) => cambiarBorrador(clave, (b) => ({ adjuntos: [...b.adjuntos, a] }))} />
        {!sinPrecio && <button
          type="button" className="boton claro" aria-expanded={conPrecio || precio !== ""} disabled={guardando}
          onClick={() => {
            // Al cerrarlo también se quita el precio, para que no se guarde sin verlo.
            if (conPrecio || precio) cambiarBorrador(clave, () => ({ precio: "" }));
            setConPrecio(!(conPrecio || precio));
          }}
        >
          <CircleDollarSign size={22} aria-hidden="true" /> {conPrecio || precio ? "Quitar precio" : "Precio"}
        </button>}
      </div>
      {preparando && <p className="suave" role="status"><LoaderCircle size={18} className="girando" aria-hidden="true" /> Preparando los archivos…</p>}
      <VistaPrevia adjuntos={adjuntos} alQuitar={quitar} />
      {(conPrecio || precio !== "") && <CampoPrecio enfocar={conPrecio} valor={precio} alCambiar={(v) => cambiarBorrador(clave, () => ({ precio: v }))} />}
      <div className="editor-fecha">
        <label className="campo">
          <span>Fecha y hora</span>
          <input
            type="datetime-local" disabled={guardando} value={fecha ?? paraCampoFecha(new Date(ahora).toISOString())}
            onChange={(e) => {
              const escrita = e.target.value;
              cambiarBorrador(clave, () => ({ fecha: escrita }));
            }}
          />
        </label>
        {fecha !== null && (
          <button type="button" className="boton texto" disabled={guardando} onClick={() => cambiarBorrador(clave, () => ({ fecha: null }))}>
            <Clock size={20} aria-hidden="true" /> Usar la hora actual
          </button>
        )}
      </div>
      {requisito === undefined && hayAlgo && children}
      {hayAlgo && requisito === false && <p className="suave">Para guardar, escribe qué trabajo es.</p>}
      {(hayAlgo || alCancelar || requisito !== undefined) && (
        <div className="fila-botones">
          <button type="submit" className="boton grande" disabled={!completo || ocupado}>
            {guardando ? <LoaderCircle size={22} className="girando" /> : <Save size={22} />} {guardando ? "Guardando…" : boton}
          </button>
          {(hayAlgo || alCancelar) && <button type="button" className="boton claro" disabled={ocupado} onClick={cancelar}>Cancelar</button>}
        </div>
      )}
    </form>
  );
}
