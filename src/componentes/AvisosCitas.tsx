"use client";

import { Bell, CircleCheck, CircleX, MessageCircle, Phone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { claveAviso, claveRecordatorio, enlaceCalendario, enlaceWhatsApp, mensajeRecordatorio, personaDe, porAvisar, porRecordar, RECORDATORIOS, vehiculoDe, type TipoRecordatorio } from "@/lib/citas";
import { textoCuando, textoFalta } from "@/lib/cuando";
import { leerAvisadas, marcarAvisada, notificar, revisarPermiso, usePermiso } from "@/lib/notificaciones";
import { loEnviaSolo, refrescarBot, useBot } from "@/lib/bot";
import { supabase } from "@/lib/repo";
import { marcarRecordatorio, refrescarRespuestas, useTaller } from "@/lib/store";
import type { Cita } from "@/lib/tipos";
import { capitalizar } from "@/lib/texto";
import { useAhora } from "./Tiempo";

/** Avisa de las citas desde cualquier pantalla: aquí mismo y, si se activó, con una notificación del equipo. */
export function AvisosCitas({ alContar }: { alContar?: (n: number) => void } = {}) {
  const router = useRouter();
  const { citas, clientes, vehiculos, perfil } = useTaller();
  const permiso = usePermiso((s) => s.permiso);
  const bot = useBot((s) => s.bot);
  const ahora = useAhora(15_000);
  const [, setCambios] = useState(0);
  const [todos, setTodos] = useState(false);
  const enviando = useRef(new Set<string>());

  useEffect(() => {
    revisarPermiso();
    // El permiso se puede cambiar en el navegador, y los avisos se pueden cerrar en otra pestaña.
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      revisarPermiso();
      setCambios((n) => n + 1);
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, []);

  // Las respuestas de los clientes llegan solas: se revisan cada minuto y al volver a la app.
  useEffect(() => {
    void refrescarRespuestas();
    void refrescarBot();
    const revisar = () => {
      if (document.visibilityState !== "visible") return;
      void refrescarRespuestas();
      void refrescarBot();
    };
    const id = setInterval(revisar, 60_000);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const abrir = (e: MessageEvent) => {
      const m = e.data as { tipo?: unknown; ruta?: unknown } | null;
      if (m?.tipo === "abrir-cita" && typeof m.ruta === "string" && /^\/citas(?:\?|$)/.test(m.ruta)) router.push(m.ruta);
    };
    navigator.serviceWorker.addEventListener("message", abrir);
    return () => navigator.serviceWorker.removeEventListener("message", abrir);
  }, [router]);

  useEffect(() => {
    if (permiso !== "si") return;
    for (const c of porAvisar(citas, ahora, new Set(leerAvisadas().notificadas))) {
      const clave = claveAviso(c);
      if (enviando.current.has(clave)) continue;
      enviando.current.add(clave);
      const texto = [vehiculoDe(c, vehiculos), c.motivo].filter(Boolean).join(" · ");
      void notificar(`Cita ${textoFalta(c.fecha, ahora)}: ${personaDe(c, clientes).nombre}`, [capitalizar(textoCuando(c.fecha, ahora)), texto].filter(Boolean).join(". "), clave, `/citas?id=${c.id}`).then((listo) => {
        if (listo) marcarAvisada("notificadas", clave);
        // Si no se pudo, se intenta otra vez.
        enviando.current.delete(clave);
      });
    }
  }, [citas, clientes, vehiculos, ahora, permiso]);

  // WhatsApp al cliente: también se avisa con una notificación del equipo, para que no se olvide.
  // Lo que envía solo el WhatsApp automático no se pide a mano.
  const recordar = porRecordar(citas, clientes, perfil, ahora).filter(({ cita: c, tipo }) => !loEnviaSolo(bot, c, tipo, ahora));
  const claves = recordar.map(({ cita: c, tipo }) => `wsp|${c.id}|${claveRecordatorio(c, tipo)}`).join(" ");
  useEffect(() => {
    if (permiso !== "si") return;
    for (const { cita: c, tipo } of recordar) {
      const clave = `wsp|${c.id}|${claveRecordatorio(c, tipo)}`;
      if (enviando.current.has(clave) || leerAvisadas().notificadas.includes(clave)) continue;
      enviando.current.add(clave);
      void notificar(`Enviar WhatsApp a ${personaDe(c, clientes).nombre}`, `${textoTipo(tipo)}. Cita ${textoCuando(c.fecha, ahora)}. Toca para enviarlo.`, clave, `/citas?id=${c.id}`).then((listo) => {
        if (listo) marcarAvisada("notificadas", clave);
        enviando.current.delete(clave);
      });
    }
  }, [claves, permiso]);

  // Cuando un cliente responde desde su enlace, se avisa una vez en cada equipo.
  const respondidas = conRespuesta(citas, ahora);
  const clavesRespuesta = respondidas.map(claveRespuesta).join(" ");
  useEffect(() => {
    if (permiso !== "si") return;
    for (const c of conRespuesta(citas, ahora)) {
      const clave = claveRespuesta(c);
      if (enviando.current.has(clave) || leerAvisadas().notificadas.includes(clave)) continue;
      enviando.current.add(clave);
      const { nombre } = personaDe(c, clientes);
      const titulo = c.respuesta === "confirmada" ? `${nombre} confirmó su cita` : `${nombre} avisó que no podrá venir`;
      void notificar(titulo, capitalizar(textoCuando(c.fecha, ahora)), clave, `/citas?id=${c.id}`).then((listo) => {
        if (listo) marcarAvisada("notificadas", clave);
        enviando.current.delete(clave);
      });
    }
  }, [clavesRespuesta, permiso]);

  const porVer = porAvisar(citas, ahora, new Set(leerAvisadas().vistas));
  const vistas = new Set(leerAvisadas().vistas);
  const cerrar = (clave: string) => {
    marcarAvisada("vistas", clave);
    setCambios((n) => n + 1);
  };
  const lista = [
      ...respondidas.filter((c) => !vistas.has(claveRespuesta(c))).map((c) => <AvisoRespuesta key={claveRespuesta(c)} cita={c} ahora={ahora} alCerrar={() => cerrar(claveRespuesta(c))} />),
      ...recordar.map(({ cita: c, tipo }) => <AvisoWhatsApp key={`${c.id}|${tipo}`} cita={c} tipo={tipo} ahora={ahora} />),
      ...porVer.map((c) => {
        const { nombre } = personaDe(c, clientes);
        const vehiculo = vehiculoDe(c, vehiculos);
        return (
          <div key={claveAviso(c)} className="aviso-cita">
            <Bell size={26} aria-hidden="true" />
            <div>
              <strong>Cita {textoFalta(c.fecha, ahora)}: {nombre}</strong>
              <span>{capitalizar(textoCuando(c.fecha, ahora))}{vehiculo && ` · ${vehiculo}`}</span>
            </div>
            <div className="fila-botones">
              <button
                type="button" className="boton"
                onClick={() => {
                  cerrar(claveAviso(c));
                  router.push(`/citas?id=${c.id}`);
                }}
              >
                Ver cita
              </button>
              <button type="button" className="boton claro" onClick={() => cerrar(claveAviso(c))}>Entendido</button>
            </div>
          </div>
        );
      }),
  ];
  const cuantos = lista.length;
  useEffect(() => alContar?.(cuantos), [cuantos, alContar]);
  if (!cuantos) return null;
  // Se ve el primero; los demás se abren con un toque, para que los avisos no tapen la pantalla.
  return (
    <section className="avisos-citas" role="status" aria-label="Avisos">
      <header className="avisos-cabecera">
        <Bell size={18} aria-hidden="true" />
        <strong>{lista.length === 1 ? "1 aviso" : `${lista.length} avisos`}</strong>
        {lista.length > 1 && (
          <button type="button" className="boton texto" aria-expanded={todos} onClick={() => setTodos((t) => !t)}>
            {todos ? "Ver solo el primero" : `Ver los ${lista.length}`}
          </button>
        )}
      </header>
      {todos ? lista : lista.slice(0, 1)}
    </section>
  );
}

export const textoTipo = (tipo: TipoRecordatorio) => (tipo === "agendada" ? "Aviso de la cita, para que confirme si viene" : `Recordatorio ${RECORDATORIOS.find(([t]) => t === tipo)?.[1]}`);

const RECIENTE = 3 * 86_400_000;
/** Respuestas recientes de citas que todavía no pasan. */
const conRespuesta = (citas: Cita[], ahora: number) =>
  citas.filter((c) => c.estado === "pendiente" && c.respuesta && c.respondida_en && Date.parse(c.fecha) > ahora && ahora - Date.parse(c.respondida_en) < RECIENTE);
const claveRespuesta = (c: Cita) => `resp|${c.id}|${c.respuesta}|${c.respondida_en}`;

/** El cliente confirmó o avisó que no viene. */
function AvisoRespuesta({ cita, ahora, alCerrar }: { cita: Cita; ahora: number; alCerrar: () => void }) {
  const router = useRouter();
  const { clientes, vehiculos } = useTaller();
  const { nombre, telefono } = personaDe(cita, clientes);
  const vehiculo = vehiculoDe(cita, vehiculos);
  const viene = cita.respuesta === "confirmada";
  return (
    <div className={`aviso-cita ${viene ? "confirmada" : "no-viene"}`}>
      {viene ? <CircleCheck size={26} aria-hidden="true" /> : <CircleX size={26} aria-hidden="true" />}
      <div>
        <strong>{viene ? `${nombre} confirmó su cita` : `${nombre} avisó que no podrá venir`}</strong>
        <span>{capitalizar(textoCuando(cita.fecha, ahora))}{vehiculo && ` · ${vehiculo}`}{viene ? "" : ". Llámalo para buscar otro día."}</span>
      </div>
      <div className="fila-botones">
        {!viene && telefono && <a className="boton" href={`tel:${telefono.replace(/[^\d+]/g, "")}`}><Phone size={20} /> Llamar</a>}
        <button
          type="button" className="boton claro"
          onClick={() => {
            alCerrar();
            router.push(`/citas?id=${cita.id}`);
          }}
        >
          Ver cita
        </button>
        <button type="button" className="boton claro" onClick={alCerrar}>Entendido</button>
      </div>
    </div>
  );
}

/** El WhatsApp para el cliente, listo para enviar con un toque. */
function AvisoWhatsApp({ cita, tipo, ahora }: { cita: Cita; tipo: TipoRecordatorio; ahora: number }) {
  const { clientes, vehiculos, perfil } = useTaller();
  const { nombre, telefono } = personaDe(cita, clientes);
  const enlace = supabase && typeof window !== "undefined" ? enlaceCalendario(cita, window.location.origin) : "";
  const whatsapp = enlaceWhatsApp(telefono, mensajeRecordatorio(tipo, cita, nombre, perfil, enlace, ahora, vehiculoDe(cita, vehiculos)), perfil);
  const listo = () => void marcarRecordatorio(cita, claveRecordatorio(cita, tipo));
  return (
    <div className="aviso-cita whatsapp">
      <MessageCircle size={26} aria-hidden="true" />
      <div>
        <strong>Enviar WhatsApp a {nombre}</strong>
        <span>{textoTipo(tipo)}. Cita {textoCuando(cita.fecha, ahora)}.</span>
      </div>
      <div className="fila-botones">
        <a className="boton whatsapp" href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={listo}><MessageCircle size={20} /> Enviar por WhatsApp</a>
        <button type="button" className="boton claro" onClick={() => window.confirm(`¿No enviar este WhatsApp a ${nombre}?`) && listo()}>No enviar</button>
      </div>
    </div>
  );
}
