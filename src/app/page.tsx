"use client";

import {
  BarChart3, CalendarClock, CalendarDays, CalendarPlus, CarFront, ChevronRight, CircleCheck, Clock, HandCoins, Hourglass, Mic, NotebookPen, SquarePen, TriangleAlert, Wallet, Wrench,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { Buscador } from "@/componentes/Buscador";
import { Contador, GraficoSemana, Indicador, Reloj } from "@/componentes/Panel";
import { nombreAuto } from "@/componentes/FilaOrden";
import { EstadoPago, Placa } from "@/componentes/Piezas";
import { TextoTiempo, useAhora } from "@/componentes/Tiempo";
import { pendientes, personaDe, vehiculoDe } from "@/lib/citas";
import { cuentaDeOrden } from "@/lib/cuentas";
import { diaDe, esImportante, reparacionEmpezada } from "@/lib/historial";
import { pedirGuia } from "@/lib/panel";
import { useTaller } from "@/lib/store";
import { capitalizar, dinero, hoyISO, soloHora } from "@/lib/texto";
import type { Evento, Orden, Trabajo } from "@/lib/tipos";

/* El inicio responde de un vistazo qué pasa hoy en el taller y deja a mano lo que más se hace. */

const POR_COLUMNA = 4;
const ACTIVIDAD = 5;

const saludo = (hora: number) => (hora < 12 ? "Buenos días" : hora < 20 ? "Buenas tardes" : "Buenas noches");
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const enLista = (partes: string[]) => (partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0]);

/** «Hay 3 vehículos en el taller, 1 terminado hoy y 2 citas hoy.» o «No hay vehículos en el taller. Hay 2 citas hoy.» */
function frase(enTaller: number, terminados: number, citas: number): string {
  const hoy = [
    terminados ? plural(terminados, "terminado hoy", "terminados hoy") : "",
    citas ? plural(citas, "cita hoy", "citas hoy") : "",
  ].filter(Boolean);
  if (!enTaller) return hoy.length ? `No hay vehículos en el taller. Hay ${enLista(hoy)}.` : "No hay vehículos en el taller.";
  return `Hay ${enLista([`${plural(enTaller, "vehículo", "vehículos")} en el taller`, ...hoy])}.`;
}


/** Un vehículo del tablero: qué es, de quién, cuánto lleva y cuánto avanzó. */
function Tarjeta({ orden, suyos, ahora }: { orden: Orden; suyos: Trabajo[]; ahora: number }) {
  const { vehiculos, clientes, pagos, eventos, perfil } = useTaller();
  const v = vehiculos.find((x) => x.id === orden.vehiculo_id);
  const cliente = clientes.find((c) => c.id === orden.cliente_id);
  const hechos = suyos.filter((t) => t.estado === "hecho").length;
  const urgente = suyos.some((t) => t.urgente && t.estado !== "hecho");
  const cuenta = cuentaDeOrden(orden, { trabajos: suyos, pagos, eventos });
  return (
    <li>
      <Link href={`/orden?id=${orden.id}`} className={`tarjeta${urgente ? " con-urgencia" : ""}`}>
        <span className="tarjeta-arriba">
          <Placa placa={v?.placa ?? null} />
          {urgente && <span className="urgente"><TriangleAlert aria-hidden="true" /> Urgente</span>}
        </span>
        <strong>{nombreAuto(v)}</strong>
        {cliente && <span className="suave">{cliente.nombre}</span>}
        {suyos.length > 0 && (
          <span className="avance">
            <span className="avance-barra" aria-hidden="true"><span style={{ width: `${Math.round((hechos / suyos.length) * 100)}%` }} /></span>
            <small>{hechos} de {suyos.length} {suyos.length === 1 ? "trabajo listo" : "trabajos listos"}</small>
          </span>
        )}
        <span className="tarjeta-abajo">
          {orden.estado === "recibido" ? <TextoTiempo orden={orden} ahora={ahora} /> : <span className="tiempo-texto"><CircleCheck aria-hidden="true" /> Terminado a las {soloHora(orden.terminado_en ?? orden.creado_en)}</span>}
          <EstadoPago cuenta={cuenta} perfil={perfil} />
        </span>
      </Link>
    </li>
  );
}

