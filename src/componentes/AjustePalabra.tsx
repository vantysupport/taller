"use client";

import { Ear, EarOff } from "lucide-react";
import { useEffect, useState } from "react";
import { activarPalabra, cargarPalabra, PALABRA, puedeLlamar, usePalabra } from "@/lib/palabra";

/** Encender o apagar «Oye taller» en este navegador. */
export function AjustePalabra() {
  const activa = usePalabra((s) => s.activa);
  const falla = usePalabra((s) => s.falla);
  const atenta = usePalabra((s) => s.atenta);
  const modo = usePalabra((s) => s.modo);
  const oido = usePalabra((s) => s.oido);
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
          {activa && (
            <div className="prueba-palabra" aria-live="polite">
              <p className="estado-palabra">
                {atenta ? "Encendido y escuchando." : "Encendido. Preparando el micrófono…"}
                {modo === "ia" && " Escucho con la IA, porque el reconocimiento de voz de este navegador no funciona bien."}
              </p>
              <p>
                <strong>Lo último que escuché:</strong>{" "}
                {oido ? `«${oido}»` : modo === "ia" ? "todavía nada. Habla y aparecerá aquí en unos segundos." : "todavía nada. Habla y aparecerá aquí."}
              </p>
            </div>
          )}
          {falla && <p role="alert"><strong>{falla}</strong></p>}
          <ul className="suave">
            <li>Funciona solo con la app abierta en la pantalla. Si bloqueas el teléfono o cambias de aplicación, deja de escuchar hasta que vuelvas.</li>
            <li>
              Mientras está encendido, el micrófono queda abierto. En Chrome, el navegador envía lo que oye a Google para reconocer la palabra. En Edge, que falla con la voz, la app envía
              a Groq solo las frases cortas, de hasta 6 segundos. La app no guarda ese audio.
            </li>
            <li>Necesita internet. Se guarda solo en este navegador: en otro equipo hay que encenderlo de nuevo.</li>
          </ul>
        </>
      )}
    </section>
  );
}
