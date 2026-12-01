"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { diaDe, nombreDia } from "@/lib/historial";
import { useTaller } from "@/lib/store";
import { hoyISO } from "@/lib/texto";

const SEMANA = ["L", "M", "M", "J", "V", "S", "D"];

/** Mes con la cantidad de registros por día. Al tocar una fecha se ve lo que se hizo. */
export function Calendario({ elegido, alElegir }: { elegido: string | null; alElegir: (dia: string) => void }) {
  const eventos = useTaller((s) => s.eventos);
  const hoy = hoyISO();
  const [mes, setMes] = useState((elegido ?? hoy).slice(0, 7));
  useEffect(() => {
    if (elegido) setMes(elegido.slice(0, 7));
  }, [elegido]);

  const cantidad = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of eventos) {
      const dia = diaDe(e.creado_en);
      n.set(dia, (n.get(dia) ?? 0) + 1);
    }
    return n;
  }, [eventos]);

  const [anio, m] = mes.split("-").map(Number);
  const primero = new Date(anio, m - 1, 1);
  const dias = new Date(anio, m, 0).getDate();
  // La semana parte el lunes.
  const vacios = (primero.getDay() + 6) % 7;
  const titulo = primero.toLocaleDateString("es-CL", { month: "long", year: "numeric" });
  const mover = (n: number) => setMes(diaDe(new Date(anio, m - 1 + n, 1).getTime()).slice(0, 7));

  return (
    <section className="calendario" aria-label="Calendario">
      <header>
        <button type="button" className="icono" aria-label="Mes anterior" onClick={() => mover(-1)}><ChevronLeft size={20} /></button>
        <strong aria-live="polite">{titulo[0].toUpperCase() + titulo.slice(1)}</strong>
        <button type="button" className="icono" aria-label="Mes siguiente" disabled={mes >= hoy.slice(0, 7)} onClick={() => mover(1)}><ChevronRight size={20} /></button>
      </header>
      <div className="calendario-dias">
        {SEMANA.map((d, i) => <span key={i} className="calendario-semana" aria-hidden="true">{d}</span>)}
        {Array.from({ length: dias }, (_, i) => {
          const dia = `${mes}-${String(i + 1).padStart(2, "0")}`;
          const n = cantidad.get(dia) ?? 0;
          return (
            <button
              key={dia} type="button" disabled={dia > hoy} style={i === 0 ? { gridColumnStart: vacios + 1 } : undefined}
              className={`${n ? "con-registros" : ""} ${dia === hoy ? "hoy" : ""}`} aria-pressed={dia === elegido}
              aria-label={`${nombreDia(dia)}: ${n === 1 ? "1 registro" : `${n} registros`}`} onClick={() => alElegir(dia)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="suave">Los días subrayados tienen algo anotado. Toca una fecha para verla.</p>
    </section>
  );
}
