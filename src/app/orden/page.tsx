"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FichaVehiculo } from "@/componentes/FichaVehiculo";
import { useTaller } from "@/lib/store";

/** La ficha del vehículo, en una visita en particular. */
function Contenido() {
  const id = useSearchParams().get("id");
  const { ordenes, vehiculos, clientes } = useTaller();
  const orden = ordenes.find((o) => o.id === id);
  const vehiculo = vehiculos.find((v) => v.id === orden?.vehiculo_id);
  const cliente = clientes.find((c) => c.id === orden?.cliente_id);
  if (orden && vehiculo && cliente) return <FichaVehiculo orden={orden} vehiculo={vehiculo} cliente={cliente} />;
  return (
    <div className="vacio">
      <h1>No encontramos esa orden</h1>
      <p>Puede que se haya eliminado.</p>
      <Link className="boton" href="/vehiculos">Ver los vehículos</Link>
    </div>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando…</p>}>
      <Contenido />
    </Suspense>
  );
}
