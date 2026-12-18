"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

/** Un número que sube de 0 a su valor al aparecer (sin animación si la persona la desactivó en su equipo). */
export function Contador({ valor, formato = (n) => String(Math.round(n)) }: { valor: number; formato?: (n: number) => string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !valor) {
      setN(valor);
      return;
    }
    let cuadro = 0;
    const inicio = performance.now();
    const paso = (t: number) => {
      const avance = Math.min(1, (t - inicio) / 700);
      setN(valor * (1 - (1 - avance) ** 3));
      if (avance < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);
  return <>{formato(n)}</>;
}

/** Tarjeta de una cifra: nombre arriba, ícono de color a la derecha, el número grande y una línea de detalle. */
export function Indicador({ href, titulo, valor, detalle, Icono, tono = "azul", destacado = false }: {
  href: string; titulo: string; valor: ReactNode; detalle: string; Icono: LucideIcon; tono?: "azul" | "verde" | "ambar" | "violeta" | "rojo"; destacado?: boolean;
}) {
  return (
    <Link href={href} className={`indicador tono-${tono}${destacado ? " destacado" : ""}`}>
      <span className="indicador-arriba">
        <span className="indicador-titulo">{titulo}</span>
        <span className="indicador-icono"><Icono aria-hidden="true" /></span>
      </span>
      <strong className="indicador-valor">{valor}</strong>
      <span className="indicador-detalle">{detalle}</span>
    </Link>
  );
}

/** Reloj grande del inicio. */
export function Reloj() {
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    setAhora(new Date());
    const id = setInterval(() => setAhora(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  if (!ahora) return <span className="reloj" aria-hidden="true" />;
  return <time className="reloj" dateTime={ahora.toISOString()}>{ahora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}</time>;
}

export interface DiaGrafico { dia: string; nombre: string; a: number; b: number }

/** Barras de los últimos días: dos series (por ejemplo, ingresados y entregados). */
export function GraficoSemana({ dias, nombreA, nombreB }: { dias: DiaGrafico[]; nombreA: string; nombreB: string }) {
  const max = Math.max(1, ...dias.flatMap((d) => [d.a, d.b]));
  const total = dias.reduce((n, d) => n + d.a + d.b, 0);
  return (
    <div className="grafico-semana">
      <p className="grafico-leyenda">
        <span className="serie-a">{nombreA}</span>
        <span className="serie-b">{nombreB}</span>
      </p>
      {total === 0 && <p className="grafico-vacio">Sin movimiento esta semana</p>}
      <ol className="grafico-barras">
        {dias.map((d, i) => (
          <li key={d.dia} aria-label={`${d.nombre}: ${d.a} ${nombreA.toLowerCase()}, ${d.b} ${nombreB.toLowerCase()}`}>
            <span className="grafico-par">
              <span className="barra serie-a" style={{ height: `${(d.a / max) * 100}%`, animationDelay: `${i * 60}ms` }}>{d.a > 0 && <b>{d.a}</b>}</span>
              <span className="barra serie-b" style={{ height: `${(d.b / max) * 100}%`, animationDelay: `${i * 60 + 30}ms` }}>{d.b > 0 && <b>{d.b}</b>}</span>
            </span>
            <span className={`grafico-dia${i === dias.length - 1 ? " hoy" : ""}`}>{d.nombre}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
