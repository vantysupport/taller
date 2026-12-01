"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { sumaPagos } from "@/lib/cuentas";
import { diaDe, nombreDia, porDia } from "@/lib/historial";
import { useTaller } from "@/lib/store";
import { dinero, hoyISO } from "@/lib/texto";
import { nombreAuto } from "./FilaOrden";
import { Registros } from "./Historial";
import { Placa } from "./Piezas";
import { TextoTiempo, useAhora } from "./Tiempo";

const mover = (dia: string, n: number) => {
  const d = new Date(`${dia}T12:00:00`);
  d.setDate(d.getDate() + n);
  return diaDe(d.getTime());
};

/** Todo lo que se hizo un día, por vehículo. Solo para ver. */
export function DiaTaller({ dia, alElegir }: { dia: string; alElegir: (dia: string) => void }) {
  const { eventos, ordenes, vehiculos, clientes, trabajos, pagos, perfil } = useTaller();
  const ahora = useAhora();

  const grupos = useMemo(() => {
    const porOrden = new Map<string, typeof eventos>();
    for (const e of eventos) if (diaDe(e.creado_en) === dia) porOrden.set(e.orden_id, [...(porOrden.get(e.orden_id) ?? []), e]);
    // Aunque no tengan registros ese día, también cuentan los ingresos y los cobros.
    for (const o of ordenes) if (diaDe(o.creado_en) === dia && !porOrden.has(o.id)) porOrden.set(o.id, []);
    for (const p of pagos) if (diaDe(p.creado_en) === dia && !porOrden.has(p.orden_id)) porOrden.set(p.orden_id, []);
    return [...porOrden]
      .flatMap(([id, lista]) => {
        const orden = ordenes.find((o) => o.id === id);
        return orden ? [{ orden, lista: porDia(lista, false).flatMap((d) => d.eventos) }] : [];
      })
      .sort((a, b) => Date.parse(b.lista.at(-1)?.creado_en ?? b.orden.creado_en) - Date.parse(a.lista.at(-1)?.creado_en ?? a.orden.creado_en));
  }, [eventos, ordenes, pagos, dia]);

  const cobrado = sumaPagos(pagos.filter((p) => diaDe(p.creado_en) === dia));
  const hechos = trabajos.filter((t) => t.estado === "hecho" && t.hecho_en && diaDe(t.hecho_en) === dia).length;
  const autos = new Set(grupos.map((g) => g.orden.vehiculo_id)).size;
  const esHoy = dia === hoyISO();

  return (
    <section className="dia-taller">
      <div className="dia-cabecera">
        <h2>{esHoy ? `Hoy, ${nombreDia(dia).toLowerCase()}` : nombreDia(dia)}</h2>
        <div className="elegir-dos">
          <button type="button" className="boton claro" onClick={() => alElegir(mover(dia, -1))}><ChevronLeft size={24} /> Día anterior</button>
          <button type="button" className="boton claro" disabled={esHoy} onClick={() => alElegir(mover(dia, 1))}>Día siguiente <ChevronRight size={24} /></button>
        </div>
      </div>
      <dl className="cifras">
        <div><dt>Vehículos</dt><dd>{autos}</dd></div>
        <div><dt>Trabajos terminados</dt><dd>{hechos}</dd></div>
        <div><dt>Cobrado</dt><dd>{dinero(cobrado, perfil)}</dd></div>
      </dl>
      {grupos.length === 0 && <p className="nota">No hay nada anotado este día.</p>}
      {grupos.map(({ orden, lista }) => {
        const v = vehiculos.find((x) => x.id === orden.vehiculo_id);
        return (
          <article key={orden.id} className="panel dia-auto">
            <Link href={`/orden?id=${orden.id}&ver=historial`} className="fila">
              <Placa placa={v?.placa ?? null} />
              <span className="fila-texto">
                <strong>{nombreAuto(v)}</strong>
                <span>{clientes.find((c) => c.id === orden.cliente_id)?.nombre}</span>
                <TextoTiempo orden={orden} ahora={ahora} />
              </span>
              <span />
              <ChevronRight size={26} aria-hidden="true" />
            </Link>
            <Registros key={dia} eventos={lista} />
          </article>
        );
      })}
    </section>
  );
}
