"use client";

import { useEffect, useState } from "react";
import { guardarLetra, letraGuardada, LETRAS, NOMBRE_LETRA, type Letra } from "@/lib/letra";

export function AjusteLetra() {
  const [letra, setLetra] = useState<Letra>("normal");
  useEffect(() => setLetra(letraGuardada()), []);
  return (
    <section className="panel">
      <h2>Tamaño de la letra</h2>
      <div className="elegir-dos tres" role="group" aria-label="Tamaño de la letra">
        {LETRAS.map((l) => (
          <button
            key={l} type="button" aria-pressed={letra === l}
            onClick={() => {
              setLetra(l);
              guardarLetra(l);
            }}
          >
            {NOMBRE_LETRA[l]}
          </button>
        ))}
      </div>
      <p className="suave">Cambia toda la app. Se guarda solo en este equipo.</p>
    </section>
  );
}
