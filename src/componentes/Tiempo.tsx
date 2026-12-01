"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { actualizar, avisar } from "@/lib/store";
import { diaDe } from "@/lib/historial";
import { momentoDelDia, textoDias, tiempoEnTaller } from "@/lib/tiempos";
import { fechaCorta } from "@/lib/texto";
import type { Orden } from "@/lib/tipos";
import { CampoFecha } from "./Piezas";

/** La hora actual, que se actualiza sola. Así cambia el día aunque la app quede abierta. */
export function useAhora(cadaMs = 20_000): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(reloj);
  }, [cadaMs]);
  return ahora;
}

/** «Lleva 2 días en el taller» o «Estuvo 3 días en el taller». */
export function TextoTiempo({ orden, ahora }: { orden: Orden; ahora: number }) {
  const t = tiempoEnTaller(orden, ahora);
  if (!t) return null;
  return (
    <span className={`tiempo-texto ${t.hasta ? "" : "corriendo"}`}>
      <CalendarDays size={16} aria-hidden="true" /> {t.hasta ? "Estuvo" : "Lleva"} {textoDias(t.dias)} en el taller
    </span>
  );
}

/** Los días se cuentan solos. Aquí solo se ven y, si hace falta, se corrigen las fechas. */
export function Tiempo({ orden }: { orden: Orden }) {
  const ahora = useAhora();
  const t = tiempoEnTaller(orden, ahora);
  const terminado = orden.estado === "terminado";

  const guardar = (campo: "creado_en" | "terminado_en", dia: string | null) => {
    if (!dia) return avisar(campo === "creado_en" ? "Escribe el día en que llegó" : "Para quitar el término, vuelve la orden a Recibido", { error: true });
    if (dia > diaDe(Date.now())) return avisar("La fecha no puede ser futura", { error: true });
    const llegada = campo === "creado_en" ? dia : diaDe(orden.creado_en);
    const fin = campo === "terminado_en" ? dia : orden.terminado_en && diaDe(orden.terminado_en);
    if (fin && fin < llegada) return avisar("El término no puede ser antes del ingreso", { error: true });
    const momento =
      campo === "creado_en" ? momentoDelDia(dia, orden.creado_en, null, orden.terminado_en ?? Date.now()) : momentoDelDia(dia, orden.terminado_en, orden.creado_en, Date.now());
    void actualizar("ordenes", orden.id, { [campo]: momento });
  };

  return (
    <section className={`panel tiempo ${t && !t.hasta ? "corriendo" : ""}`} aria-label="Días en el taller">
      <h2>Días en el taller</h2>
      <div className="tiempo-principal">
        <div>
          <span>{!t ? (orden.estado === "cancelado" ? "Orden cancelada" : "Sin fecha de término") : t.hasta ? "Estuvo" : "Lleva"}</span>
          <strong>{t ? textoDias(t.dias) : "–"}</strong>
        </div>
      </div>
      <dl className="tiempo-fechas">
        <div><dt>Inicio (día de ingreso)</dt><dd>{fechaCorta(orden.creado_en)}</dd></div>
        <div><dt>Término</dt><dd>{t?.hasta ? fechaCorta(t.hasta) : orden.estado === "recibido" ? "En curso" : "–"}</dd></div>
      </dl>
      <details>
        <summary>Corregir las fechas</summary>
        <div className="rejilla">
          <CampoFecha etiqueta="Inicio" valor={diaDe(orden.creado_en)} alGuardar={(d) => guardar("creado_en", d)} />
          {(terminado || orden.terminado_en) && <CampoFecha etiqueta="Término" valor={orden.terminado_en && diaDe(orden.terminado_en)} alGuardar={(d) => guardar("terminado_en", d)} />}
        </div>
        <p className="suave">Los días se cuentan solos desde que se crea el ingreso hasta que tocas «Terminado». Se incluyen el primer día, el último y los fines de semana. Si llega y se termina el mismo día, es 1 día.</p>
      </details>
    </section>
  );
}
