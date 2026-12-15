"use client";

import { CircleCheck, CircleX, Gauge, MapPin, Wrench } from "lucide-react";
import type { Disposicion } from "@/lib/dibujo";
import { datosDelPaso, type CausaProbable, type Comparacion, type PasoDetalle } from "@/lib/escaner";
import { normalizar } from "@/lib/texto";
import { UbicacionPieza, type ParaVehiculo } from "./UbicacionPieza";

/** Para mostrar dónde está la pieza del paso con el mismo bloque de las causas. */
const comoCausa = (p: PasoDetalle): CausaProbable => ({
  causa: p.pieza || p.accion,
  por_que: "",
  revisar: "",
  origen: "general",
  ...(p.ubicacion && { ubicacion: p.ubicacion }),
  ...(p.zona && { zona: p.zona }),
  ...(p.componente && { componente: p.componente }),
  ...(p.pieza && { pieza: p.pieza }),
  ...(p.certeza && { certeza: p.certeza }),
  ...(p.ubicacion_guia && { ubicacion_guia: p.ubicacion_guia }),
});


const ESTADO = { bien: "Bien", revisar: "Revisar", dato: "Mirar en vivo" } as const;

function Paso({ paso, numero, igualQue, comparacion, para, vehiculo, disposicion, alUbicacion }: {
  paso: PasoDetalle; numero: number; igualQue: number | null; comparacion: Comparacion[]; para: ParaVehiculo | null; vehiculo: string; disposicion?: Disposicion; alUbicacion: (guia: string) => void;
}) {
  const datos = datosDelPaso(paso.dato, comparacion);
  const conLugar = !!(paso.ubicacion || paso.zona || paso.componente || paso.ubicacion_guia);
  return (
    <li className="paso-diag">
      <div className="paso-diag-cabeza">
        <span className="paso-numero" aria-hidden="true">{numero}</span>
        <strong>{paso.accion}</strong>
      </div>
      {paso.herramienta && <p className="paso-diag-linea"><Wrench size={20} aria-hidden="true" /> <span><span className="suave">Con:</span> {paso.herramienta}</span></p>}
      {paso.dato && (
        <div className="paso-diag-dato">
          <p className="paso-diag-linea"><Gauge size={20} aria-hidden="true" /> <span><strong>Dato a mirar:</strong> {paso.dato}</span></p>
          {datos.length > 0 && (
            <ul>
              {datos.map((d) => (
                <li key={`${d.nombre}-${d.valor}`} className={`dato-${d.estado}`}>
                  <span>{d.nombre}</span> <strong>{d.valor}</strong> <span className="suave">normal: {d.normal}</span> <span className={`insignia estado-dato-${d.estado}`}>{ESTADO[d.estado]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {paso.como.length > 0 && (
        <div>
          <p className="suave paso-diag-sub">Cómo hacerlo:</p>
          <ol className="paso-diag-como">{paso.como.map((c) => <li key={c}>{c}</li>)}</ol>
        </div>
      )}
      {conLugar && (
        <details className="paso-diag-donde" open={igualQue === null}>
          <summary><MapPin size={20} aria-hidden="true" /> Dónde está{paso.pieza ? `: ${paso.pieza}` : ""}{igualQue !== null && <span className="suave"> (igual que en el paso {igualQue}, toca para verlo)</span>}</summary>
          <UbicacionPieza causa={comoCausa(paso)} para={para} vehiculo={vehiculo} disposicion={disposicion} alGuardada={alUbicacion} />
        </details>
      )}
      {(paso.si_bien || paso.si_mal) && (
        <div className="paso-diag-resultado">
          {paso.si_bien && <p className="bien"><CircleCheck size={20} aria-hidden="true" /> <span><strong>Si sale bien:</strong> {paso.si_bien}</span></p>}
          {paso.si_mal && <p className="mal"><CircleX size={20} aria-hidden="true" /> <span><strong>Si sale mal:</strong> {paso.si_mal}</span></p>}
        </div>
      )}
    </li>
  );
}

/** «Qué hacer, en orden»: cada paso con herramienta, dato a mirar, cómo hacerlo, dónde está la pieza y qué significa el resultado. */
export function PasosDiagnostico({ pasos, comparacion, para, vehiculo, disposicion, alUbicacion }: {
  pasos: PasoDetalle[]; comparacion: Comparacion[]; para: ParaVehiculo | null; vehiculo: string; disposicion?: Disposicion; alUbicacion: (paso: number, guia: string) => void;
}) {
  // Si un paso es en la misma pieza que uno anterior, el dibujo no se repite abierto.
  const lugar = (p: PasoDetalle) => [p.ubicacion_guia ?? "", p.componente ?? "", p.zona ?? "", normalizar(p.pieza ?? "")].join("|");
  const igualQue = (i: number) => {
    const j = pasos.findIndex((p) => lugar(p) === lugar(pasos[i]));
    return j < i && lugar(pasos[i]) !== "|||" ? j + 1 : null;
  };
  return (
    <ol className="pasos-diag">
      {pasos.map((p, i) => (
        <Paso key={`${i}-${p.accion}`} paso={p} numero={i + 1} igualQue={igualQue(i)} comparacion={comparacion} para={para} vehiculo={vehiculo} disposicion={disposicion} alUbicacion={(id) => alUbicacion(i, id)} />
      ))}
    </ol>
  );
}
