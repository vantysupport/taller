"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Buscador } from "@/componentes/Buscador";
import { FilaOrden, nombreAuto } from "@/componentes/FilaOrden";
import { Pestanas, Placa, Titulo } from "@/componentes/Piezas";
import { useAhora } from "@/componentes/Tiempo";
import { useTaller } from "@/lib/store";
import { fechaCorta } from "@/lib/texto";
import type { EstadoOrden, Orden } from "@/lib/tipos";

const POR_VEZ = 30;

/** Los recibidos, los terminados y todos los que han venido. */
export default function Pagina() {
  const { ordenes, vehiculos, clientes } = useTaller();
  const ahora = useAhora();
  const [lista, setLista] = useState<EstadoOrden | "todos">("recibido");
  const [cuantos, setCuantos] = useState(POR_VEZ);

  const recibidas = useMemo(() => ordenes.filter((o) => o.estado === "recibido").sort((a, b) => b.numero - a.numero), [ordenes]);
  const terminadas = useMemo(() => ordenes.filter((o) => o.estado === "terminado").sort((a, b) => b.numero - a.numero), [ordenes]);
  const visibles = lista === "recibido" ? recibidas : terminadas;
  const todos = useMemo(() => {
    const ultima = new Map<string, Orden>();
    for (const o of ordenes) if (o.numero > (ultima.get(o.vehiculo_id)?.numero ?? -1)) ultima.set(o.vehiculo_id, o);
    return vehiculos.map((v) => ({ v, ultima: ultima.get(v.id) })).sort((a, b) => (b.ultima?.numero ?? 0) - (a.ultima?.numero ?? 0));
  }, [ordenes, vehiculos]);

  return (
    <>
      <Titulo>Vehículos</Titulo>
      <Buscador />
      <Pestanas
        nombre="Qué vehículos ver" actual={lista} alElegir={(l) => { setLista(l); setCuantos(POR_VEZ); }}
        opciones={[{ valor: "recibido", texto: `Recibidos (${recibidas.length})` }, { valor: "terminado", texto: `Terminados (${terminadas.length})` }, { valor: "todos", texto: `Todos (${vehiculos.length})` }]}
      />
      {lista !== "todos" ? (
        <div className="filas">
          {visibles.length === 0 && <p className="suave">{lista === "recibido" ? "No hay vehículos sin terminar." : "Todavía no hay trabajos terminados."}</p>}
          {visibles.slice(0, cuantos).map((o) => <FilaOrden key={o.id} orden={o} ahora={ahora} conFecha={lista === "terminado"} />)}
          {visibles.length > cuantos && <button type="button" className="boton claro" onClick={() => setCuantos(cuantos + POR_VEZ)}>Ver más</button>}
        </div>
      ) : (
        <div className="filas">
          {todos.length === 0 && <p className="suave">Todavía no hay vehículos.</p>}
          {todos.slice(0, cuantos).map(({ v, ultima }) => (
            <Link key={v.id} href={`/vehiculo?id=${v.id}&ver=historial`} className="fila">
              <Placa placa={v.placa} />
              <span className="fila-texto">
                <strong>{nombreAuto(v)}</strong>
                <span>{clientes.find((c) => c.id === v.cliente_id)?.nombre}</span>
              </span>
              <span className="fila-lado suave">{ultima ? `Última visita: ${fechaCorta(ultima.creado_en)}` : "Sin visitas"}</span>
              <ChevronRight size={26} aria-hidden="true" />
            </Link>
          ))}
          {todos.length > cuantos && <button type="button" className="boton claro" onClick={() => setCuantos(cuantos + POR_VEZ)}>Ver más vehículos</button>}
        </div>
      )}
    </>
  );
}
