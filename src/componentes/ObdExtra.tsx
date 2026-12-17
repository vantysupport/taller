"use client";

import { Activity, BadgeCheck, CircleCheck, Clock, Cpu, Download, FlaskConical } from "lucide-react";
import Link from "next/link";
import { VERSION_APK } from "@/lib/android";
import type { RedLeida, SerieVivo } from "@/lib/obd";

/** Lo que entrega el ELM327 además de los códigos: monitores, pruebas del computador, identificación y la grabación en vivo. */
export function ObdExtra({ red, vivo, appAntigua }: { red: RedLeida; vivo?: SerieVivo[]; appAntigua: boolean }) {
  return (
    <div className="obd-extra">
      {appAntigua && (
        <div className="paso-aviso obd-app-antigua">
          <Download size={22} aria-hidden="true" />
          <span>
            <strong>Esta lectura se hizo con una versión antigua de la app de Android</strong>, que lee solo 22 datos fijos y no muestra datos en vivo ni las pruebas del computador.
            {red.ofrece ? <> Este auto ofrece <strong>{red.ofrece} datos en vivo</strong>.</> : null} Instala la versión {VERSION_APK} encima (no se pierde nada) y vuelve a leer.{" "}
            <Link href="/android?actualizar=1">Descargar la versión {VERSION_APK}</Link>
          </span>
        </div>
      )}
      {!appAntigua && red.ofrece ? <p className="suave">El computador del motor ofrece {red.ofrece} datos en vivo: se leyeron todos.</p> : null}

      {red.monitores && <Monitores m={red.monitores} />}
      {vivo && vivo.length > 0 && <GrabacionVivo series={vivo} />}
      {red.pruebas && red.pruebas.length > 0 && <Pruebas pruebas={red.pruebas} />}
      {red.identificacion && <Identificacion id={red.identificacion} />}
    </div>
  );
}

