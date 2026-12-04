"use client";

import { Ear } from "lucide-react";
import { useEffect, useState } from "react";
import { useApoyo } from "@/lib/apoyo";
import { useMicrofono } from "@/lib/escuchar";
import { cargarPalabra, PALABRA, sonarLlamada, usePalabra, vigilarLlamada } from "@/lib/palabra";
import { pedirEscucha, pedirFrase, usePanel } from "@/lib/panel";
import { avisar } from "@/lib/store";
import { useSonando } from "@/lib/voz";

/** Tras una respuesta o una escucha, se espera un poco antes de volver a atender la llamada. */
const DESCANSO_MS = 900;

/** Atiende «Oye taller» mientras la app está abierta en la pantalla y el asistente no está ocupado. */
export function LlamarConVoz() {
  const activa = usePalabra((s) => s.activa);
  const ocupado = usePanel((s) => s.ocupado);
  const sonando = useSonando((s) => s.sonando);
  const microfono = useMicrofono((s) => s.enUso > 0);
  // Si la IA queda disponible o se apaga, se vuelve a elegir con qué escuchar.
  const conIA = useApoyo((s) => s.disponible === true && s.activa);
  const [visible, setVisible] = useState(true);
  /** Cambia cada vez que se atiende una llamada, para volver a escuchar después. */
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => cargarPalabra(), []);
  useEffect(() => {
    const revisar = () => setVisible(document.visibilityState === "visible");
    revisar();
    document.addEventListener("visibilitychange", revisar);
    return () => document.removeEventListener("visibilitychange", revisar);
  }, []);

  const libre = activa && visible && !ocupado && !sonando && !microfono;
  useEffect(() => {
    if (!libre) return;
    let dejar = () => {};
    const espera = setTimeout(() => {
      dejar = vigilarLlamada({
        alOir: (oido) => usePalabra.setState({ oido: oido.trim().slice(-90) }),
        alCaer: () => setVuelta((v) => v + 1),
        alCambiar: (atenta) => usePalabra.setState({ atenta }),
        alFallar: (falla) => {
          usePalabra.setState({ activa: false, falla });
          avisar(falla);
        },
        alLlamar: (resto) => {
          sonarLlamada();
          if (resto) pedirFrase(resto);
          else pedirEscucha();
          setVuelta((v) => v + 1);
        },
      });
    }, DESCANSO_MS);
    return () => {
      clearTimeout(espera);
      dejar();
      usePalabra.setState({ atenta: false });
    };
  }, [libre, vuelta, conIA]);

  return null;
}

/** Se ve mientras el micrófono espera la palabra, para saber que está escuchando. */
export function AvisoLlamada() {
  const atenta = usePalabra((s) => s.atenta);
  if (!atenta) return null;
  return (
    <p className="aviso-llamada" role="status">
      <Ear aria-hidden="true" /><span>Di «{PALABRA}»</span>
    </p>
  );
}
