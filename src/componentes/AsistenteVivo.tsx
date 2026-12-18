"use client";

import { Bot, RotateCcw, SendHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { conversarConIA, motivoSinApoyo, SinApoyo, useApoyo } from "@/lib/apoyo";
import {
  filasDesdeElm, filasDesdeLectura, MAX_HISTORIAL_CHAT, MAX_PREGUNTA_CHAT, preguntasRapidas, resumirDatos, textoCodigo,
  type MensajeChat, type PeticionChatVivo,
} from "@/lib/asistenteVivo";
import type { CodigoLeido, ParametroLeido } from "@/lib/escaner";
import type { SerieVivo } from "@/lib/obd";
import { useVivoPc } from "@/lib/vivoPc";
import { Dictar } from "./Dictar";

/**
 * Asistente de diagnóstico dentro del Escáner: se le pregunta como a un colega y responde
 * mirando los datos en vivo de ese momento (o los de la última lectura), los códigos y el estado de cada sistema.
 */
export function AsistenteVivo({ vehiculo, combustible, codigos, parametros, grabacion, hayLectura }: {
  vehiculo: string;
  combustible: string;
  codigos: CodigoLeido[];
  parametros: ParametroLeido[];
  grabacion?: SerieVivo[];
  hayLectura: boolean;
}) {
  const vivo = useVivoPc();
  const iaLista = useApoyo((s) => s.disponible === true && s.activa);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState("");
  const [conChatgpt, setConChatgpt] = useState(false);
  const lista = useRef<HTMLOListElement>(null);
  const control = useRef<AbortController | null>(null);
  const desde = useRef(0);

  // Desde cuándo llegan los datos en vivo, para decirle a la IA cuántos segundos abarca.
  useEffect(() => {
    desde.current = vivo.activo ? Date.now() : 0;
  }, [vivo.activo]);
  useEffect(() => () => control.current?.abort(), []);
  useEffect(() => {
    lista.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [mensajes, pensando]);

  if (!vivo.activo && !hayLectura) return null;

  const preguntar = async (pregunta: string) => {
    const p = pregunta.trim().slice(0, MAX_PREGUNTA_CHAT);
    if (p.length < 2 || pensando) return;
    const filas = vivo.activo ? filasDesdeElm(vivo.pids, vivo.valores, vivo.rango) : filasDesdeLectura(parametros, grabacion);
    const { datos, sistemas } = resumirDatos(filas, combustible);
    const peticion: PeticionChatVivo = {
      vehiculo, combustible, enVivo: vivo.activo,
      segundos: vivo.activo && desde.current ? Math.round((Date.now() - desde.current) / 1000) : 0,
      codigos: codigos.map(textoCodigo),
      sistemas: sistemas.map(({ sistema, estado, detalle }) => ({ sistema, estado, detalle })),
      datos, historial: mensajes.slice(-MAX_HISTORIAL_CHAT), pregunta: p,
    };
    setMensajes((m) => [...m, { rol: "tu", texto: p }]);
    setTexto("");
    setError("");
    setPensando(true);
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    try {
      const { respuesta, chatgpt } = await conversarConIA(peticion, c.signal);
      setConChatgpt(chatgpt);
      setMensajes((m) => [...m, { rol: "asistente", texto: respuesta }]);
    } catch (e) {
      if (!(e instanceof SinApoyo && e.codigo === "cancelado")) setError(motivoSinApoyo(e));
    } finally {
      if (control.current === c) setPensando(false);
    }
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void preguntar(texto);
  };

  return (
    <section className="panel asistente-vivo solo-pantalla" id="r-asistente" aria-labelledby="titulo-asistente">
      <header className="asistente-cabecera">
        <span className="asistente-icono" aria-hidden="true"><Bot /></span>
        <div>
          <h2 id="titulo-asistente">Asistente de diagnóstico</h2>
          <p className="suave">Pregúntale como a un colega: responde mirando {vivo.activo ? "los datos en vivo de este momento" : "los datos de la lectura"}, los códigos y el estado de cada sistema.</p>
        </div>
        <span className={`asistente-fuente${vivo.activo ? " en-vivo-si" : ""}`}>{vivo.activo ? "● Datos en vivo" : "Última lectura"}{conChatgpt ? " · ChatGPT" : ""}</span>
      </header>

      <ol className="chat-mensajes" ref={lista} aria-live="polite">
        {mensajes.length === 0 && (
          <li className="chat-vacio">
            {vivo.activo
              ? "Con el motor en marcha, pregunta cómo está el vehículo. Si aceleras o cambias algo, vuelve a preguntar: siempre mira los valores de ese momento."
              : "Pregunta lo que quieras sobre esta lectura. Para que mire datos que cambian, conecta el ELM327 y deja los datos en vivo corriendo."}
          </li>
        )}
        {mensajes.map((m, i) => (
          <li key={i} className={m.rol === "tu" ? "chat-tu" : "chat-asistente"}>
            {m.rol === "asistente" && <span className="chat-avatar" aria-hidden="true"><Bot /></span>}
            <p><span className="solo-lector">{m.rol === "tu" ? "Tú: " : "Asistente: "}</span>{m.texto}</p>
          </li>
        ))}
        {pensando && (
          <li className="chat-asistente pensando" role="status">
            <span className="chat-avatar" aria-hidden="true"><Bot /></span>
            <p><span className="puntos" aria-hidden="true"><i /><i /><i /></span> Mirando los datos…</p>
          </li>
        )}
      </ol>

      {error && <p className="paso-aviso" role="alert">{error}</p>}
      {!iaLista && <p className="nota">La IA no está disponible ahora. Vuelve a intentar en un momento.</p>}

      <div className="chat-rapidas">
        {preguntasRapidas(combustible, codigos.length > 0).map((q) => (
          <button key={q} type="button" className="chip-pregunta" disabled={pensando || !iaLista} onClick={() => void preguntar(q)}>{q}</button>
        ))}
      </div>

      <form className="chat-escribir" onSubmit={enviar}>
        <label className="solo-lector" htmlFor="pregunta-asistente">Tu pregunta</label>
        <input
          id="pregunta-asistente" value={texto} maxLength={MAX_PREGUNTA_CHAT} autoComplete="off" enterKeyHint="send"
          placeholder="Ej.: ¿por qué tiembla en ralentí?" onChange={(e) => setTexto(e.target.value)}
        />
        <Dictar compacto etiqueta="Preguntar hablando" alTexto={(t) => void preguntar(t)} />
        <button type="submit" className="boton" disabled={pensando || !iaLista || texto.trim().length < 2}><SendHorizontal size={20} aria-hidden="true" /> Preguntar</button>
      </form>
      {mensajes.length > 0 && (
        <button type="button" className="boton claro chat-nueva" disabled={pensando} onClick={() => { setMensajes([]); setError(""); }}>
          <RotateCcw size={18} aria-hidden="true" /> Nueva conversación
        </button>
      )}
    </section>
  );
}
