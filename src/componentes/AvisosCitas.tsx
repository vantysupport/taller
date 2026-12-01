"use client";

import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { claveAviso, personaDe, porAvisar, vehiculoDe } from "@/lib/citas";
import { textoCuando, textoFalta } from "@/lib/cuando";
import { leerAvisadas, marcarAvisada, notificar, revisarPermiso, usePermiso } from "@/lib/notificaciones";
import { useTaller } from "@/lib/store";
import { capitalizar } from "@/lib/texto";
import { useAhora } from "./Tiempo";

/** Avisa de las citas desde cualquier pantalla: aquí mismo y, si se activó, con una notificación del equipo. */
export function AvisosCitas() {
  const router = useRouter();
  const { citas, clientes, vehiculos } = useTaller();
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

  const porVer = porAvisar(citas, ahora, new Set(leerAvisadas().vistas));
  const cerrar = (clave: string) => {
    marcarAvisada("vistas", clave);
    setCambios((n) => n + 1);
  };
  return (
    <div className="avisos-citas" role="status">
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
