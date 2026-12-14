"use client";

import { ScanLine } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { useTaller } from "@/lib/store";
import { fechaHora } from "@/lib/texto";
import type { Vehiculo } from "@/lib/tipos";

/** En la ficha: los escaneos de este vehículo y el botón para hacer uno nuevo. */
export function EscaneosDelVehiculo({ vehiculo }: { vehiculo: Vehiculo }) {
  const todos = useTaller((s) => s.escaneos);
  const suyos = useMemo(() => todos.filter((e) => e.vehiculo_id === vehiculo.id).sort((a, b) => b.creado_en.localeCompare(a.creado_en)), [todos, vehiculo.id]);
  return (
    <details className="panel" open={suyos.length > 0}>
      <summary>Escáner ({suyos.length})</summary>
      {suyos.length > 0 ? (
        <ul className="lista-codigo">
          {suyos.slice(0, 5).map((e) => (
            <li key={e.id}>
              <strong>{fechaHora(e.creado_en)}:</strong> {e.codigos.length ? e.codigos.map((c) => c.codigo).join(", ") : "sin códigos de falla"}
              {e.analisis?.resumen && <span className="suave"> · {e.analisis.resumen.split(/(?<=[.!?])\s/)[0]}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="suave">Todavía no hay escaneos de este vehículo.</p>
      )}
      <div className="fila-botones">
        <Link href={`/escaner?vehiculo=${vehiculo.id}`} className="boton claro"><ScanLine size={20} /> {suyos.length ? "Escanear de nuevo o ver los anteriores" : "Escanear este vehículo"}</Link>
      </div>
    </details>
  );
}
