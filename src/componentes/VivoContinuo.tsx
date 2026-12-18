"use client";

import { Activity, CircleAlert, CircleCheck, CircleDashed, Square, TriangleAlert } from "lucide-react";
import { compararParametros, type Comparacion } from "@/lib/escaner";
import { estadoVehiculo, resumenEstado, type ContextoVivo } from "@/lib/estadoVivo";
import { datoVivo } from "@/lib/obd";
import { detenerVivo, useVivoPc, type EstadoVivoPc } from "@/lib/vivoPc";

const ICONO_ESTADO = { bien: CircleCheck, atencion: TriangleAlert, revisar: CircleAlert, falta: CircleDashed };

/** La gráfica de un dato en vivo, con la franja de lo normal en verde. */
function Grafica({ serie, limites, mal }: { serie: number[]; limites?: [number, number]; mal: boolean }) {
  if (serie.length < 2) return <div className="vivo-grafica vacia" aria-hidden="true" />;
  const ancho = 200;
  const alto = 44;
  let min = Math.min(...serie, ...(limites ?? []));
  let max = Math.max(...serie, ...(limites ?? []));
  if (max - min < 1e-6) { min -= 1; max += 1; }
  const margen = (max - min) * 0.08;
  min -= margen;
  max += margen;
  const y = (n: number) => alto - ((n - min) / (max - min)) * alto;
  const x = (i: number) => (i / (serie.length - 1)) * ancho;
  const linea = serie.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(" ");
  return (
    <svg className="vivo-grafica" viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" aria-hidden="true">
      {limites && <rect x="0" width={ancho} y={y(limites[1])} height={Math.max(1, y(limites[0]) - y(limites[1]))} className="vivo-franja" />}
      <path d={linea} className={mal ? "vivo-linea mal" : "vivo-linea"} vectorEffect="non-scaling-stroke" />
      <circle cx={x(serie.length - 1)} cy={y(serie[serie.length - 1])} r="2.5" className={mal ? "vivo-punto mal" : "vivo-punto"} />
    </svg>
  );
}

/**
 * Análisis en tiempo real: el estado del vehículo por sistema y cada dato con su gráfica,
 * su valor normal y si está bien o mal. Todo se actualiza con cada lectura del ELM327.
 */
export function TablaVivo({ vivo, combustible = "", contexto }: { vivo: EstadoVivoPc; combustible?: string; contexto?: ContextoVivo }) {
  const filas = vivo.pids.flatMap((pid) => {
    const actual = datoVivo(pid, vivo.valores.get(pid) ?? "");
    const historial = (vivo.rango.get(pid) ?? []).slice(-120).map((h) => datoVivo(pid, h));
    return actual.map((d, k) => {
      const serie = historial.map((h) => Number(h[k]?.valor)).filter(Number.isFinite);
      const numero = Number(d.valor);
      return {
        clave: `${pid}-${k}`, pid, ...d, serie, hay: vivo.valores.has(pid) && d.valor !== "sin dato",
        numero: Number.isFinite(numero) ? numero : null,
        min: serie.length ? Math.min(...serie) : null, max: serie.length ? Math.max(...serie) : null,
      };
    });
  });
  const revision = new Map<string, Comparacion>(
    compararParametros(filas.filter((f) => f.hay).map((f) => ({ nombre: f.nombre, valor: f.valor, unidad: f.unidad, modulo: "" })), combustible).map((c) => [c.nombre, c]),
  );
  const sistemas = estadoVehiculo(filas.map((f) => ({ nombre: f.nombre, unidad: f.unidad, valor: f.hay ? f.numero : null, serie: f.serie })), combustible, contexto);
  const resumen = resumenEstado(sistemas);
  const IconoResumen = ICONO_ESTADO[resumen.estado];
  // Primero lo que está mal, después lo revisado y al final lo demás.
  const orden = (nombre: string) => ({ revisar: 0, bien: 1, dato: 2 })[revision.get(nombre)?.estado ?? "dato"] ?? 3;
  return (
    <div className="analisis-vivo">
      <section className={`estado-vehiculo ${resumen.estado}`} aria-live="polite">
        <h3><IconoResumen size={24} aria-hidden="true" /> Estado del vehículo ahora: {resumen.texto}</h3>
        <ul>
          {sistemas.map((s) => {
            const Icono = ICONO_ESTADO[s.estado];
            return (
              <li key={s.sistema} className={s.estado}>
                <Icono size={20} aria-hidden="true" />
                <span><strong>{s.sistema}</strong> {s.detalle}</span>
              </li>
            );
          })}
        </ul>
        <p className="suave">Referencias generales con el motor caliente. Para revisar todo: ralentí 1 minuto, luego 2500 rpm unos 30 segundos, y soltar.</p>
      </section>
      <div className="vivo-tabla graficas">
        {[...filas].sort((a, b) => orden(a.nombre) - orden(b.nombre)).map((f) => {
          const c = revision.get(f.nombre);
          return (
            <div key={f.clave} className={`vivo-fila${c ? ` ${c.estado}` : ""}`}>
              <div className="vivo-cabeza">
                <span>{f.nombre}</span>
                <strong>{f.hay ? `${f.valor} ${f.unidad}` : vivo.valores.has(f.pid) ? "sin dato" : "…"}</strong>
              </div>
              <Grafica serie={f.serie} limites={c?.limites} mal={c?.estado === "revisar"} />
              <small className="vivo-normal">
                {c ? `Normal: ${c.normal}` : ""}
                {f.min !== null && f.max !== null && f.min !== f.max && `${c ? " · " : ""}mín ${f.min} · máx ${f.max}`}
              </small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** En el resultado: los datos en vivo siguen llegando mientras el ELM327 esté conectado al computador. */
export function VivoContinuo({ combustible = "", contexto }: { combustible?: string; contexto?: ContextoVivo }) {
  const vivo = useVivoPc();
  if (!vivo.activo && !vivo.error) return null;
  return (
    <section className="panel vivo-continuo solo-pantalla">
      <h2><Activity size={24} aria-hidden="true" /> Análisis en tiempo real {vivo.activo && <span className="en-vivo">● EN VIVO</span>}</h2>
      {vivo.error ? <p className="paso-aviso">{vivo.error}</p> : <p className="suave">Siguen llegando mientras el ELM327 esté conectado. Con el motor caliente: deja en ralentí, acelera a 2500 rpm y suelta, y mira qué se pone en rojo.</p>}
      {vivo.activo && <TablaVivo vivo={vivo} combustible={combustible} contexto={contexto} />}
      {vivo.activo && <button type="button" className="boton claro" onClick={() => void detenerVivo()}><Square size={18} aria-hidden="true" /> Detener y desconectar</button>}
    </section>
  );
}

/** En el celular: la app sigue leyendo los datos en vivo; este botón vuelve a esa pantalla. */
export function VolverAlVivo() {
  return (
    <section className="panel vivo-continuo solo-pantalla">
      <h2><Activity size={24} aria-hidden="true" /> Datos en vivo <span className="en-vivo">● siguen en la app</span></h2>
      <p className="suave">La app sigue leyendo el auto mientras el ELM327 esté conectado. Vuelve a verlos (en verde lo normal, en rojo lo que hay que revisar):</p>
      <a className="boton" href="intent://vivo#Intent;scheme=reparmecanic;package=cl.reparmecanic.taller;end"><Activity size={20} aria-hidden="true" /> Volver a los datos en vivo</a>
    </section>
  );
}
