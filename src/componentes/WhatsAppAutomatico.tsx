"use client";

import { CircleCheck, Copy, ExternalLink, LoaderCircle, MessageCircle, Power, TriangleAlert } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { apagarBot, codigoBonito, crearClaveBot, pedirCodigoBot, refrescarBot, servidorVivo, useBot } from "@/lib/bot";
import { numeroWhatsApp } from "@/lib/citas";
import { textoCuando } from "@/lib/cuando";
import { avisar, modoDemo, useTaller } from "@/lib/store";
import { useAhora } from "./Tiempo";

/** Crea el servidor gratis en Render con la configuración del proyecto (render.yaml). */
const RENDER = "https://render.com/deploy?repo=https://github.com/vantysupport/taller";

/** Activar y ver el envío automático de los WhatsApp de las citas, paso a paso. */
export function WhatsAppAutomatico() {
  const bot = useBot((s) => s.bot);
  const perfil = useTaller((s) => s.perfil);
  const ahora = useAhora(5_000);
  const [clave, setClave] = useState<string | null>(null);
  const [numero, setNumero] = useState(perfil.telefono);
  const [ocupado, setOcupado] = useState(false);
  const vivo = servidorVivo(bot, ahora);
  // Mientras se espera el servidor o el código, se revisa seguido.
  const rapido = bot?.estado === "vincular" || bot?.estado === "codigo" || (bot != null && bot.estado === "esperando" && !vivo);

  useEffect(() => {
    void refrescarBot();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refrescarBot();
    }, rapido ? 4_000 : 30_000);
    return () => clearInterval(id);
  }, [rapido]);

  const hacer = async (tarea: () => Promise<void>) => {
    setOcupado(true);
    try {
      await tarea();
    } finally {
      setOcupado(false);
    }
  };
  const nuevaClave = () => hacer(async () => {
    const c = await crearClaveBot();
    if (c) setClave(c);
    else avisar("No se pudo crear la clave. Revisa la conexión a internet.");
  });
  const copiar = async () => {
    if (!clave) return;
    try {
      await navigator.clipboard.writeText(clave);
      avisar("Clave copiada. Ahora pégala en Render.");
    } catch {
      avisar("No se pudo copiar: selecciona la clave y cópiala a mano.");
    }
  };
  const pedirCodigo = (e: FormEvent) => {
    e.preventDefault();
    const completo = numeroWhatsApp(numero, perfil);
    if (!completo) {
      avisar("Escribe el número de WhatsApp del taller, por ejemplo 9 1234 5678.");
      return;
    }
    void hacer(async () => {
      if (!(await pedirCodigoBot(completo))) avisar("No se pudo pedir el código. Inténtalo de nuevo.");
    });
  };
  const apagar = () => {
    if (!confirm("¿Apagar el WhatsApp automático? Los recordatorios volverán a enviarse a mano.")) return;
    void hacer(async () => {
      setClave(null);
      if (await apagarBot()) avisar("WhatsApp automático apagado. Si ya no lo usarás, puedes borrar el servidor en Render.");
    });
  };

  if (modoDemo) {
    return (
      <section className="panel wsp-auto">
        <Cabecera />
        <p>Con tu cuenta, la app puede enviar sola los WhatsApp de las citas desde el WhatsApp del taller.</p>
      </section>
    );
  }
  if (bot === undefined) return null;

  if (bot === null) {
    return (
      <section className="panel wsp-auto">
        <Cabecera />
        <p>La app puede enviar <b>sola</b> los WhatsApp de las citas desde el WhatsApp del taller: el aviso al agendar, el del día antes y el de una hora antes.</p>
        <p className="suave">Es gratis, pero necesita un servidor gratis siempre encendido (Render). Es un método no oficial: WhatsApp podría bloquear el número, así que conviene usar un número que no sea el principal.</p>
        <button type="button" className="boton whatsapp" disabled={ocupado} onClick={() => void nuevaClave()}>
          <MessageCircle aria-hidden="true" />Activar WhatsApp automático
        </button>
      </section>
    );
  }

  // 1. Crear el servidor gratis y esperar que se encienda.
  if (!vivo && bot.estado !== "conectado") {
    return (
      <section className="panel wsp-auto">
        <Cabecera estado="Falta el servidor" />
        <ol className="wsp-pasos">
          <li>
            <b>Copia la clave del servidor.</b>
            {clave ? (
              <span className="wsp-clave">
                <code>{clave}</code>
                <button type="button" className="boton claro" onClick={() => void copiar()}><Copy aria-hidden="true" />Copiar</button>
              </span>
            ) : (
              <span>
                La clave solo se muestra al crearla.{" "}
                <button type="button" className="enlace" disabled={ocupado} onClick={() => void nuevaClave()}>Crear la clave otra vez</button>
              </span>
            )}
          </li>
          <li>
            <b>Crea el servidor gratis en Render.</b>
            <span>Toca «Abrir Render», entra con tu cuenta de GitHub (no pide tarjeta), pega la clave donde dice <code>CLAVE_BOT</code> y toca «Deploy Blueprint».</span>
            <a className="boton claro" href={RENDER} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Abrir Render</a>
          </li>
          <li>
            <b>Espera unos minutos.</b>
            <span className="wsp-esperando"><LoaderCircle aria-hidden="true" />Aquí aparecerá cuando el servidor esté encendido.</span>
          </li>
        </ol>
        <button type="button" className="enlace" disabled={ocupado} onClick={apagar}>Cancelar</button>
      </section>
    );
  }

  // 2. Conectar el WhatsApp del taller con un código.
  if (bot.estado === "esperando" || bot.estado === "desconectado") {
    return (
      <section className="panel wsp-auto">
        <Cabecera estado="Falta conectar el WhatsApp" />
        {bot.estado === "desconectado" && (
          <p className="wsp-alerta"><TriangleAlert aria-hidden="true" />El WhatsApp se desconectó o el código venció. Pide un código nuevo.</p>
        )}
        <p>El servidor está encendido. Ahora conecta el WhatsApp del taller: escribe su número y te daré un código para escribir en el teléfono.</p>
        <form className="fila-botones" onSubmit={pedirCodigo}>
          <label className="campo"><span>WhatsApp del taller</span><input inputMode="tel" maxLength={40} required value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="9 1234 5678" /></label>
          <button type="submit" className="boton whatsapp" disabled={ocupado}>Pedir código</button>
        </form>
        <button type="button" className="enlace" disabled={ocupado} onClick={apagar}>Apagar</button>
      </section>
    );
  }

  if (bot.estado === "vincular") {
    return (
      <section className="panel wsp-auto">
        <Cabecera estado="Preparando el código" />
        <p className="wsp-esperando"><LoaderCircle aria-hidden="true" />Preparando el código para +{bot.telefono}… tarda unos segundos.</p>
      </section>
    );
  }

  if (bot.estado === "codigo") {
    return (
      <section className="panel wsp-auto">
        <Cabecera estado="Escribe el código en el teléfono" />
        <p className="wsp-codigo" aria-label={`Código: ${bot.codigo.split("").join(" ")}`}>{codigoBonito(bot.codigo)}</p>
        <ol className="wsp-pasos texto">
          <li>Abre <b>WhatsApp</b> en el teléfono del taller (+{bot.telefono}).</li>
          <li>Toca <b>⋮</b> (Android) o <b>Configuración</b> (iPhone) › <b>Dispositivos vinculados</b> › <b>Vincular un dispositivo</b>.</li>
          <li>Toca <b>«Vincular con el número de teléfono»</b> y escribe el código. También puedes tocar la notificación que llegó al teléfono.</li>
        </ol>
        <p className="suave">El código dura unos minutos. Si vence, aquí podrás pedir otro.</p>
      </section>
    );
  }

  // 3. Funcionando, o el servidor dejó de dar noticias.
  return (
    <section className="panel wsp-auto">
      <Cabecera estado={vivo ? "Activo" : "El servidor no responde"} activo={vivo} />
      {vivo ? (
        <p className="wsp-listo"><CircleCheck aria-hidden="true" />Los recordatorios de las citas se envían solos desde el WhatsApp +{bot.telefono}.</p>
      ) : (
        <p className="wsp-alerta">
          <TriangleAlert aria-hidden="true" />
          El servidor no da noticias desde {bot.visto_en ? textoCuando(bot.visto_en, ahora) : "hace rato"}. Puede estar reiniciándose; si sigue así, revisa el servidor en Render. Mientras tanto, envía los WhatsApp a mano.
        </p>
      )}
      <button type="button" className="enlace" disabled={ocupado} onClick={apagar}><Power aria-hidden="true" />Apagar WhatsApp automático</button>
    </section>
  );
}

function Cabecera({ estado, activo = false }: { estado?: string; activo?: boolean }) {
  return (
    <div className="wsp-cabecera">
      <span className="wsp-icono" aria-hidden="true"><MessageCircle /></span>
      <h2>WhatsApp automático</h2>
      {estado && <span className={`estado-cita ${activo ? "confirmada" : ""}`}>{estado}</span>}
    </div>
  );
}
