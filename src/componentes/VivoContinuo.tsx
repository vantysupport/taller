"use client";

import { Activity, CircleAlert, CircleCheck, Square } from "lucide-react";
import { compararParametros, type Comparacion } from "@/lib/escaner";
import { datoVivo } from "@/lib/obd";
import { detenerVivo, useVivoPc, type EstadoVivoPc } from "@/lib/vivoPc";

/** La tabla de datos en vivo con cada valor revisado: verde si está normal, rojo si hay que revisarlo. */
export function TablaVivo({ vivo, combustible = "" }: { vivo: EstadoVivoPc; combustible?: string }) {
  const filas = vivo.pids.flatMap((pid) => {
    const actual = datoVivo(pid, vivo.valores.get(pid) ?? "");
    const historial = (vivo.rango.get(pid) ?? []).map((h) => datoVivo(pid, h));
    return actual.map((d, k) => {
      const numeros = historial.map((h) => Number(h[k]?.valor)).filter(Number.isFinite);
      return { clave: `${pid}-${k}`, ...d, min: numeros.length ? Math.min(...numeros) : null, max: numeros.length ? Math.max(...numeros) : null, hay: vivo.valores.has(pid) };
    });
  });
  const revision = new Map<string, Comparacion>(
    compararParametros(filas.filter((f) => f.hay && f.valor !== "sin dato").map((f) => ({ nombre: f.nombre, valor: f.valor, unidad: f.unidad, modulo: "" })), combustible).map((c) => [c.nombre, c]),
  );
  const malos = [...revision.values()].filter((c) => c.estado === "revisar").length;
  return (
    <>
      {revision.size > 0 && (
        <p className={malos ? "paso-aviso" : "nota"}>
          {malos ? <CircleAlert size={20} aria-hidden="true" /> : <CircleCheck size={20} aria-hidden="true" />}{" "}
          {malos ? `${malos} ${malos === 1 ? "dato fuera" : "datos fuera"} de lo normal ahora mismo (en rojo).` : "Los datos que se pueden revisar están dentro de lo normal."}{" "}
          Son referencias generales con el motor caliente; compáralas también con el manual del vehículo.
        </p>
      )}
      <div className="vivo-tabla">
        {filas.map((f) => {
          const c = revision.get(f.nombre);
          return (
            <div key={f.clave} className={`vivo-fila${c ? ` ${c.estado}` : ""}`}>
              <span>
                {f.nombre}
                {c && <small className="vivo-normal">Normal: {c.normal}</small>}
              </span>
              <strong>
                {f.hay ? `${f.valor} ${f.valor === "sin dato" ? "" : f.unidad}` : "…"}
                {f.min !== null && f.max !== null && f.min !== f.max && <small className="vivo-normal">mín {f.min} · máx {f.max}</small>}
              </strong>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** En el resultado: los datos en vivo siguen llegando mientras el ELM327 esté conectado al computador. */
export function VivoContinuo({ combustible = "" }: { combustible?: string }) {
  const vivo = useVivoPc();
  if (!vivo.activo && !vivo.error) return null;
  return (
    <section className="panel vivo-continuo solo-pantalla">
      <h2><Activity size={24} aria-hidden="true" /> Datos en vivo {vivo.activo && <span className="en-vivo">● EN VIVO</span>}</h2>
      {vivo.error ? <p className="paso-aviso">{vivo.error}</p> : <p className="suave">Siguen llegando mientras el ELM327 esté conectado. Con el motor caliente: deja en ralentí, acelera a 2500 rpm y suelta, y mira qué se pone en rojo.</p>}
      {vivo.activo && <TablaVivo vivo={vivo} combustible={combustible} />}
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