function Monitores({ m }: { m: NonNullable<RedLeida["monitores"]> }) {
  const faltan = m.lista.filter((x) => x.estado === "no_listo");
  return (
    <section className="obd-bloque">
      <h3><BadgeCheck size={22} aria-hidden="true" /> Monitores de emisiones (revisión técnica)</h3>
      <p className={faltan.length ? "obd-alerta" : "suave"}>
        {faltan.length
          ? <>Faltan {faltan.length} de {m.lista.length}. Con monitores «no listos» el auto puede rechazar en la revisión técnica: pasa cuando el auto anda unos días (ciudad y carretera) sin que vuelvan los códigos. Si se borraron códigos hace poco, es normal.</>
          : <>Los {m.lista.length} monitores están listos.</>}
        {" "}Luz de falla: <strong>{m.mil ? "encendida" : "apagada"}</strong>{m.codigos ? ` · ${m.codigos} ${m.codigos === 1 ? "código guardado" : "códigos guardados"}` : ""} · motor {m.diesel ? "diésel" : "bencinero"}.
      </p>
      <ul className="obd-monitores">
        {m.lista.map((x) => (
          <li key={x.nombre} className={x.estado === "listo" ? "listo" : "no-listo"}>
            {x.estado === "listo" ? <CircleCheck size={20} aria-hidden="true" /> : <Clock size={20} aria-hidden="true" />}
            <span>{x.nombre}</span>
            <strong>{x.estado === "listo" ? "Listo" : "No listo"}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Pruebas({ pruebas }: { pruebas: NonNullable<RedLeida["pruebas"]> }) {
  const fallan = pruebas.filter((p) => !p.pasa);
  const encendido = pruebas.filter((p) => p.mid >= 0xa2 && p.mid <= 0xad);
  const otras = pruebas.filter((p) => !(p.mid >= 0xa2 && p.mid <= 0xad));
  return (
    <section className="obd-bloque">
      <h3><FlaskConical size={22} aria-hidden="true" /> Pruebas que hizo el computador (modo 06)</h3>
      <p className={fallan.length ? "obd-alerta" : "suave"}>
        {fallan.length
          ? <>{fallan.length} {fallan.length === 1 ? "prueba no pasa" : "pruebas no pasan"}: el computador vio algo fuera de su límite, aunque a veces todavía no pone código. Sirve para anticiparse a la falla.</>
          : <>Todas las pruebas están dentro de sus límites.</>}
      </p>
      {encendido.length > 0 && (
        <>
          <p className="suave obd-sub">Fallas de encendido por cilindro (veces):</p>
          <div className="obd-cilindros">
            {encendido.filter((p) => p.tid === 0x0c || !encendido.some((q) => q.mid === p.mid && q.tid === 0x0c)).map((p) => (
              <div key={`${p.mid}-${p.tid}`} className={p.valor > 0 ? "con-fallas" : ""}>
                <span>Cil. {p.mid - 0xa1}</span>
                <strong>{p.valor}</strong>
              </div>
            ))}
          </div>
          <p className="suave">Cuenta del último ciclo de manejo. Un cilindro con más fallas que los demás indica dónde mirar (bujía, bobina, inyector o compresión).</p>
        </>
      )}
      {otras.length > 0 && (
        <div className="obd-tabla">
          <table>
            <thead><tr><th>Prueba</th><th>Resultado</th><th>Límites</th><th>Estado</th></tr></thead>
            <tbody>
              {otras.map((p, i) => (
                <tr key={i} className={p.pasa ? "" : "no-pasa"}>
                  <td>{p.nombre}</td>
                  <td>{p.valor} {p.unidad}</td>
                  <td className="suave">{p.min} a {p.max} {p.unidad}</td>
                  <td>{p.pasa ? <span className="insignia estado-dato-bien">Pasa</span> : <span className="insignia estado-dato-revisar">No pasa</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Identificacion({ id }: { id: NonNullable<RedLeida["identificacion"]> }) {
  return (
    <section className="obd-bloque">
      <h3><Cpu size={22} aria-hidden="true" /> Identificación del computador</h3>
      <dl className="obd-id">
        {id.computador.length > 0 && <><dt>Computador</dt><dd>{id.computador.join(" · ")}</dd></>}
        {id.calibracion.length > 0 && <><dt>Calibración (software)</dt><dd>{id.calibracion.join(" · ")}</dd></>}
        {id.cvn.length > 0 && <><dt>CVN</dt><dd>{id.cvn.join(" · ")}</dd></>}
      </dl>
      <p className="suave">La calibración sirve para buscar si hay una actualización del software del fabricante (boletines técnicos) para esta falla.</p>
    </section>
  );
}

/** Un gráfico simple por dato: cómo cambió durante la grabación. */
function GrabacionVivo({ series }: { series: SerieVivo[] }) {
  const duracion = Math.max(...series.map((s) => s.t.at(-1) ?? 0));
  return (
    <section className="obd-bloque">
      <h3><Activity size={22} aria-hidden="true" /> Datos en vivo grabados ({Math.round(duracion)} s)</h3>
      <p className="suave">Cada gráfico muestra cómo cambió el dato mientras se grababa. La grabación no queda guardada en el historial: el mínimo y el máximo sí, y van al análisis.</p>
      <div className="obd-graficos">
        {series.map((s) => <Grafico key={s.pid} s={s} />)}
      </div>
    </section>
  );
}

function Grafico({ s }: { s: SerieVivo }) {
  const puntos = s.t.map((t, i) => [t, s.v[i]] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (puntos.length < 2) return null;
  const ancho = 300;
  const alto = 80;
  const t0 = puntos[0][0];
  const t1 = puntos.at(-1)![0] || 1;
  const vals = puntos.map((p) => p[1]);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const rango = max - min || 1;
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * ancho;
  const y = (v: number) => alto - 6 - ((v - min) / rango) * (alto - 12);
  const linea = puntos.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const promedio = vals.reduce((a, b) => a + b, 0) / vals.length;
  const corto = (n: number) => String(Number(n.toFixed(Math.abs(n) < 10 ? 2 : 1)));
  return (
    <figure className="obd-grafico">
      <figcaption><strong>{s.nombre}</strong> <span className="suave">{s.unidad}</span></figcaption>
      <svg viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" role="img" aria-label={`${s.nombre}: de ${corto(min)} a ${corto(max)} ${s.unidad}`}>
        <line x1={0} y1={y(promedio)} x2={ancho} y2={y(promedio)} className="obd-promedio" />
        <polyline points={linea} className="obd-linea" />
      </svg>
      <p className="obd-cifras">
        <span>mín <strong>{corto(min)}</strong></span>
        <span>prom. <strong>{corto(promedio)}</strong></span>
        <span>máx <strong>{corto(max)}</strong></span>
        <span className="suave">último {corto(vals.at(-1)!)}</span>
      </p>
    </figure>
  );
}

