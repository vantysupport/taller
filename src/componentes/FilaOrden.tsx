"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { tipoDeCliente } from "@/lib/busqueda";
import { cuentaDeOrden } from "@/lib/cuentas";
import { fichaIniciada } from "@/lib/guia";
import { limpiarFicha, usarCliente, usarVehiculo, useTaller } from "@/lib/store";
import { fechaCorta } from "@/lib/texto";
import { NOMBRE_TIPO_CLIENTE, type Cliente, type Orden, type Vehiculo } from "@/lib/tipos";
import { Estado, EstadoPago, Placa } from "./Piezas";
import { TextoTiempo } from "./Tiempo";

/** Prepara un ingreso con datos registrados. Devuelve false si se prefirió conservar lo que había sin guardar. */
export function prepararIngreso(cliente: Cliente, vehiculo?: Vehiculo): boolean {
  const s = useTaller.getState();
  if ((fichaIniciada(s.ficha) || s.fotosFicha.length) && !window.confirm("Hay un ingreso sin guardar. ¿Borrarlo y empezar este?")) return false;
  limpiarFicha();
  if (vehiculo) usarVehiculo(vehiculo, cliente);
  else usarCliente(cliente);
  return true;
}

export const nombreAuto = (v: Pick<Vehiculo, "marca" | "modelo" | "anio"> | null | undefined) =>
  v ? [v.marca, v.modelo, v.anio].filter(Boolean).join(" ") : "Vehículo";

/** Una visita en una línea: vehículo, cliente, estado y pago. Se ve igual en todas las pantallas. */
export function FilaOrden({ orden, ahora, conFecha = false }: { orden: Orden; ahora: number; conFecha?: boolean }) {
  const { vehiculos, clientes, trabajos, pagos, eventos, ordenes, perfil } = useTaller();
  const vehiculo = vehiculos.find((v) => v.id === orden.vehiculo_id);
  const cliente = clientes.find((c) => c.id === orden.cliente_id);
  const suyos = trabajos.filter((t) => t.orden_id === orden.id);
  const cuenta = cuentaDeOrden(orden, { trabajos: suyos, pagos, eventos });
  return (
    <Link href={`/orden?id=${orden.id}`} className="fila">
      <Placa placa={vehiculo?.placa ?? null} />
      <span className="fila-texto">
        <strong>{nombreAuto(vehiculo)}</strong>
        {cliente && <span>{cliente.nombre}</span>}
        {cliente && <small className="suave">{NOMBRE_TIPO_CLIENTE[tipoDeCliente(cliente, ordenes)]}{conFecha ? ` · Orden ${orden.numero} · ${fechaCorta(orden.creado_en)}` : ""}</small>}
        {orden.estado === "recibido" && <TextoTiempo orden={orden} ahora={ahora} />}
      </span>
      <span className="fila-lado">
        {suyos.some((t) => t.urgente && t.estado !== "hecho") && <span className="urgente">Urgente</span>}
        <Estado estado={orden.estado} />
        <EstadoPago cuenta={cuenta} perfil={perfil} />
      </span>
      <ChevronRight size={26} aria-hidden="true" />
    </Link>
  );
}
