"use client";

import { Bot, SendHorizontal, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { conversarConIA, motivoSinApoyo, SinApoyo, useApoyo } from "@/lib/apoyo";
import {
  borrarConversacion, conversacionGuardada, filasDesdeElm, filasDesdeLectura, guardarConversacion, MAX_HISTORIAL_CHAT, MAX_PREGUNTA_CHAT,
  preguntasRapidas, resumirDatos, textoCodigo, type MensajeChat, type PeticionChatVivo,
} from "@/lib/asistenteVivo";
import type { CodigoLeido, ParametroLeido } from "@/lib/escaner";
import type { SerieVivo } from "@/lib/obd";
import { useVivoPc } from "@/lib/vivoPc";
import { Dictar } from "./Dictar";

const PRIMERA = "Resume cómo está el vehículo con estos datos y qué revisarías primero.";

/**
 * Asistente de diagnóstico del Escáner, en un globo en la esquina. Solo trabaja al abrirlo: cada pregunta
 * va con los datos de ese momento (en vivo si el ELM327 está conectado, o los de la lectura). La conversación
 * se guarda en este equipo por vehículo y se puede borrar.
 */
export function AsistenteVivo({ vehiculo, combustible, codigos, parametros, grabacion }: {
  vehiculo: string;
  combustible: string;
  codigos: CodigoLeido[];
  parametros: ParametroLeido[];
  grabacion?: SerieVivo[];
}) {
  const vivo = useVivoPc();
  const iaLista = useApoyo((s) => s.disponible === true && s.activa);
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState("");
  const [conChatgpt, setConChatgpt] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const lista = useRef<HTMLOListElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const control = useRef<AbortController | null>(null);
  const desde = useRef(0);
  const clave = vehiculo || "sin vehículo";
  const hayDatos = vivo.activo || codigos.length > 0 || parametros.length > 0;

  // La conversación guardada de este vehículo.
  useEffect(() => {
    control.current?.abort();
    setMensajes(conversacionGuardada(clave));
    setPensando(false);
    setError("");
    setBorrando(false);
  }, [clave]);
  useEffect(() => {
    desde.current = vivo.activo ? Date.now() : 0;
  }, [vivo.activo]);
  useEffect(() => () => control.current?.abort(), []);
  useEffect(() => {
    if (abierto) lista.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [mensajes, pensando, abierto]);
  // Con Escape se cierra.
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto]);

  const cambiar = (nuevos: MensajeChat[]) => {
    setMensajes(nuevos);
    guardarConversacion(clave, nuevos);
  };

  const preguntar = async (pregunta: string, previos = mensajes) => {
    const p = pregunta.trim().slice(0, MAX_PREGUNTA_CHAT);
    if (p.length < 2 || pensando) return;
    const filas = vivo.activo ? filasDesdeElm(vivo.pids, vivo.valores, vivo.rango) : filasDesdeLectura(parametros, grabacion);
    const { datos, sistemas } = resumirDatos(filas, combustible, codigos.length ? { codigos: codigos.map((c) => c.codigo) } : undefined);
    const peticion: PeticionChatVivo = {
      vehiculo, combustible, enVivo: vivo.activo,
      segundos: vivo.activo && desde.current ? Math.round((Date.now() - desde.current) / 1000) : 0,
      codigos: codigos.map(textoCodigo),
      sistemas: sistemas.map(({ sistema, estado, detalle }) => ({ sistema, estado, detalle })),
      datos, historial: previos.slice(-MAX_HISTORIAL_CHAT), pregunta: p,
    };
    const conPregunta = [...previos, { rol: "tu" as const, texto: p }];
    cambiar(conPregunta);
    setTexto("");
    setError("");
    setPensando(true);
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    try {
      const { respuesta, chatgpt } = await conversarConIA(peticion, c.signal);
      setConChatgpt(chatgpt);
      cambiar([...conPregunta, { rol: "asistente", texto: respuesta }]);
    } catch (e) {
      if (!(e instanceof SinApoyo && e.codigo === "cancelado")) setError(motivoSinApoyo(e));
    } finally {
      if (control.current === c) setPensando(false);
    }
  };

  const abrir = () => {
    setAbierto(true);
    setBorrando(false);
    // Recién al abrirlo se activa: si no hay conversación y hay datos, parte mirando cómo está el vehículo.
    if (mensajes.length === 0 && hayDatos && iaLista && !pensando) void preguntar(PRIMERA, []);
    setTimeout(() => campo.current?.focus(), 50);
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void preguntar(texto);
  };

  const borrar = () => {
    control.current?.abort();
    setPensando(false);
    setMensajes([]);
    borrarConversacion(clave);
    setBorrando(false);
    setError("");
  };

  const fuente = vivo.activo ? "● Datos en vivo" : codigos.length || parametros.length ? "Última lectura" : "Sin lectura";

  return (
    <>
      {!abierto && (
        <button type="button" className={`globo-asistente${vivo.activo ? " en-vivo-si" : ""}`} onClick={abrir} aria-haspopup="dialog">
          <span className="globo-icono" aria-hidden="true"><Bot /></span>
          <span className="globo-texto">Asistente{mensajes.length > 0 && <small>{Math.ceil(mensajes.length / 2)} {mensajes.length > 2 ? "preguntas" : "pregunta"}</small>}</span>
        </button>
      )}
      {abierto && (
        <section className="globo-panel solo-pantalla" role="dialog" aria-modal="false" aria-labelledby="titulo-asistente">
          <header className="globo-cabecera">
            <span className="asistente-icono" aria-hidden="true"><Bot /></span>
            <div>
              <h2 id="titulo-asistente">Asistente de diagnóstico</h2>
              <p className={`asistente-fuente${vivo.activo ? " en-vivo-si" : ""}`}>{fuente}{conChatgpt ? " · ChatGPT" : ""}{vehiculo ? ` · ${vehiculo.split(" · ")[0]}` : ""}</p>
            </div>
            {mensajes.length > 0 && (
              <button type="button" className="globo-boton" aria-label="Borrar la conversación" title="Borrar la conversación" onClick={() => setBorrando(true)}><Trash2 size={20} aria-hidden="true" /></button>
            )}
            <button type="button" className="globo-boton" aria-label="Cerrar el asistente" title="Cerrar" onClick={() => setAbierto(false)}><X size={22} aria-hidden="true" /></button>
          </header>

          {borrando && (
            <div className="globo-borrar" role="alert">
              <p>¿Borrar esta conversación? No se puede recuperar.</p>
              <div className="fila-botones">
                <button type="button" className="boton peligro" onClick={borrar}><Trash2 size={18} aria-hidden="true" /> Sí, borrar</button>
                <button type="button" className="boton claro" onClick={() => setBorrando(false)}>No</button>
              </div>
            </div>
          )}

          <ol className="chat-mensajes" ref={lista} aria-live="polite">
            {mensajes.length === 0 && !pensando && (
              <li className="chat-vacio">
                {hayDatos
                  ? "Pregunta lo que quieras sobre este vehículo. Cada respuesta mira los datos de ese momento."
                  : "Todavía no hay lectura: puedo responder dudas generales. Conecta el ELM327 o trae el informe para analizar el vehículo."}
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
              id="pregunta-asistente" ref={campo} value={texto} maxLength={MAX_PREGUNTA_CHAT} autoComplete="off" enterKeyHint="send"
              placeholder="Ej.: ¿por qué tiembla en ralentí?" onChange={(e) => setTexto(e.target.value)}
            />
            <Dictar compacto etiqueta="Preguntar hablando" alTexto={(t) => void preguntar(t)} />
            <button type="submit" className="boton" aria-label="Preguntar" disabled={pensando || !iaLista || texto.trim().length < 2}><SendHorizontal size={20} aria-hidden="true" /></button>
          </form>
        </section>
      )}
    </>
  );
}
