"use client";

import { Bell, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { claveAviso, claveRecordatorio, enlaceCalendario, enlaceWhatsApp, mensajeRecordatorio, personaDe, porAvisar, porRecordar, RECORDATORIOS, vehiculoDe, type TipoRecordatorio } from "@/lib/citas";
import { textoCuando, textoFalta } from "@/lib/cuando";
import { leerAvisadas, marcarAvisada, notificar, revisarPermiso, usePermiso } from "@/lib/notificaciones";
import { supabase } from "@/lib/repo";
import { marcarRecordatorio, useTaller } from "@/lib/store";
import type { Cita } from "@/lib/tipos";
import { capitalizar } from "@/lib/texto";
import { useAhora } from "./Tiempo";

/** Avisa de las citas desde cualquier pantalla: aquí mismo y, si se activó, con una notificación del equipo. */
export function AvisosCitas() {
  const router = useRouter();
  const { citas, clientes, vehiculos, perfil } = useTaller();
  const permiso = usePermiso((s) => s.permiso);
  const ahora = useAhora(15_000);
  const [, setCambios] = useState(0);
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
  const recordar = porRecordar(citas, clientes, perfil, ahora);
  const claves = recordar.map(({ cita: c, tipo }) => `wsp|${c.id}|${claveRecordatorio(c, tipo)}`).join(" ");
  useEffect(() => {
    if (permiso !== "si") return;
    for (const { cita: c, tipo } of porRecordar(citas, clientes, perfil, ahora)) {
      const clave = `wsp|${c.id}|${claveRecordatorio(c, tipo)}`;
      if (enviando.current.has(clave) || leerAvisadas().notificadas.includes(clave)) continue;
      enviando.current.add(clave);
      void notificar(`Enviar WhatsApp a ${personaDe(c, clientes).nombre}`, `${textoTipo(tipo)}. Cita ${textoCuando(c.fecha, ahora)}. Toca para enviarlo.`, clave, `/citas?id=${c.id}`).then((listo) => {
        if (listo) marcarAvisada("notificadas", clave);
        enviando.current.delete(clave);
      });
    }
  }, [claves, permiso]);

  const porVer = porAvisar(citas, ahora, new Set(leerAvisadas().vistas));
  const cerrar = (clave: string) => {
    marcarAvisada("vistas", clave);
    setCambios((n) => n + 1);
  };
  return (
    <div className="avisos-citas" role="status">
      {recordar.map(({ cita: c, tipo }) => <AvisoWhatsApp key={`${c.id}|${tipo}`} cita={c} tipo={tipo} ahora={ahora} />)}
      {porVer.map((c) => {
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
      })}
    </div>
  );
}

export const textoTipo = (tipo: TipoRecordatorio) => (tipo === "agendada" ? "Confirmación con el enlace al calendario" : `Recordatorio ${RECORDATORIOS.find(([t]) => t === tipo)?.[1]}`);

/** El WhatsApp para el cliente, listo para enviar con un toque. */
function AvisoWhatsApp({ cita, tipo, ahora }: { cita: Cita; tipo: TipoRecordatorio; ahora: number }) {
  const { clientes, perfil } = useTaller();
  const { nombre, telefono } = personaDe(cita, clientes);
  const enlace = supabase && typeof window !== "undefined" ? enlaceCalendario(cita, window.location.origin) : "";
  const whatsapp = enlaceWhatsApp(telefono, mensajeRecordatorio(tipo, cita, nombre, perfil, enlace, ahora), perfil);
  const listo = () => void marcarRecordatorio(cita, claveRecordatorio(cita, tipo));
  return (
    <div className="aviso-cita whatsapp">
      <MessageCircle size={26} aria-hidden="true" />
      <div>
        <strong>Enviar WhatsApp a {nombre}</strong>
        <span>{textoTipo(tipo)}. Cita {textoCuando(cita.fecha, ahora)}.</span>
      </div>
      <div className="fila-botones">
        <a className="boton" href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={listo}>Enviar por WhatsApp</a>
        <button type="button" className="boton claro" onClick={() => window.confirm(`¿No enviar este WhatsApp a ${nombre}?`) && listo()}>No enviar</button>
      </div>
    </div>
  );
}
