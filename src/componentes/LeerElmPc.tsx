"use client";

import { Activity, Bluetooth, LoaderCircle, Plug, Send, Square, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { aplicarEvento, EscaneoEnVivo, VISTA_INICIAL, type VistaEscaneo } from "@/componentes/EscaneoEnVivo";
import { abrirBle, abrirPuerto, empaquetar, escanear, hayBle, hayPuertoSerie, pidsVivo, type Elm, type ResultadoWeb } from "@/lib/elmWeb";
import { detenerVivo, empezarVivo as empezarVivoPc, grabadoHastaAhora, useVivoPc } from "@/lib/vivoPc";
import { TablaVivo } from "@/componentes/VivoContinuo";
import type { ContextoVivo } from "@/lib/estadoVivo";
import { leerResultadoElm } from "@/lib/obd";

type Etapa = { tipo: "inicio" } | { tipo: "leyendo"; texto: string; avance: number } | { tipo: "leido"; r: ResultadoWeb } | { tipo: "vivo"; r: ResultadoWeb };

/** Leer el auto con el ELM327 desde el navegador del computador (o de una tablet sin la app). */
export function LeerElmPc({ alLeer, marca = "", combustible = "" }: { alLeer: (datos: string) => void; marca?: string; combustible?: string }) {
  const vivoPc = useVivoPc();
  const [vista, setVista] = useState<VistaEscaneo>(VISTA_INICIAL);
  const [apoyo, setApoyo] = useState<{ puerto: boolean; ble: boolean } | null>(null);
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "inicio" });
  const [error, setError] = useState("");
  const elm = useRef<Elm | null>(null);
  const control = useRef<AbortController | null>(null);
  // Los códigos y el modo 06 ya leídos: con ellos se juzgan en vivo el CKP y el CMP.
  const leidoVivo = etapa.tipo === "vivo" ? etapa.r : null;
  const contexto = useMemo((): ContextoVivo | undefined => {
    const l = leidoVivo && leerResultadoElm(empaquetar(leidoVivo), marca);
    return l ? { codigos: l.lectura.codigos.map((c) => c.codigo), pruebas: l.red.pruebas } : undefined;
  }, [leidoVivo, marca]);

  useEffect(() => setApoyo({ puerto: hayPuertoSerie(), ble: hayBle() }), []);
  useEffect(() => () => {
    control.current?.abort();
    void elm.current?.canal.cerrar();
  }, []);

  if (!apoyo) return null;
  if (!apoyo.puerto && !apoyo.ble) {
    return <p className="nota"><Bluetooth size={20} aria-hidden="true" /> Para leer el auto desde el computador abre esta página en <strong>Chrome</strong> o <strong>Edge</strong> (Firefox y Safari no se conectan con el ELM327).</p>;
  }

  const cerrar = async () => {
    const e = elm.current;
    elm.current = null;
    await e?.canal.cerrar().catch(() => undefined);
  };

  const leer = async (como: "puerto" | "ble") => {
    setError("");
    const c = new AbortController();
    control.current = c;
    try {
      setVista(VISTA_INICIAL);
      setEtapa({ tipo: "leyendo", texto: "Conectando con el ELM327…", avance: 2 });
      elm.current = como === "puerto" ? await abrirPuerto(c.signal) : await abrirBle(c.signal);
      const r = await escanear(elm.current, (texto, avance) => setEtapa({ tipo: "leyendo", texto, avance }), c.signal, (e) => setVista((v) => aplicarEvento(v, e)));
      if (r.sin_respuesta) {
        await cerrar();
        setEtapa({ tipo: "inicio" });
        setError("El auto no contestó. Revisa que el contacto esté puesto y que el ELM327 esté bien enchufado.");
        return;
      }
      if (r.corte) return void enviar(r);
      setEtapa({ tipo: "leido", r });
    } catch (e) {
      await cerrar();
      setEtapa({ tipo: "inicio" });
      const m = e instanceof Error ? e.message : "";
      if (c.signal.aborted || /cancel|No port selected|User cancelled|NotFoundError/i.test(m) || (e instanceof DOMException && e.name === "NotFoundError")) return;
      setError(/Failed to open|NetworkError|already open/i.test(m)
        ? "No se pudo abrir el ELM327. Revisa que esté enchufado con el contacto puesto, que no lo esté usando otro programa y que elegiste el puerto correcto (el «Serie estándar sobre vínculo Bluetooth» de salida)."
        : m || "No se pudo leer el auto.");
    }
  };

  const enviar = async (r: ResultadoWeb, vivo?: ResultadoWeb["vivo"]) => {
    await cerrar();
    setEtapa({ tipo: "inicio" });
    alLeer(empaquetar(vivo && vivo.t.length ? { ...r, vivo } : r));
  };

  // Los datos en vivo quedan a cargo de vivoPc: siguen corriendo aunque se pase al resultado.
  const empezarVivo = (r: ResultadoWeb) => {
    const e = elm.current;
    if (!e) return void enviar(r);
    elm.current = null;
    empezarVivoPc(e, pidsVivo(r._soportados), r.protocolo);
    setEtapa({ tipo: "vivo", r });
  };

  /** Envía lo leído y lo grabado hasta ahora; los datos en vivo siguen. */
  const verResultadoSinParar = (r: ResultadoWeb) => {
    const g = grabadoHastaAhora();
    setEtapa({ tipo: "inicio" });
    alLeer(empaquetar(g && g.t.length ? { ...r, vivo: g } : r));
  };

  const terminarVivo = async (r: ResultadoWeb) => {
    const g = await detenerVivo();
    await enviar(r, g ?? undefined);
  };

  if (etapa.tipo === "leyendo") {
    return (
      <div className="leer-elm-pc">
        <p className="estado-lectura"><LoaderCircle className="girando" size={22} aria-hidden="true" /> {etapa.texto}</p>
        <progress max={100} value={etapa.avance} />
        <EscaneoEnVivo vista={vista} marca={marca} />
        <button type="button" className="boton claro" onClick={() => { control.current?.abort(); }}><X size={20} aria-hidden="true" /> Cancelar</button>
      </div>
    );
  }

  if (etapa.tipo === "leido") {
    return (
      <div className="leer-elm-pc">
        <p><strong>Listo, se leyó el auto.</strong> Puedes mirar los datos en vivo con el motor andando (se graban para los gráficos) o pasar directo al resultado.</p>
        <div className="fila-botones">
          <button type="button" className="boton" onClick={() => empezarVivo(etapa.r)}><Activity size={22} aria-hidden="true" /> Ver los datos en vivo</button>
          <button type="button" className="boton claro" onClick={() => void enviar(etapa.r)}><Send size={20} aria-hidden="true" /> Ver el resultado ahora</button>
        </div>
      </div>
    );
  }

  if (etapa.tipo === "vivo") {
    return (
      <div className="leer-elm-pc">
        <p className="suave">Los valores se actualizan solos y se van grabando. Con el motor caliente: deja en ralentí, acelera a 2500 rpm y suelta. Lo que salga en rojo está fuera de lo normal.</p>
        {vivoPc.error && <p className="paso-aviso">{vivoPc.error}</p>}
        <TablaVivo vivo={vivoPc} combustible={combustible} contexto={contexto} />
        <div className="fila-botones">
          <button type="button" className="boton" onClick={() => verResultadoSinParar(etapa.r)}><Send size={20} aria-hidden="true" /> Ver el resultado (los datos en vivo siguen)</button>
          <button type="button" className="boton claro" onClick={() => void terminarVivo(etapa.r)}><Square size={18} aria-hidden="true" /> Detener y ver el resultado</button>
        </div>
      </div>
    );
  }

  return (
    <div className="leer-elm-pc">
      <p>Desde este computador o notebook, con <strong>Chrome</strong> o <strong>Edge</strong>:</p>
      <ol className="pasos-simples">
        <li>Enchufa el ELM327 bajo el volante y pon el contacto (sin arrancar, o con el motor andando para los datos en vivo).</li>
        <li>La primera vez, emparéjalo en Windows: <strong>Configuración → Bluetooth y dispositivos → Agregar dispositivo → Bluetooth</strong>, elige «OBDII» o «ELM327». Si pide clave: <strong>1234</strong> o <strong>0000</strong>.</li>
        <li>Toca el botón y elige el ELM327 en la lista que abre el navegador.</li>
      </ol>
      <div className="fila-botones">
        {apoyo.puerto && <button type="button" className="boton" onClick={() => void leer("puerto")}><Plug size={22} aria-hidden="true" /> Leer el auto (ELM327 Bluetooth o USB)</button>}
        {apoyo.ble && <button type="button" className="boton claro" onClick={() => void leer("ble")}><Bluetooth size={22} aria-hidden="true" /> Mi ELM327 es BLE (Bluetooth 4.0)</button>}
      </div>
      <p className="suave">En la lista elige el que dice «Serie estándar sobre vínculo Bluetooth (COM…)» o el nombre del ELM327. Si aparecen dos puertos COM y uno no conecta, prueba el otro. <strong>Leer no cambia nada en el auto.</strong> Borrar códigos se hace desde la app de Android.</p>
      {error && <p className="paso-aviso">{error}</p>}
    </div>
  );
}
