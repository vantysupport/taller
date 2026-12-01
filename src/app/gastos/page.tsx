"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { nombreAuto } from "@/componentes/FilaOrden";
import { FilaGasto, NuevoGasto } from "@/componentes/Gastos";
import { Titulo } from "@/componentes/Piezas";
import { sumaPagos } from "@/lib/cuentas";
import { diaDe, nombreDia } from "@/lib/historial";
import { useTaller } from "@/lib/store";
import { capitalizar, dinero, hoyISO } from "@/lib/texto";
import { CATEGORIAS_GASTO, NOMBRE_CATEGORIA } from "@/lib/tipos";

/** «2026-12» más o menos unos meses. */
function moverMes(mes: string, n: number): string {
  const [anio, m] = mes.split("-").map(Number);
  return diaDe(new Date(anio, m - 1 + n, 1).getTime()).slice(0, 7);
}
const nombreMes = (mes: string) => capitalizar(new Date(`${mes}-01T12:00:00`).toLocaleDateString("es-CL", { month: "long", year: "numeric" }));

export default function Pagina() {
  const { gastos, pagos, ordenes, vehiculos, perfil } = useTaller();
  const actual = hoyISO().slice(0, 7);
  const [mes, setMes] = useState(actual);

  const delMes = useMemo(
    () => gastos.filter((g) => diaDe(g.creado_en).startsWith(mes)).sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en)),
    [gastos, mes],
  );
  const dias = [...new Set(delMes.map((g) => diaDe(g.creado_en)))];
  const gastado = sumaPagos(delMes);
  const cobrado = sumaPagos(useMemo(() => pagos.filter((p) => diaDe(p.creado_en).startsWith(mes)), [pagos, mes]));
  const queda = cobrado - gastado;
  const porTipo = CATEGORIAS_GASTO.map((c) => [c, sumaPagos(delMes.filter((g) => g.categoria === c))] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <Titulo>Gastos</Titulo>
      <NuevoGasto />
      <section className="dia-cabecera">
        <h2 aria-live="polite">{nombreMes(mes)}</h2>
        <div className="elegir-dos">
          <button type="button" className="boton claro" onClick={() => setMes(moverMes(mes, -1))}><ChevronLeft size={24} /> Mes anterior</button>
          <button type="button" className="boton claro" disabled={mes >= actual} onClick={() => setMes(moverMes(mes, 1))}>Mes siguiente <ChevronRight size={24} /></button>
        </div>
      </section>
      <dl className="cifras">
        <div><dt>Cobrado</dt><dd>{dinero(cobrado, perfil)}</dd></div>
        <div><dt>Gastado</dt><dd>{dinero(gastado, perfil)}</dd></div>
        {delMes.length > 0 && <div><dt>{queda >= 0 ? "Te queda" : "Gastaste de más"}</dt><dd>{dinero(Math.abs(queda), perfil)}</dd></div>}
      </dl>
      <p className="suave">{delMes.length ? "El resultado es lo cobrado menos los gastos anotados. No calcula impuestos." : "Cuando anotes los gastos de este mes, verás cuánto te queda."}</p>

      {porTipo.length > 1 && (
        <section className="panel">
          <h2>En qué se gastó</h2>
          <ul className="gastos-tipo">{porTipo.map(([c, n]) => <li key={c}><span>{NOMBRE_CATEGORIA[c]}</span><strong>{dinero(n, perfil)}</strong></li>)}</ul>
        </section>
      )}

      <section className="panel">
        <h2>Gastos del mes</h2>
        {delMes.length === 0 && <p className="suave">No hay gastos anotados en este mes.</p>}
        {dias.map((dia) => {
          const suyos = delMes.filter((g) => diaDe(g.creado_en) === dia);
          return (
            <section key={dia} className="dia-cobros">
              <h3><span>{nombreDia(dia)}</span> <span>{dinero(sumaPagos(suyos), perfil)}</span></h3>
              <ul className="pagos">
                {suyos.map((g) => {
                  const orden = ordenes.find((o) => o.id === g.orden_id);
                  return (
                    <FilaGasto key={g.id} gasto={g}>
                      {orden && <Link href={`/orden?id=${orden.id}&ver=cobros`}>{nombreAuto(vehiculos.find((v) => v.id === orden.vehiculo_id))} · Orden {orden.numero}</Link>}
                    </FilaGasto>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </section>
    </>
  );
}
