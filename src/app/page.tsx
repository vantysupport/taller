"use client";

import { CalendarClock, ChevronRight, Mic, NotebookPen, SquarePen, Wallet } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { Buscador } from "@/componentes/Buscador";
import { FilaOrden, nombreAuto } from "@/componentes/FilaOrden";
import { Placa } from "@/componentes/Piezas";
import { useAhora } from "@/componentes/Tiempo";
import { estaActiva } from "@/lib/busqueda";
import { cuentaDeOrden } from "@/lib/cuentas";
import { pendientes, personaDe, vehiculoDe } from "@/lib/citas";
import { textoCuando } from "@/lib/cuando";
import { diaDe, esImportante } from "@/lib/historial";
import { pedirGuia } from "@/lib/panel";
import { useTaller } from "@/lib/store";
import { capitalizar, dinero, hoyISO, soloHora } from "@/lib/texto";

const EN_INICIO = 3;

function Inicio() {
  const consulta = useSearchParams().get("q") ?? "";
  const { ordenes, vehiculos, clientes, trabajos, pagos, eventos, citas, perfil } = useTaller();
  const ahora = useAhora();
  const activas = useMemo(() => ordenes.filter(estaActiva).sort((a, b) => b.numero - a.numero), [ordenes]);
  const porVenir = useMemo(() => pendientes(citas), [citas]);
  const deHoy = useMemo(() => {
    const hoy = hoyISO();
    return eventos.filter((e) => esImportante(e) && diaDe(e.creado_en) === hoy).sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en));
  }, [eventos]);
  const porCobrar = useMemo(
    () =>
      ordenes
        .filter((o) => o.estado !== "cancelado")
        .reduce((n, o) => {
          const c = cuentaDeOrden(o, { trabajos, pagos, eventos });
          return n + (c.total > 0 ? Math.max(0, c.saldo) : 0);
        }, 0),
    [ordenes, trabajos, pagos, eventos],
  );

  return (
    <>
      <h1>¿Qué quieres hacer?</h1>
      <div className="acciones">
        <button type="button" className="accion principal" onClick={pedirGuia}>
          <span className="accion-icono"><Mic size={38} aria-hidden="true" /></span>
          <span><strong>Nuevo ingreso hablando</strong><span>La app pregunta y tú respondes</span></span>
        </button>
        <Link href="/nueva" className="accion">
          <span className="accion-icono"><SquarePen size={26} aria-hidden="true" /></span>
          <span><strong>Nuevo ingreso escribiendo</strong></span>
        </Link>
        <Link href="/anotar" className="accion">
          <span className="accion-icono"><NotebookPen size={26} aria-hidden="true" /></span>
          <span><strong>Anotar lo que hice hoy</strong></span>
        </Link>
      </div>

      <section className="seccion">
        <h2>Buscar un vehículo o cliente</h2>
        <Buscador inicial={consulta} />
      </section>

      <section className="seccion">
        <div className="seccion-titulo">
          <h2>Citas ({porVenir.length})</h2>
          <Link href={porVenir.length ? "/citas" : "/citas?nueva=1"}>{porVenir.length ? "Ver todas" : "Agendar una cita"}</Link>
        </div>
        {porVenir.length === 0 && <p className="suave">No hay citas pendientes.</p>}
        <div className="filas">
          {porVenir.slice(0, EN_INICIO).map((c) => {
            const vehiculo = vehiculoDe(c, vehiculos);
            return (
              <Link key={c.id} href={`/citas?id=${c.id}`} className="fila fila-simple">
                <CalendarClock size={26} aria-hidden="true" />
                <span className="fila-texto">
                  <strong>{capitalizar(textoCuando(c.fecha, ahora))}</strong>
                  <span>{personaDe(c, clientes).nombre}{vehiculo && ` · ${vehiculo}`}</span>
                  {Date.parse(c.fecha) < ahora && <span className="urgente">Ya pasó la hora</span>}
                </span>
                <ChevronRight size={26} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>

      <section className="seccion">
        <div className="seccion-titulo">
          <h2>Recibidos ({activas.length})</h2>
          {activas.length > EN_INICIO && <Link href="/vehiculos">Ver todos</Link>}
        </div>
        {activas.length === 0 && <p className="suave">No hay vehículos sin terminar.</p>}
        <div className="filas">{activas.slice(0, EN_INICIO).map((o) => <FilaOrden key={o.id} orden={o} ahora={ahora} />)}</div>
      </section>

      <section className="seccion">
        <div className="seccion-titulo">
          <h2>Historial de hoy</h2>
          <Link href="/historial">Ver otra fecha</Link>
        </div>
        {deHoy.length === 0 && <p className="suave">Hoy todavía no hay nada anotado.</p>}
        <div className="filas">
          {deHoy.slice(0, EN_INICIO).map((e) => {
            const v = vehiculos.find((x) => x.id === ordenes.find((o) => o.id === e.orden_id)?.vehiculo_id);
            return (
              <Link key={e.id} href={`/orden?id=${e.orden_id}&ver=historial`} className="fila">
                <Placa placa={v?.placa ?? null} />
                <span className="fila-texto"><strong>{nombreAuto(v)}</strong><span>{e.texto.length > 110 ? `${e.texto.slice(0, 110)}…` : e.texto}</span></span>
                <span className="fila-lado">{soloHora(e.creado_en)}</span>
                <ChevronRight size={26} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>

      <Link href="/cobros?ver=deudas" className="fila fila-simple">
        <Wallet size={28} aria-hidden="true" />
        <span className="fila-texto"><span>Te deben</span><strong>{dinero(porCobrar, perfil)}</strong></span>
        <ChevronRight size={26} aria-hidden="true" />
      </Link>
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando…</p>}>
      <Inicio />
    </Suspense>
  );
}
