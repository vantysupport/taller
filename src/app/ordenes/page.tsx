"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Combo } from "@/componentes/Combo";
import { FilaOrden } from "@/componentes/FilaOrden";
import { Titulo } from "@/componentes/Piezas";
import { useAhora } from "@/componentes/Tiempo";
import { buscarOrdenes, useTaller } from "@/lib/store";
import { ESTADOS, NOMBRE_ESTADO, type EstadoOrden } from "@/lib/tipos";

const POR_PAGINA = 30;

function Lista() {
  const inicial = useSearchParams().get("q") ?? "";
  const { ordenes, clientes, vehiculos } = useTaller();
  const ahora = useAhora();
  const [consulta, setConsulta] = useState(inicial);
  const [estado, setEstado] = useState<EstadoOrden | "">("");
  const [cuantas, setCuantas] = useState(POR_PAGINA);
  useEffect(() => setConsulta(inicial), [inicial]);
  // «Cancelado» solo aparece si hay alguna, para poder encontrarla.
  const opciones = useMemo(() => {
    const filtros: EstadoOrden[] = ordenes.some((o) => o.estado === "cancelado") ? [...ESTADOS, "cancelado"] : [...ESTADOS];
    return [{ valor: "", texto: "Todas" }, ...filtros.map((e) => ({ valor: e, texto: NOMBRE_ESTADO[e] }))];
  }, [ordenes]);

  const halladas = useMemo(
    () => buscarOrdenes(consulta, { ordenes, clientes, vehiculos }).filter((o) => !estado || o.estado === estado),
    [consulta, estado, ordenes, clientes, vehiculos],
  );

  return (
    <>
      <Titulo>Todas las órdenes</Titulo>
      <div className="filtros">
        <label className="buscador">
          <Search size={26} aria-hidden="true" />
          <input type="search" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder="Número, patente o nombre" aria-label="Buscar órdenes" />
        </label>
        <Combo
          etiqueta="Filtrar por etapa" ocultarEtiqueta estricto valor={estado} opciones={opciones}
          alCambiar={(e) => setEstado(e as EstadoOrden | "")}
        />
      </div>
      {halladas.length === 0 ? (
        <div className="vacio">
          <h2>{ordenes.length ? "No hay órdenes con esa búsqueda" : "Todavía no hay órdenes"}</h2>
          {!ordenes.length && <Link href="/nueva" className="boton">Nuevo ingreso</Link>}
        </div>
      ) : (
        <div className="filas">{halladas.slice(0, cuantas).map((o) => <FilaOrden key={o.id} orden={o} ahora={ahora} conFecha />)}</div>
      )}
      {halladas.length > cuantas && <button type="button" className="boton claro" onClick={() => setCuantas(cuantas + POR_PAGINA)}>Ver más órdenes</button>}
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando órdenes…</p>}>
      <Lista />
    </Suspense>
  );
}
