"use client";

import { LoaderCircle, Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApoyo } from "@/lib/apoyo";
import { escuchar, FallaEscucha, puedeEscuchar, SIN_VOZ, type FaseEscucha } from "@/lib/escuchar";
import { cerrarAsistente, usePanel } from "@/lib/panel";
import { callar } from "@/lib/voz";
import { NivelMicrofono } from "./NivelMicrofono";

/** Solo un micrófono a la vez en toda la página. */
let enUso: AbortController | null = null;

const TEXTO: Record<FaseEscucha, string> = { abriendo: "Abriendo micrófono…", escuchando: "Escuchando… toca para terminar", transcribiendo: "Escribiendo lo que dijiste…" };

/** Micrófono que entrega lo dictado como texto, para revisarlo antes de guardar. */
export function Dictar({ etiqueta, alTexto, largo = false, compacto = false }: {
  etiqueta: string;
  alTexto: (texto: string) => void;
  /** Para notas: permite pausas y hasta dos minutos. */
  largo?: boolean;
  /** Botón chico, junto a un campo. */
  compacto?: boolean;
}) {
  const apoyo = useApoyo();
  const [disponible, setDisponible] = useState(true);
  const [fase, setFase] = useState<FaseEscucha | null>(null);
  const [parcial, setParcial] = useState("");
  const [error, setError] = useState("");
  const control = useRef<AbortController | null>(null);
  const detener = useRef<(() => void) | null>(null);
  const recibir = useRef(alTexto);
  useEffect(() => {
    recibir.current = alTexto;
  });

  useEffect(() => setDisponible(puedeEscuchar(apoyo.disponible === true && apoyo.activa)), [apoyo]);
  useEffect(() => () => control.current?.abort(), []);
  // Si se abre el asistente, el micrófono es suyo.
  useEffect(() => usePanel.subscribe((s) => s.abierto && control.current?.abort()), []);

  async function empezar() {
    enUso?.abort();
    cerrarAsistente();
    callar();
    const este = new AbortController();
    enUso = control.current = este;
    este.signal.addEventListener("abort", () => {
      setFase(null);
      setParcial("");
    });
    setError("");
    setFase("abriendo");
    try {
      const texto = await escuchar({
        signal: este.signal, largo,
        alCambiar: (f) => !este.signal.aborted && setFase(f),
        alParcial: setParcial,
        alEmpezar: (f) => (detener.current = f),
      });
      if (este.signal.aborted) return;
      if (texto) recibir.current(texto);
      else setError(SIN_VOZ);
    } catch (e) {
      if (!este.signal.aborted) setError(e instanceof FallaEscucha ? e.message : "No pude escuchar. Inténtalo otra vez.");
    } finally {
      if (enUso === este) enUso = null;
      if (!este.signal.aborted) setFase(null);
    }
  }

  if (!disponible) return compacto ? null : <p className="suave">Este navegador no permite dictar. Usa Microsoft Edge o Chrome, o escribe.</p>;
  const texto = fase ? TEXTO[fase] : etiqueta;
  return (
    <div className={compacto ? "dictar compacto" : "dictar"}>
      <button
        type="button" className={fase === "escuchando" ? "activo" : ""} disabled={fase === "abriendo" || fase === "transcribiendo"}
        aria-label={texto} title={texto} onClick={() => (fase === "escuchando" ? detener.current?.() : void empezar())}
      >
        {fase === "escuchando" ? <Square size={20} fill="currentColor" /> : fase ? <LoaderCircle size={24} className="girando" /> : <Mic size={compacto ? 22 : 26} />}
        <span>{!compacto ? texto : fase === "escuchando" ? "Listo" : fase ? "Espera" : "Dictar"}</span>
      </button>
      <NivelMicrofono fase={fase} soloBarra={compacto} />
      {parcial && <p className="suave" aria-live="polite">{parcial}</p>}
      {error && <p role="alert" className="dictar-error">{error}</p>}
    </div>
  );
}
