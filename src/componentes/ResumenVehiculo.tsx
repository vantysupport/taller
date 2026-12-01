"use client";

import { LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useApoyo } from "@/lib/apoyo";
import { claveResumen, datosParaResumen, leerResumen, resumenExacto } from "@/lib/resumen";
import { programarResumen, reintentarResumen, useResumidor } from "@/lib/resumidor";
import { useTaller } from "@/lib/store";
import { fechaHora } from "@/lib/texto";
import type { Vehiculo } from "@/lib/tipos";

/** Los datos exactos, siempre al día, y lo que redactó la IA si corresponde a los registros actuales. */
export function ResumenVehiculo({ vehiculo }: { vehiculo: Vehiculo }) {
  const { ordenes, trabajos, eventos, vehiculos } = useTaller();
  const escribiendo = useResumidor((s) => s.escribiendo.has(vehiculo.id));
  const apoyo = useApoyo();
  const conIA = apoyo.disponible === true && apoyo.activa;
  const datos = useMemo(() => ({ vehiculos, ordenes, trabajos, eventos }), [vehiculos, ordenes, trabajos, eventos]);
  const exacto = useMemo(() => resumenExacto(vehiculo.id, datos), [vehiculo.id, datos]);
  const clave = useMemo(() => {
    const peticion = datosParaResumen(vehiculo.id, datos);
    return peticion ? claveResumen(peticion) : "";
  }, [vehiculo.id, datos]);
  const texto = clave && vehiculo.resumen_clave === clave ? leerResumen(vehiculo.resumen) : null;
  const falta = Boolean(clave && !texto && conIA);

  useEffect(() => {
    if (falta) programarResumen(vehiculo.id);
  }, [falta, clave, vehiculo.id]);

  return (
    <section className="panel resumen-vehiculo">
      <div className="panel-titulo">
        <h2>Resumen del vehículo</h2>
        {escribiendo ? (
          <span className="suave"><LoaderCircle size={16} className="girando" aria-hidden="true" /> La IA lo está actualizando…</span>
        ) : (
          falta && <button type="button" className="boton texto" onClick={() => reintentarResumen(vehiculo.id)}><RefreshCw size={16} /> Redactar con IA</button>
        )}
      </div>
      {texto && (
        <div className="resumen-ia" aria-live="polite">
          <span className="sello-ia"><Sparkles size={14} aria-hidden="true" /> IA</span>
          {texto.actual && <p>{texto.actual}</p>}
          {texto.anteriores && <p><strong>Antes:</strong> {texto.anteriores}</p>}
          {vehiculo.resumen_en && <small>Actualizado el {fechaHora(vehiculo.resumen_en)}. La IA resume lo terminado, los diagnósticos y las notas. Puede equivocarse: revisa el historial.</small>}
        </div>
      )}
      {exacto.length === 0 ? (
        <p className="suave">Todavía no hay visitas registradas.</p>
      ) : (
        <dl className="datos-lista">{exacto.map(([titulo, t]) => <div key={titulo}><dt>{titulo}</dt><dd>{t}</dd></div>)}</dl>
      )}
    </section>
  );
}
