"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FichaVehiculo } from "@/componentes/FichaVehiculo";
import { nombreAuto, prepararIngreso } from "@/componentes/FilaOrden";
import { Placa } from "@/componentes/Piezas";
import { estaActiva, ordenesDe } from "@/lib/busqueda";
import { useTaller } from "@/lib/store";

/** La misma ficha, en la visita sin terminar o, si no hay, en la última. */
function Contenido() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const { ordenes, vehiculos, clientes } = useTaller();
  const vehiculo = vehiculos.find((v) => v.id === id);
  const visitas = vehiculo ? ordenesDe(vehiculo.id, ordenes) : [];
  const orden = visitas.find(estaActiva) ?? visitas[0];
  const cliente = clientes.find((c) => c.id === (orden?.cliente_id ?? vehiculo?.cliente_id));

  if (!vehiculo || !cliente) {
    return (
      <div className="vacio">
        <h1>No encontramos ese vehículo</h1>
        <p>Puede que se haya eliminado.</p>
        <Link className="boton" href="/vehiculos">Ver los vehículos</Link>
      </div>
    );
  }
  if (orden) return <FichaVehiculo orden={orden} vehiculo={vehiculo} cliente={cliente} />;
  return (
    <div className="vacio">
      <Placa placa={vehiculo.placa} />
      <h1>{nombreAuto(vehiculo)}</h1>
      <p>De {cliente.nombre}. No tiene visitas registradas.</p>
      <button type="button" className="boton" onClick={() => prepararIngreso(cliente, vehiculo) && router.push("/nueva")}><Plus size={22} /> Nuevo ingreso</button>
    </div>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando el vehículo…</p>}>
      <Contenido />
    </Suspense>
  );
}