function Columna({ titulo, Icono, ordenes, porOrden, ahora, vacio, tono }: { titulo: string; Icono: LucideIcon; ordenes: Orden[]; porOrden: Map<string, Trabajo[]>; ahora: number; vacio: string; tono: string }) {
  return (
    <section className={`columna ${tono}`} aria-label={`${titulo}: ${ordenes.length}`}>
      <h3><Icono aria-hidden="true" /> {titulo} <span className="contador">{ordenes.length}</span></h3>
      {ordenes.length === 0 ? <p className="columna-vacia">{vacio}</p> : (
        <ul className="tarjetas">{ordenes.slice(0, POR_COLUMNA).map((o) => <Tarjeta key={o.id} orden={o} suyos={porOrden.get(o.id) ?? []} ahora={ahora} />)}</ul>
      )}
      {ordenes.length > POR_COLUMNA && <Link href="/vehiculos" className="columna-mas">Ver {ordenes.length - POR_COLUMNA} más</Link>}
    </section>
  );
}

function Inicio() {
  const consulta = useSearchParams().get("q") ?? "";
  const { ordenes, vehiculos, clientes, trabajos, pagos, eventos, citas, perfil } = useTaller();
  const ahora = useAhora();
  const hoy = hoyISO();
  const manana = diaDe(new Date(ahora).setDate(new Date(ahora).getDate() + 1));

  const porOrden = useMemo(() => {
    const m = new Map<string, Trabajo[]>();
    for (const t of trabajos) m.set(t.orden_id, [...(m.get(t.orden_id) ?? []), t]);
    return m;
  }, [trabajos]);
  const enTaller = useMemo(() => ordenes.filter((o) => o.estado === "recibido").sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en)), [ordenes]);
  const eventosPorOrden = useMemo(() => {
    const m = new Map<string, Evento[]>();
    for (const e of eventos) m.set(e.orden_id, [...(m.get(e.orden_id) ?? []), e]);
    return m;
  }, [eventos]);
  // Una nota del mecánico también cuenta: si anotó lo que hizo, el vehículo ya está en reparación.
  const empezado = (o: Orden) => reparacionEmpezada(porOrden.get(o.id) ?? [], eventosPorOrden.get(o.id) ?? []);
  const porEmpezar = enTaller.filter((o) => !empezado(o));
  const enReparacion = enTaller.filter(empezado);
  const terminadosHoy = ordenes.filter((o) => o.estado === "terminado" && o.terminado_en && diaDe(o.terminado_en) === hoy);
  const urgentes = enTaller.filter((o) => (porOrden.get(o.id) ?? []).some((t) => t.urgente && t.estado !== "hecho"));

  const agenda = useMemo(() => pendientes(citas), [citas]);
  const citasHoy = agenda.filter((c) => diaDe(c.fecha) === hoy);
  const citasManana = agenda.filter((c) => diaDe(c.fecha) === manana);
  const atrasadas = agenda.filter((c) => Date.parse(c.fecha) < ahora);
  const cobradoHoy = pagos.filter((p) => diaDe(p.creado_en) === hoy).reduce((n, p) => n + p.monto, 0);
  const porCobrar = useMemo(
    () => ordenes.filter((o) => o.estado !== "cancelado").reduce((n, o) => {
      const c = cuentaDeOrden(o, { trabajos, pagos, eventos });
      return n + (c.total > 0 ? Math.max(0, c.saldo) : 0);
    }, 0),
    [ordenes, trabajos, pagos, eventos],
  );
  const actividad = useMemo(
    () => eventos.filter((e) => esImportante(e) && diaDe(e.creado_en) === hoy).sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en)),
    [eventos, hoy],
  );

  // Los últimos 7 días: vehículos que entraron y que se terminaron cada día.
  const semana = useMemo(() => {
    const dias = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(ahora);
      d.setDate(d.getDate() - i);
      const clave = diaDe(d.getTime());
      dias.push({
        dia: clave,
        nombre: capitalizar(d.toLocaleDateString("es-CL", { weekday: "short" }).replace(".", "")),
        a: ordenes.filter((o) => o.estado !== "cancelado" && diaDe(o.creado_en) === clave).length,
        b: ordenes.filter((o) => o.estado === "terminado" && o.terminado_en && diaDe(o.terminado_en) === clave).length,
      });
    }
    return dias;
  }, [ordenes, ahora]);
  const ingresosSemana = semana.reduce((n, d) => n + d.a, 0);
  const entregadosSemana = semana.reduce((n, d) => n + d.b, 0);
  const plata = (n: number) => dinero(Math.round(n), perfil);

  const fecha = capitalizar(new Date(ahora).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }));
  const filaCita = (c: (typeof agenda)[number]) => {
    const vehiculo = vehiculoDe(c, vehiculos);
    return (
      <li key={c.id}>
        <Link href={`/citas?id=${c.id}`} className="agenda-fila">
          <span className="agenda-hora">{soloHora(c.fecha)}</span>
          <span className="fila-texto"><strong>{personaDe(c, clientes).nombre}</strong><span className="suave">{[vehiculo, c.motivo].filter(Boolean).join(" · ") || "Sin detalle"}</span></span>
          {Date.parse(c.fecha) < ahora && <span className="urgente">Atrasada</span>}
          {Date.parse(c.fecha) >= ahora && c.respuesta === "confirmada" && <span className="estado-cita confirmada">Confirmó</span>}
          {Date.parse(c.fecha) >= ahora && c.respuesta === "no_viene" && <span className="estado-cita no-viene">No viene</span>}
          <ChevronRight aria-hidden="true" />
        </Link>
      </li>
    );
  };

  return (
    <div className="inicio">
      <header className="inicio-cabecera inicio-portada">
        <div className="portada-texto">
          <p className="inicio-fecha">{fecha}</p>
          <h1>{saludo(new Date(ahora).getHours())}, <span className="portada-nombre">{perfil.nombre_taller || "taller"}</span> <span className="portada-mano" aria-hidden="true">👋</span></h1>
          <p className="inicio-resumen">{frase(enTaller.length, terminadosHoy.length, citasHoy.length)}</p>
          <p className="portada-chips">
            <Link href="/citas" className="chip verde"><CalendarDays aria-hidden="true" /> {plural(citasHoy.length, "cita hoy", "citas hoy")}</Link>
            <Link href="/vehiculos" className="chip azul"><CarFront aria-hidden="true" /> {enTaller.length} en el taller</Link>
            {urgentes.length > 0 && <Link href={`/orden?id=${urgentes[0].id}`} className="chip ambar"><TriangleAlert aria-hidden="true" /> {plural(urgentes.length, "urgente", "urgentes")}</Link>}
            {atrasadas.length > 0 && <Link href="/citas" className="chip rojo"><Clock aria-hidden="true" /> {plural(atrasadas.length, "cita atrasada", "citas atrasadas")}</Link>}
          </p>
        </div>
        <Reloj />
      </header>

      <div className="inicio-acciones">
        <button type="button" className="accion-hablar" onClick={pedirGuia}>
          <span className="accion-hablar-icono"><Mic aria-hidden="true" /></span>
          <span><strong>Nuevo ingreso hablando</strong><span>La app pregunta y tú respondes</span></span>
        </button>
        <Link href="/nueva" className="atajo"><SquarePen aria-hidden="true" /><span>Ingreso escrito</span></Link>
        <Link href="/anotar" className="atajo"><NotebookPen aria-hidden="true" /><span>Anotar trabajo</span></Link>
        <Link href="/citas?nueva=1" className="atajo"><CalendarPlus aria-hidden="true" /><span>Agendar cita</span></Link>
      </div>

      <Buscador inicial={consulta} />

      <section className="seccion" aria-labelledby="titulo-hoy">
        <h2 id="titulo-hoy">Hoy en el taller</h2>
        <div className="indicadores">
          <Indicador href="/vehiculos" titulo="En el taller" Icono={CarFront} valor={<Contador valor={enTaller.length} />} detalle={`${porEmpezar.length} por empezar · ${enReparacion.length} en reparación`} />
          <Indicador href="/historial" titulo="Terminados hoy" Icono={CircleCheck} tono="verde" valor={<Contador valor={terminadosHoy.length} />} detalle={`${entregadosSemana} en los últimos 7 días`} />
          <Indicador href="/citas" titulo="Citas hoy" Icono={CalendarDays} tono="violeta" valor={<Contador valor={citasHoy.length} />} detalle={atrasadas.length ? `${atrasadas.length} atrasada${atrasadas.length === 1 ? "" : "s"}` : `${citasManana.length} mañana`} destacado={atrasadas.length > 0} />
          <Indicador href="/cobros" titulo="Cobrado hoy" Icono={Wallet} tono="verde" valor={<Contador valor={cobradoHoy} formato={plata} />} detalle="Pagos recibidos hoy" />
          <Indicador href="/cobros?ver=deudas" titulo="Te deben" Icono={HandCoins} tono="ambar" valor={<Contador valor={porCobrar} formato={plata} />} detalle={porCobrar > 0 ? "Requieren seguimiento" : "Todo al día"} destacado={porCobrar > 0} />
        </div>
      </section>

      <div className="inicio-cuerpo">
        <section className="panel tablero" aria-labelledby="titulo-tablero">
          <div className="panel-titulo">
            <h2 id="titulo-tablero">Vehículos en el taller</h2>
            <Link href="/vehiculos">Ver todos</Link>
          </div>
          <div className="columnas">
            <Columna titulo="Por empezar" Icono={Hourglass} ordenes={porEmpezar} porOrden={porOrden} ahora={ahora} vacio="Nada esperando." tono="ambar" />
            <Columna titulo="En reparación" Icono={Wrench} ordenes={enReparacion} porOrden={porOrden} ahora={ahora} vacio="Nada en reparación." tono="azul" />
            <Columna titulo="Terminados hoy" Icono={CircleCheck} ordenes={terminadosHoy} porOrden={porOrden} ahora={ahora} vacio="Todavía ninguno hoy." tono="verde" />
          </div>
        </section>

        <div className="inicio-lado">
          <section className="panel" aria-labelledby="titulo-semana">
            <div className="panel-titulo">
              <h2 id="titulo-semana"><span className="titulo-icono"><BarChart3 aria-hidden="true" /></span> Últimos 7 días</h2>
              <strong className="panel-cifra">{ingresosSemana}</strong>
            </div>
            <GraficoSemana dias={semana} nombreA="Ingresados" nombreB="Terminados" />
          </section>

          <section className="panel" aria-labelledby="titulo-agenda">
            <div className="panel-titulo">
              <h2 id="titulo-agenda">Agenda</h2>
              <Link href="/citas">Ver citas</Link>
            </div>
            <h3 className="agenda-dia">Hoy</h3>
            {citasHoy.length ? <ul className="agenda">{citasHoy.map(filaCita)}</ul> : <p className="suave">No hay citas hoy.</p>}
            <h3 className="agenda-dia">Mañana</h3>
            {citasManana.length ? <ul className="agenda">{citasManana.map(filaCita)}</ul> : <p className="suave">No hay citas mañana.</p>}
            <Link href="/citas?nueva=1" className="boton claro"><CalendarClock aria-hidden="true" /> Agendar una cita</Link>
          </section>

          <section className="panel" aria-labelledby="titulo-actividad">
            <div className="panel-titulo">
              <h2 id="titulo-actividad">Lo último de hoy</h2>
              <Link href="/historial">Historial</Link>
            </div>
            {actividad.length === 0 && <p className="suave">Hoy todavía no hay nada anotado.</p>}
            <ol className="actividad">
              {actividad.slice(0, ACTIVIDAD).map((e) => {
                const v = vehiculos.find((x) => x.id === ordenes.find((o) => o.id === e.orden_id)?.vehiculo_id);
                return (
                  <li key={e.id}>
                    <Link href={`/orden?id=${e.orden_id}&ver=historial`}>
                      <span className="actividad-hora">{soloHora(e.creado_en)}</span>
                      <span className="fila-texto"><strong>{nombreAuto(v)}</strong><span>{e.texto.length > 90 ? `${e.texto.slice(0, 90)}…` : e.texto}</span></span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando…</p>}>
      <Inicio />
    </Suspense>
  );
}
