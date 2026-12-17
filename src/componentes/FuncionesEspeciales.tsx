"use client";

import { ArrowLeft, BookmarkPlus, CircleCheck, Image as Imagen, LoaderCircle, RefreshCw, TriangleAlert, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DiagramaPieza } from "@/componentes/DiagramaZona";
import { funcionConIA, motivoSinApoyo, SinApoyo, useApoyo } from "@/lib/apoyo";
import {
  claveFuncion, FUNCIONES, guardarProcedimiento, NOMBRE_RIESGO, pasosParaGuia, piezaDeFuncion, procedimientoGuardado,
  type FuncionEspecial, type ProcedimientoFuncion, type VehiculoFuncion,
} from "@/lib/funciones";
import { normalizar } from "@/lib/texto";
import { avisar, guardarGuia } from "@/lib/store";

const esDiesel = (combustible: string) => /diesel|petroleo/.test(normalizar(combustible));
const esBencina = (combustible: string) => /bencina|gasolina|nafta/.test(normalizar(combustible));

/** Los botones de mantenimiento, como en un escáner, y cómo se hace cada uno en este vehículo. */
export function FuncionesEspeciales({ vehiculo }: { vehiculo: VehiculoFuncion }) {
  const [elegida, setElegida] = useState<FuncionEspecial | null>(null);
  const nombreVehiculo = [vehiculo.marca, vehiculo.modelo, vehiculo.anio].filter(Boolean).join(" ");
  const lista = FUNCIONES.filter((f) => !f.diesel || !esBencina(vehiculo.combustible));

  if (elegida) return <Procedimiento funcion={elegida} vehiculo={vehiculo} nombreVehiculo={nombreVehiculo} alVolver={() => setElegida(null)} />;
  return (
    <>
      <p>Toca la función. La app explica si <strong>{nombreVehiculo || "este vehículo"}</strong> la necesita, cómo hacerla a mano cuando se puede, en qué menú del escáner está y dónde queda la pieza.</p>
      <div className="funciones-rejilla">
        {lista.map((f) => (
          <button key={f.id} type="button" className={`funcion-boton riesgo-${f.riesgo}`} onClick={() => setElegida(f)}>
            <span className="funcion-sigla">{f.sigla}</span>
            <span className="funcion-nombre">{f.nombre}</span>
            {f.diesel && !esDiesel(vehiculo.combustible) && <span className="suave">Solo diésel</span>}
          </button>
        ))}
      </div>
      <p className="nota">Estas funciones se hacen a mano o con el escáner del taller (por ejemplo el ThinkDiag, en «Mantenimiento» o «Funciones especiales»). El ELM327 no las hace: cada marca usa las suyas.</p>
    </>
  );
}

