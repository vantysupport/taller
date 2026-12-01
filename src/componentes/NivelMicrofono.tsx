"use client";

import { useEffect, useState } from "react";
import type { FaseEscucha } from "@/lib/escuchar";
import { useMedidor, type EstadoVoz } from "@/lib/microfono";

const TEXTO: Record<EstadoVoz, string> = {
  esperando: "Habla ahora",
  hablando: "Te escucho",
  pausa: "Si terminaste, se cierra solo",
  mudo: "No llega sonido del micrófono",
};

/** Muestra si el micrófono capta sonido. Así se nota enseguida si el problema es el micrófono. */
export function NivelMicrofono({ fase, soloBarra = false }: { fase: FaseEscucha | string | null; soloBarra?: boolean }) {
  const { nivel, estado, activo } = useMedidor();
  const [demora, setDemora] = useState(false);
  const abriendo = fase === "abriendo";
  useEffect(() => {
    setDemora(false);
    if (!abriendo) return;
    const reloj = setTimeout(() => setDemora(true), 2_500);
    return () => clearTimeout(reloj);
  }, [abriendo]);

  if (abriendo && demora) return <p className="nivel-texto" role="status">Si el navegador pregunta, toca «Permitir» para usar el micrófono.</p>;
  if (fase !== "escuchando" || !activo) return null;
  return (
    <div className="nivel">
      {!soloBarra && <span className="nivel-texto" role="status">{TEXTO[estado]}</span>}
      <span className={`nivel-barra nivel-${estado}`} aria-hidden="true"><span style={{ transform: `scaleX(${nivel.toFixed(2)})` }} /></span>
    </div>
  );
}
