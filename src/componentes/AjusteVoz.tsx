"use client";

import { Check, Info, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  callar, consultarVozApp, elegirVoz, guardarVozPreferida, hablar, nombreEleccion, nombreVoz, observarVoces, uriDe, useVozApp, vocesHumanas, vozPreferida, type Habla,
} from "@/lib/voz";
import { uriVozApp, VOCES_APP } from "@/lib/vozApp";

const MUESTRA = "Hola, soy el asistente de tu taller. ¿Qué vehículo llegó hoy? Anoté el cambio de aceite y la revisión de los frenos.";

/** Se escucha cada voz y se elige una. La elección se guarda en este navegador. */
export function AjusteVoz() {
  const app = useVozApp((s) => s.disponible);
  const [naturales, setNaturales] = useState<SpeechSynthesisVoice[]>([]);
  const [elegida, setElegida] = useState("");
  const [sonando, setSonando] = useState("");
  const [fallo, setFallo] = useState(false);
  const muestra = useRef<Habla | null>(null);

  useEffect(() => {
    void consultarVozApp();
    setElegida(vozPreferida());
    const dejar = observarVoces((todas) => setNaturales(vocesHumanas(todas)));
    return () => {
      dejar();
      // Solo se corta la muestra: el asistente puede estar respondiendo.
      muestra.current?.detener();
    };
  }, []);

  const actual = elegirVoz(naturales, elegida, app === true);
  const enUso = actual ? uriDe(actual) : "";
  const filas = [
    ...(app ? VOCES_APP.map((n) => ({ uri: uriVozApp(n), nombre: `Voz ${n}`, detalle: "Instalada en la app" })) : []),
    ...naturales.map((v) => ({ uri: v.voiceURI, nombre: nombreVoz(v), detalle: "Solo en este navegador. Necesita internet" })),
  ];

  const escuchar = (uri: string) => {
    if (sonando === uri) return callar();
    setFallo(false);
    const esta = hablar(MUESTRA, uri, true, false);
    muestra.current = esta;
    setSonando(uri);
    void esta.fin.then((fin) => {
      if (muestra.current !== esta) return;
      setSonando("");
      setFallo(fin === "fallo" || fin === "sin_voz");
    });
  };
  const usar = (uri: string) => {
    setElegida(uri);
    guardarVozPreferida(uri);
  };

  return (
    <section className="panel">
      <h2>Voz del asistente</h2>
      {filas.length === 0 ? (
        <p className="suave">{app === null ? "Buscando las voces…" : "No hay una voz natural disponible, así que el asistente responde por escrito."}</p>
      ) : (
        <>
          <p>Toca <strong>Escuchar</strong> para probar cada voz. Cuando encuentres la que te gusta, toca <strong>Usar esta voz</strong>.</p>
          <ul className="voces">
            {filas.map(({ uri, nombre, detalle }) => (
              <li key={uri} className={uri === enUso ? "en-uso" : ""}>
                <div><strong>{nombre}</strong><small className="suave">{detalle}</small></div>
                <div className="fila-botones">
                  <button type="button" className="boton claro" aria-label={sonando === uri ? `Detener ${nombre}` : `Escuchar ${nombre}`} onClick={() => escuchar(uri)}>
                    {sonando === uri ? <><Square size={18} fill="currentColor" /> Detener</> : <><Volume2 size={18} /> Escuchar</>}
                  </button>
                  {uri === enUso
                    ? <span className="voz-en-uso"><Check size={18} aria-hidden="true" /> En uso</span>
                    : <button type="button" className="boton" aria-label={`Usar ${nombre}`} onClick={() => usar(uri)}>Usar esta voz</button>}
                </div>
              </li>
            ))}
          </ul>
          {fallo && <p role="alert"><strong>Esa voz no respondió.</strong> Prueba otra vez o elige otra. Revisa también si hay audífonos conectados.</p>}
          {actual && <p aria-live="polite">Se usa: <strong>{nombreEleccion(actual)}</strong>.</p>}
        </>
      )}
      {app && <p className="sello"><Info size={16} /> Las voces instaladas son generadas por IA y funcionan en cualquier navegador. El texto se convierte en voz en el servidor de la app y no se envía a otro servicio.</p>}
      <p className="suave">Tu elección se guarda en este navegador. Si una voz falla antes de empezar, la app prueba con otra disponible. Las voces de Microsoft solo aparecen en Edge, necesitan internet y envían a Microsoft el texto que leen.</p>
    </section>
  );
}