function Procedimiento({ funcion: f, vehiculo, nombreVehiculo, alVolver }: { funcion: FuncionEspecial; vehiculo: VehiculoFuncion; nombreVehiculo: string; alVolver: () => void }) {
  const [p, setP] = useState<ProcedimientoFuncion | null>(null);
  const [cargando, setCargando] = useState(false);
  const [falla, setFalla] = useState("");
  const [guardada, setGuardada] = useState(false);
  const iaLista = useApoyo((s) => s.disponible === true && s.activa);
  const control = useRef<AbortController | null>(null);
  const clave = claveFuncion(f.id, vehiculo);

  const preguntar = async (deNuevo = false) => {
    const previo = deNuevo ? null : procedimientoGuardado(clave);
    if (previo) {
      setP(previo);
      return;
    }
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    setCargando(true);
    setFalla("");
    try {
      const nuevo = await funcionConIA({ funcion: f.id, vehiculo }, c.signal);
      guardarProcedimiento(clave, nuevo);
      setP(nuevo);
    } catch (e) {
      if (!(e instanceof SinApoyo && e.codigo === "cancelado")) setFalla(motivoSinApoyo(e));
    } finally {
      if (control.current === c) setCargando(false);
    }
  };

  useEffect(() => {
    void preguntar();
    return () => control.current?.abort();
    // Una vez por función.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  const guardar = async () => {
    if (!p) return;
    const id = await guardarGuia({
      titulo: `${f.nombre} (${f.sigla})`.slice(0, 160),
      categoria: "mantencion",
      marca: vehiculo.marca.slice(0, 60) || null,
      modelo: vehiculo.modelo.slice(0, 80) || null,
      anio_desde: Number(vehiculo.anio) || null,
      anio_hasta: Number(vehiculo.anio) || null,
      tipo: null,
      motor: vehiculo.motor.slice(0, 60) || null,
      pasos: pasosParaGuia(f, p),
      datos: [],
      repuestos: null,
      herramientas: p.con_escaner.length ? "Escáner con funciones especiales" : null,
      tiempo_min: null,
      fotos: [],
      archivos: [],
      zona: piezaDeFuncion(f, p).zona,
      fijada: false,
    });
    if (id) {
      setGuardada(true);
      avisar("Guardada en Guías: la próxima vez está a mano, sin gastar IA.");
    }
  };

  const q = encodeURIComponent(`${nombreVehiculo} ${f.nombre}`);
  const { componente, zona, pieza, ubicacion, certeza } = piezaDeFuncion(f, p);
  return (
    <article className="funcion-detalle">
      <button type="button" className="boton texto" onClick={alVolver}><ArrowLeft size={20} /> Todas las funciones</button>
      <header>
        <h2><span className={`funcion-sigla riesgo-${f.riesgo}`}>{f.sigla}</span> {f.nombre}</h2>
        <p className="suave">{nombreVehiculo} · {NOMBRE_RIESGO[f.riesgo]}</p>
        <p><strong>Cuándo:</strong> {f.cuando}</p>
      </header>

      {cargando && <p className="cargando"><LoaderCircle size={22} className="girando" aria-hidden="true" /> Buscando cómo se hace en este vehículo…</p>}
      {falla && (
        <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> {falla}{" "}
          <button type="button" className="boton texto" disabled={!iaLista} onClick={() => void preguntar(true)}>Intentar de nuevo</button>
        </p>
      )}

      {p && (
        <>
          {p.aplica === "no" && <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> Según la IA, este vehículo no tiene o no necesita esta función.</p>}
          {p.explicacion && <p>{p.explicacion}</p>}
          {p.cuidado.length > 0 && (
            <div className="funcion-cuidado">
              {p.cuidado.map((c, i) => <p key={i}><TriangleAlert size={20} aria-hidden="true" /> {c}</p>)}
            </div>
          )}
          {p.antes.length > 0 && (
            <section>
              <h3>Antes de empezar</h3>
              <ul className="funcion-lista">{p.antes.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </section>
          )}
          {p.a_mano.length > 0 && (
            <section>
              <h3>A mano, sin escáner</h3>
              <p className="nota">Según la IA{p.a_mano_seguro ? "" : ", y es aproximado"}: compruébalo con el manual o un video antes de hacerlo. Si no resulta, hazlo con el escáner.</p>
              <ol className="funcion-pasos">{p.a_mano.map((a, i) => <li key={i}>{a}</li>)}</ol>
            </section>
          )}
          {p.con_escaner.length > 0 && (
            <section>
              <h3>Con el escáner</h3>
              <ol className="funcion-pasos">{p.con_escaner.map((a, i) => <li key={i}>{a}</li>)}</ol>
            </section>
          )}
          {p.comprobar.length > 0 && (
            <section>
              <h3><CircleCheck size={20} aria-hidden="true" /> Cómo saber que quedó bien</h3>
              <ul className="funcion-lista">{p.comprobar.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </section>
          )}
        </>
      )}

      {(componente || zona) && (
        <section>
          <h3>Dónde está{pieza ? `: ${pieza}` : ""}</h3>
          <DiagramaPieza componente={componente} zona={zona} pieza={pieza || undefined} certeza={certeza} />
          {ubicacion && <p>{ubicacion}</p>}
        </section>
      )}

      <div className="fila-botones">
        <a className="boton claro" href={`https://www.youtube.com/results?search_query=${q}`} target="_blank" rel="noopener noreferrer"><Video size={20} /> Videos de cómo se hace</a>
        <a className="boton claro" href={`https://www.google.com/search?tbm=isch&q=${q}`} target="_blank" rel="noopener noreferrer"><Imagen size={20} /> Fotos</a>
        {p && <button type="button" className="boton" disabled={guardada} onClick={() => void guardar()}><BookmarkPlus size={20} /> {guardada ? "Guardada en Guías" : "Guardar como guía"}</button>}
        {p && <button type="button" className="boton texto" disabled={cargando || !iaLista} onClick={() => void preguntar(true)}><RefreshCw size={18} /> Preguntar de nuevo</button>}
      </div>
    </article>
  );
}
