"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FilaPago } from "@/componentes/Cobros";
import { nombreAuto } from "@/componentes/FilaOrden";
import { EstadoPago, Pestanas, Placa, Titulo } from "@/componentes/Piezas";
import { cuentaDeOrden, sumaPagos } from "@/lib/cuentas";
import { diaDe, nombreDia } from "@/lib/historial";
import { useTaller } from "@/lib/store";
import { dinero, hoyISO } from "@/lib/texto";
import type { Pago } from "@/lib/tipos";

const POR_VEZ = 50;

export default function Pagina() {
  const { pagos, ordenes, trabajos, eventos, vehiculos, clientes, perfil } = useTaller();
  const [vista, setVista] = useState<"deudas" | "pagos">("deudas");
  const [cuantos, setCuantos] = useState(POR_VEZ);
  const hoy = hoyISO();

  const recientes = useMemo(() => [...pagos].sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en)), [pagos]);
  const dias = useMemo(() => {
    const grupos = new Map<string, Pago[]>();
    for (const p of recientes.slice(0, cuantos)) grupos.set(diaDe(p.creado_en), [...(grupos.get(diaDe(p.creado_en)) ?? []), p]);
    return [...grupos.keys()];
  }, [recientes, cuantos]);
  const deudas = useMemo(
    () =>
      ordenes
        .filter((o) => o.estado !== "cancelado")
        .map((o) => ({ orden: o, cuenta: cuentaDeOrden(o, { trabajos, pagos, eventos }) }))
        .filter((x) => x.cuenta.total > 0 && x.cuenta.saldo > 0)
        .sort((a, b) => Date.parse(a.orden.creado_en) - Date.parse(b.orden.creado_en)),
    [ordenes, trabajos, pagos, eventos],
  );

  const auto = (ordenId: string) => {
    const orden = ordenes.find((o) => o.id === ordenId);
    const v = vehiculos.find((x) => x.id === orden?.vehiculo_id);
    const c = clientes.find((x) => x.id === orden?.cliente_id);
    return { orden, v, texto: [c?.nombre, orden && `Orden ${orden.numero}`].filter(Boolean).join(" · ") };
  };
  const total = (filtro: (dia: string) => boolean) => dinero(sumaPagos(pagos.filter((p) => filtro(diaDe(p.creado_en)))), perfil);

  return (
    <>
      <Titulo>Cobros</Titulo>
      <dl className="cifras">
        <div><dt>Cobrado hoy</dt><dd>{total((d) => d === hoy)}</dd></div>
        <div><dt>Cobrado este mes</dt><dd>{total((d) => d.startsWith(hoy.slice(0, 7)))}</dd></div>
        <div><dt>Te deben</dt><dd>{dinero(deudas.reduce((n, x) => n + x.cuenta.saldo, 0), perfil)}</dd></div>
      </dl>
      <Pestanas
        nombre="Qué cobros ver" actual={vista} alElegir={setVista}
        opciones={[{ valor: "deudas", texto: `Te deben (${deudas.length})` }, { valor: "pagos", texto: "Pagos recibidos" }]}
      />
      {vista === "deudas" ? (
        <section className="seccion">
          {deudas.length === 0 && <p className="nota">No hay pagos pendientes.</p>}
          <div className="filas">
            {deudas.map(({ orden, cuenta }) => {
              const { v, texto } = auto(orden.id);
              return (
                <Link key={orden.id} href={`/orden?id=${orden.id}&ver=cobros`} className="fila">
                  <Placa placa={v?.placa ?? null} />
                  <span className="fila-texto"><strong>{nombreAuto(v)}</strong><span>{texto}</span></span>
                  <span className="fila-lado"><EstadoPago cuenta={cuenta} perfil={perfil} /></span>
                  <ChevronRight size={26} aria-hidden="true" />
                </Link>
              );
            })}
          </div>
          <p className="suave">Para registrar un pago, toca el vehículo.</p>
        </section>
      ) : (
        <section className="panel">
          {recientes.length === 0 && <p className="suave">Todavía no hay pagos.</p>}
          {dias.map((dia) => (
            <section key={dia} className="dia-cobros">
              <h3><Link href={`/historial?fecha=${dia}`}>{nombreDia(dia)}</Link> <span>{total((d) => d === dia)}</span></h3>
              <ul className="pagos">
                {recientes.slice(0, cuantos).filter((p) => diaDe(p.creado_en) === dia).map((p) => {
                  const { v, texto } = auto(p.orden_id);
                  return <FilaPago key={p.id} pago={p} perfil={perfil}><Link href={`/orden?id=${p.orden_id}&ver=cobros`}>{nombreAuto(v)} · {texto}</Link></FilaPago>;
                })}
              </ul>
            </section>
          ))}
          {recientes.length > cuantos && <button type="button" className="boton claro" onClick={() => setCuantos(cuantos + POR_VEZ)}>Ver más pagos</button>}
        </section>
      )}
    </>
  );
}
