"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { FilaPago } from "@/componentes/Cobros";
import { nombreAuto } from "@/componentes/FilaOrden";
import { FilaGasto, NuevoGasto } from "@/componentes/Gastos";
import { EstadoPago, Pestanas, Placa, Titulo } from "@/componentes/Piezas";
import { cuentaDeOrden, sumaPagos } from "@/lib/cuentas";
import { diaDe, nombreDia } from "@/lib/historial";
import { useTaller } from "@/lib/store";
import { capitalizar, dinero, hoyISO } from "@/lib/texto";
import { CATEGORIAS_GASTO, NOMBRE_CATEGORIA } from "@/lib/tipos";

const VISTAS = ["todo", "cobros", "gastos", "deudas"] as const;
type Vista = (typeof VISTAS)[number];

/** «2026-12» más o menos unos meses. */
function moverMes(mes: string, n: number): string {
  const [anio, m] = mes.split("-").map(Number);
  return diaDe(new Date(anio, m - 1 + n, 1).getTime()).slice(0, 7);
}
const nombreMes = (mes: string) => capitalizar(new Date(`${mes}-01T12:00:00`).toLocaleDateString("es-CL", { month: "long", year: "numeric" }));

/** Lo que entra y lo que sale, en una sola pantalla. */
function CobrosYGastos({ inicial }: { inicial: Vista }) {
  const { pagos, gastos, ordenes, trabajos, eventos, vehiculos, clientes, perfil } = useTaller();
  const [vista, setVista] = useState<Vista>(inicial);
  const hoy = hoyISO();
  const actual = hoy.slice(0, 7);
  const [mes, setMes] = useState(actual);

  const pagosMes = useMemo(() => pagos.filter((p) => diaDe(p.creado_en).startsWith(mes)), [pagos, mes]);
  const gastosMes = useMemo(() => gastos.filter((g) => diaDe(g.creado_en).startsWith(mes)), [gastos, mes]);
  /** Del más reciente al más antiguo, según la pestaña. */
  const movimientos = useMemo(
    () =>
      [
        ...(vista === "todo" || vista === "cobros" ? pagosMes.map((pago) => ({ id: `pago-${pago.id}`, fecha: pago.creado_en, pago, gasto: null })) : []),
        ...(vista === "todo" || vista === "gastos" ? gastosMes.map((gasto) => ({ id: `gasto-${gasto.id}`, fecha: gasto.creado_en, pago: null, gasto })) : []),
      ].sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)),
    [vista, pagosMes, gastosMes],
  );
  const dias = [...new Set(movimientos.map((m) => diaDe(m.fecha)))];
  const deudas = useMemo(
    () =>
      ordenes
        .filter((o) => o.estado !== "cancelado")
        .map((o) => ({ orden: o, cuenta: cuentaDeOrden(o, { trabajos, pagos, eventos }) }))
        .filter((x) => x.cuenta.total > 0 && x.cuenta.saldo > 0)
        .sort((a, b) => Date.parse(a.orden.creado_en) - Date.parse(b.orden.creado_en)),
    [ordenes, trabajos, pagos, eventos],
  );

  const cobrado = sumaPagos(pagosMes);
  const gastado = sumaPagos(gastosMes);
  const queda = cobrado - gastado;
  const porTipo = CATEGORIAS_GASTO.map((c) => [c, sumaPagos(gastosMes.filter((g) => g.categoria === c))] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const auto = (ordenId: string | null) => {
    const orden = ordenes.find((o) => o.id === ordenId);
    const v = vehiculos.find((x) => x.id === orden?.vehiculo_id);
    const c = clientes.find((x) => x.id === orden?.cliente_id);
    return { orden, v, texto: [c?.nombre, orden && `Orden ${orden.numero}`].filter(Boolean).join(" · ") };
  };
  const totalDia = (dia: string) => {
    const entro = sumaPagos(pagosMes.filter((p) => diaDe(p.creado_en) === dia));
    const salio = sumaPagos(gastosMes.filter((g) => diaDe(g.creado_en) === dia));
    if (vista === "cobros") return dinero(entro, perfil);
    if (vista === "gastos") return dinero(salio, perfil);
    return [entro > 0 && `Cobrado ${dinero(entro, perfil)}`, salio > 0 && `Gastado ${dinero(salio, perfil)}`].filter(Boolean).join(" · ");
  };

  return (
    <>
      <Titulo>Cobros y gastos</Titulo>
      <NuevoGasto />
      <section className="dia-cabecera">
        <h2 aria-live="polite">{nombreMes(mes)}</h2>
        <div className="elegir-dos">
          <button type="button" className="boton claro" onClick={() => setMes(moverMes(mes, -1))}><ChevronLeft size={24} /> Mes anterior</button>
          <button type="button" className="boton claro" disabled={mes >= actual} onClick={() => setMes(moverMes(mes, 1))}>Mes siguiente <ChevronRight size={24} /></button>
        </div>
      </section>
      <dl className="cifras">
        <div><dt>Cobrado en el mes</dt><dd>{dinero(cobrado, perfil)}</dd></div>
        <div><dt>Gastado en el mes</dt><dd>{dinero(gastado, perfil)}</dd></div>
        {gastosMes.length > 0 && <div><dt>{queda >= 0 ? "Te queda" : "Gastaste de más"}</dt><dd>{dinero(Math.abs(queda), perfil)}</dd></div>}
        {mes === actual && <div><dt>Cobrado hoy</dt><dd>{dinero(sumaPagos(pagosMes.filter((p) => diaDe(p.creado_en) === hoy)), perfil)}</dd></div>}
        <div><dt>Te deben en total</dt><dd>{dinero(deudas.reduce((n, x) => n + x.cuenta.saldo, 0), perfil)}</dd></div>
      </dl>
      <p className="suave">{gastosMes.length ? "Lo que te queda es lo cobrado menos los gastos anotados del mes. No calcula impuestos." : "Cuando anotes los gastos de este mes, verás cuánto te queda."}</p>

      <Pestanas
        nombre="Qué ver" actual={vista} alElegir={setVista}
        opciones={[{ valor: "todo", texto: "Todo" }, { valor: "cobros", texto: "Cobros" }, { valor: "gastos", texto: "Gastos" }, { valor: "deudas", texto: `Te deben (${deudas.length})` }]}
      />

      {vista === "deudas" ? (
        <section className="seccion">
          <p className="suave">Son todas las deudas, también las de otros meses. Para registrar un pago, toca el vehículo.</p>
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
        </section>
      ) : (
        <>
          {vista === "gastos" && porTipo.length > 1 && (
            <section className="panel">
              <h2>En qué se gastó</h2>
              <ul className="gastos-tipo">{porTipo.map(([c, n]) => <li key={c}><span>{NOMBRE_CATEGORIA[c]}</span><strong>{dinero(n, perfil)}</strong></li>)}</ul>
            </section>
          )}
          <section className="panel">
            {movimientos.length === 0 && (
              <p className="suave">{vista === "cobros" ? "No hay cobros en este mes." : vista === "gastos" ? "No hay gastos anotados en este mes." : "No hay cobros ni gastos en este mes."}</p>
            )}
            {dias.map((dia) => (
              <section key={dia} className="dia-cobros">
                <h3><Link href={`/historial?fecha=${dia}`}>{nombreDia(dia)}</Link> <span>{totalDia(dia)}</span></h3>
                <ul className="pagos">
                  {movimientos.filter((m) => diaDe(m.fecha) === dia).map((m) => {
                    const { orden, v, texto } = auto(m.pago ? m.pago.orden_id : m.gasto.orden_id);
                    const enlace = orden && <Link href={`/orden?id=${orden.id}&ver=cobros`}>{nombreAuto(v)} · {texto}</Link>;
                    return m.pago
                      ? <FilaPago key={m.id} pago={m.pago} perfil={perfil} conTipo={vista === "todo"}>{enlace}</FilaPago>
                      : <FilaGasto key={m.id} gasto={m.gasto} conTipo={vista === "todo"}>{enlace}</FilaGasto>;
                  })}
                </ul>
              </section>
            ))}
          </section>
        </>
      )}
    </>
  );
}

function Contenido() {
  const pedida = useSearchParams().get("ver");
  const inicial = VISTAS.find((v) => v === pedida) ?? "todo";
  // Si se llega con otro enlace, se abre esa parte.
  return <CobrosYGastos key={inicial} inicial={inicial} />;
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando…</p>}>
      <Contenido />
    </Suspense>
  );
}
