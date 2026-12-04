"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { buscar, ordenesDe, tipoDeCliente, type Resultado } from "@/lib/busqueda";
import { leerPatente } from "@/lib/guia";
import { useTaller } from "@/lib/store";
import { fechaCorta } from "@/lib/texto";
import { Dictar } from "./Dictar";
import { nombreAuto } from "./FilaOrden";
import { CaritaCliente, InsigniaCliente, Placa } from "./Piezas";

const MAXIMO = 10;

/** Busca por patente, vehículo, cliente o teléfono. Con `alElegir` devuelve el resultado en vez de abrir su historial. */
export function Buscador({ inicial = "", alElegir }: { inicial?: string; alElegir?: (r: Resultado) => void }) {
  const router = useRouter();
  const { vehiculos, clientes, ordenes } = useTaller();
  const [consulta, setConsulta] = useState(inicial);
  // El asistente puede cambiar la búsqueda con la página ya abierta.
  useEffect(() => setConsulta(inicial), [inicial]);

  const hallados = useMemo(() => buscar(consulta, { vehiculos, clientes, ordenes }), [consulta, vehiculos, clientes, ordenes]);
  const enlace = (r: Resultado) => (r.vehiculo ? `/vehiculo?id=${r.vehiculo.id}&ver=historial` : `/clientes?q=${encodeURIComponent(r.cliente.nombre)}`);

  return (
    <div className="busqueda">
      <form
        role="search"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!hallados[0]) return;
          if (alElegir) alElegir(hallados[0]);
          else router.push(enlace(hallados[0]));
        }}
      >
        <label className="buscador">
          <Search size={26} aria-hidden="true" />
          <input type="search" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder="Patente o nombre" aria-label="Buscar por patente, vehículo, cliente o teléfono" />
        </label>
        <Dictar compacto etiqueta="Buscar hablando" alTexto={(t) => setConsulta(leerPatente(t) ?? t.replace(/^\s*(?:busca|buscar)\s+/i, "").replace(/[.!?¿¡]+/g, "").trim())} />
      </form>
      {consulta.trim() && (
        <div className="filas" aria-live="polite">
          {hallados.length === 0 && <p className="nota">No encontramos «{consulta.trim()}». Revisa cómo está escrito o prueba con otro dato.</p>}
          {hallados.slice(0, MAXIMO).map((r) => {
            const ultima = r.vehiculo && ordenesDe(r.vehiculo.id, ordenes)[0];
            const contenido = (
              <>
                <Placa placa={r.vehiculo?.placa ?? null} />
                <span className="fila-texto">
                  <strong>{r.vehiculo ? nombreAuto(r.vehiculo) : "Cliente sin vehículos"}</strong>
                  <span>{r.cliente.nombre} · {r.cliente.telefono}</span>
                  {ultima && <small className="suave">Última visita: {fechaCorta(ultima.creado_en)}</small>}
                </span>
                <span className="fila-lado"><InsigniaCliente tipo={tipoDeCliente(r.cliente, ordenes)} /><CaritaCliente calificacion={r.cliente.calificacion} /></span>
                <ChevronRight size={26} aria-hidden="true" />
              </>
            );
            return alElegir
              ? <button key={r.clave} type="button" className="fila" onClick={() => alElegir(r)}>{contenido}</button>
              : <Link key={r.clave} href={enlace(r)} className="fila">{contenido}</Link>;
          })}
          {hallados.length > MAXIMO && <p className="suave">Hay {hallados.length - MAXIMO} más. Escribe algo más para encontrarlo.</p>}
        </div>
      )}
    </div>
  );
}
