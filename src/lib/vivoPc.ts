"use client";

import { useSyncExternalStore } from "react";
import { grabarVivo, type Elm, type GrabacionVivo } from "@/lib/elmWeb";

/**
 * Los datos en vivo desde el computador siguen corriendo mientras el ELM327 esté conectado,
 * también después de enviar el resultado al Escáner. Se detienen con «Detener» o si se desconecta.
 */
export interface EstadoVivoPc {
  activo: boolean;
  pids: number[];
  protocolo: string;
  valores: Map<number, string>;
  /** Mínimo y máximo de cada dato desde que empezó. */
  rango: Map<number, string[]>;
  vueltas: number;
  error: string;
}

const INICIAL: EstadoVivoPc = { activo: false, pids: [], protocolo: "", valores: new Map(), rango: new Map(), vueltas: 0, error: "" };
let estado = INICIAL;
let elmActual: Elm | null = null;
let parar: AbortController | null = null;
let foto: (() => GrabacionVivo) | null = null;
let grabacion: Promise<GrabacionVivo | null> | null = null;
const oyentes = new Set<() => void>();

const cambiar = (c: Partial<EstadoVivoPc>) => {
  estado = { ...estado, ...c };
  oyentes.forEach((f) => f());
};

export function empezarVivo(elm: Elm, pids: number[], protocolo: string) {
  void detenerVivo();
  elmActual = elm;
  const p = new AbortController();
  parar = p;
  const historial = new Map<number, string[]>();
  cambiar({ ...INICIAL, activo: true, pids, protocolo, valores: new Map(), rango: new Map() });
  grabacion = grabarVivo(elm, pids, protocolo, (vuelta) => {
    for (const [pid, hex] of vuelta) if (hex) historial.set(pid, [...(historial.get(pid) ?? []).slice(-599), hex]);
    cambiar({ valores: new Map(vuelta), rango: new Map(historial), vueltas: estado.vueltas + 1 });
  }, p.signal, (f) => { foto = f; }).catch(() => {
    if (!p.signal.aborted) {
      cambiar({ activo: false, error: "Se cortó la conexión con el ELM327. Vuelve a conectarlo para seguir viendo los datos en vivo." });
      void elmActual?.canal.cerrar().catch(() => undefined);
      elmActual = null;
    }
    return null;
  });
}

/** Lo grabado hasta ahora, sin detener los datos en vivo. */
export const grabadoHastaAhora = (): GrabacionVivo | null => foto?.() ?? null;

export async function detenerVivo(): Promise<GrabacionVivo | null> {
  if (!parar) return null;
  parar.abort();
  parar = null;
  const g = await grabacion;
  await elmActual?.canal.cerrar().catch(() => undefined);
  elmActual = null;
  foto = null;
  cambiar({ activo: false });
  return g;
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => void oyentes.delete(f);
};

export function useVivoPc(): EstadoVivoPc {
  return useSyncExternalStore(suscribir, () => estado, () => INICIAL);
}
