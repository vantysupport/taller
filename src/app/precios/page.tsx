"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Combo } from "@/componentes/Combo";
import { Dictar } from "@/componentes/Dictar";
import { Titulo } from "@/componentes/Piezas";
import { agruparPrecios, buscarPrecios, referencias, type GrupoPrecios } from "@/lib/precios";
import { useTaller } from "@/lib/store";
import { dinero, fechaCorta, normalizar } from "@/lib/texto";
import type { Perfil } from "@/lib/tipos";

const POR_VEZ = 30;

function Grupo({ grupo: g, perfil }: { grupo: GrupoPrecios; perfil: Perfil }) {
  return (
    <details className="panel">
      <summary>
        <span className="fila-texto">
          <strong>{g.titulo}</strong>
          <span>{g.marca}</span>
          <span>Último precio: <strong>{dinero(g.ultimo.total, perfil)}</strong></span>
        </span>
      </summary>
      {g.veces > 1 && (
        <dl className="cifras">
          <div><dt>Más bajo</dt><dd>{dinero(g.minimo, perfil)}</dd></div>
          <div><dt>Más alto</dt><dd>{dinero(g.maximo, perfil)}</dd></div>
          <div><dt>Veces</dt><dd>{g.veces}</dd></div>
        </dl>
      )}
      <ul className="lista-simple">
        {g.lista.map((r) => (
          <li key={r.trabajoId}>
            <span className="fila-texto">
              <strong>{dinero(r.total, perfil)}</strong>
              <span>{[r.marca, r.modelo, r.anio].filter(Boolean).join(" ")}, {fechaCorta(r.fecha)}</span>
              <small className="suave">
                {r.desglose ? `Mano de obra: ${dinero(r.desglose.mano_obra, perfil)}. Repuestos: ${dinero(r.desglose.repuestos, perfil)}.` : "Precio de toda la visita, sin desglose."}
              </small>
            </span>
            <Link href={`/orden?id=${r.ordenId}&ver=trabajo`} className="boton texto" aria-label={`Ver la visita del ${fechaCorta(r.fecha)}`}>Ver</Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Contenido() {
  const inicial = useSearchParams().get("q") ?? "";
  const { ordenes, trabajos, vehiculos, perfil } = useTaller();
  const [consulta, setConsulta] = useState(inicial);
  const [marca, setMarca] = useState("");
  const [cuantos, setCuantos] = useState(POR_VEZ);
  // El asistente puede cambiar la búsqueda con la página ya abierta.
  useEffect(() => {
    setConsulta(inicial);
    setMarca("");
  }, [inicial]);

  const todas = useMemo(() => referencias({ ordenes, trabajos, vehiculos }), [ordenes, trabajos, vehiculos]);
  const marcas = useMemo(() => {
    const unicas = new Map(todas.map((r) => [normalizar(r.marca), r.marca]));
    return [{ valor: "", texto: "Todas las marcas" }, ...[...unicas.values()].sort((a, b) => a.localeCompare(b, "es")).map((m) => ({ valor: m, texto: m }))];
  }, [todas]);
  const grupos = useMemo(
    () => agruparPrecios(buscarPrecios(consulta, todas).filter((r) => !marca || normalizar(r.marca) === normalizar(marca))),
    [consulta, todas, marca],
  );

  return (
    <>
      <Titulo>Precios</Titulo>
      <p>Lo que has cobrado por cada trabajo, según la marca. Úsalo como referencia: revisa la fecha, porque los precios cambian.</p>
      {todas.length === 0 ? (
        <div className="vacio">
          <h2>Todavía no hay precios guardados</h2>
          <p>Abre un vehículo, pon el precio de un trabajo y márcalo como hecho. Aparecerá aquí solo.</p>
          <Link href="/vehiculos" className="boton">Ver los vehículos</Link>
        </div>
      ) : (
        <>
          <div className="busqueda">
            <div className="agregar">
              <label className="buscador">
                <Search size={26} aria-hidden="true" />
                <input type="search" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder="Ej.: pastillas" aria-label="Buscar un trabajo, marca o modelo" />
              </label>
              <Dictar compacto etiqueta="Buscar un precio hablando" alTexto={(t) => setConsulta(t.replace(/[.!?¿¡]+/g, "").trim())} />
            </div>
            <Combo etiqueta="Marca" estricto valor={marca} opciones={marcas} alCambiar={setMarca} />
          </div>
          {grupos.length === 0 && <p className="nota">No hay precios con esa búsqueda. Prueba con menos palabras u otra marca.</p>}
          <div className="filas">{grupos.slice(0, cuantos).map((g) => <Grupo key={g.id} grupo={g} perfil={perfil} />)}</div>
          {grupos.length > cuantos && <button type="button" className="boton claro" onClick={() => setCuantos(cuantos + POR_VEZ)}>Ver más precios</button>}
          <p className="suave">Solo aparecen los trabajos terminados y con precio. Si una visita tuvo un solo trabajo, también se usa su precio acordado.</p>
        </>
      )}
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando los precios…</p>}>
      <Contenido />
    </Suspense>
  );
}
