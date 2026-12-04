"use client";

import { Ear, EarOff } from "lucide-react";
import { useEffect, useState } from "react";
import { activarPalabra, cargarPalabra, PALABRA, puedeLlamar, usePalabra } from "@/lib/palabra";

/** Encender o apagar «Oye taller» en este navegador. */
export function AjustePalabra() {
  const activa = usePalabra((s) => s.activa);
  const falla = usePalabra((s) => s.falla);
  const [posible, setPosible] = useState<boolean | null>(null);

  useEffect(() => {
    cargarPalabra();
    setPosible(puedeLlamar());
  }, []);

  return (
    <section className="panel ajuste-palabra">
      <h2>Llamar al asistente con la voz</h2>
      <p>
        Di <strong>«{PALABRA}»</strong> y el asistente se abre solo, sin tocar nada. También puedes decirlo todo junto: <strong>«{PALABRA}, ¿cuánto cobré hoy?»</strong>
      </p>
      {posible === false ? (
        <p className="suave">Este navegador no permite escuchar la palabra. Usa Chrome o Edge.</p>
      ) : (
        <>
          <button type="button" className={`boton grande ${activa ? "claro" : ""}`} aria-pressed={activa} disabled={posible === null} onClick={() => activarPalabra(!activa)}>
            {activa ? <><EarOff aria-hidden="true" /> Apagar «{PALABRA}»</> : <><Ear aria-hidden="true" /> Encender «{PALABRA}»</>}
          </button>
          {activa && <p className="estado-palabra">Encendido. Mientras te escucha, se ve un aviso verde con una oreja.</p>}
          {falla && <p role="alert"><strong>{falla}</strong></p>}
          <ul className="suave">
            <li>Funciona solo con la app abierta en la pantalla. Si bloqueas el teléfono o cambias de aplicación, deja de escuchar hasta que vuelvas.</li>
            <li>Mientras está encendido, el micrófono queda abierto y el navegador envía lo que oye a su servicio de voz para reconocer la palabra: Google en Chrome, Microsoft en Edge. La app no guarda ese audio.</li>
            <li>Necesita internet. Se guarda solo en este navegador: en otro equipo hay que encenderlo de nuevo.</li>
          </ul>
        </>
      )}
    </section>
  );
}
