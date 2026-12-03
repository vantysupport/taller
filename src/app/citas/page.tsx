"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo } from "react";
import { FilaCita, ListaCitas, NuevaCita, PermisoAvisos } from "@/componentes/Citas";
import { Titulo } from "@/componentes/Piezas";
import { useAhora } from "@/componentes/Tiempo";
import { WhatsAppAutomatico } from "@/componentes/WhatsAppAutomatico";
import { useTaller } from "@/lib/store";

const ANTERIORES = 30;

function Citas() {
  const parametros = useSearchParams();
  const pedida = parametros.get("id");
  const nueva = parametros.has("nueva");
  const citas = useTaller((s) => s.citas);
  const ahora = useAhora();
  const anteriores = useMemo(() => citas.filter((c) => c.estado !== "pendiente").sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), [citas]);

  // Se llega aquí desde un aviso: se muestra esa cita.
  useEffect(() => {
    const fila = pedida ? document.getElementById(`cita-${pedida}`) : null;
    fila?.scrollIntoView({ block: "center" });
    fila?.classList.add("nota-pedida");
    return () => fila?.classList.remove("nota-pedida");
  }, [pedida]);

  return (
    <>
      <Titulo>Citas</Titulo>
      <NuevaCita key={nueva ? "nueva" : "lista"} abierta={nueva} />
      <ListaCitas ahora={ahora} />
      <WhatsAppAutomatico />
      <PermisoAvisos />
      {anteriores.length > 0 && (
        <details className="panel">
          <summary>Atendidas y canceladas ({anteriores.length})</summary>
          <ul className="pagos">{anteriores.slice(0, ANTERIORES).map((c) => <FilaCita key={c.id} cita={c} conDia />)}</ul>
          {anteriores.length > ANTERIORES && <p className="suave">Se muestran las {ANTERIORES} más recientes.</p>}
        </details>
      )}
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando…</p>}>
      <Citas />
    </Suspense>
  );
}
