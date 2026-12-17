"use client";

import { Car, Cog, Compass, Cpu, Disc, Gauge, KeyRound, LayoutDashboard, Network, Plug, Shield, Snowflake, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { NOMBRE_ESTADO_CODIGO, type CodigoLeido } from "@/lib/escaner";

export type EstadoNodo = "fallas" | "bien" | "sin-lectura" | "sin-leer";

export interface NodoRed {
  clave: string;
  nombre: string;
  /** Dirección, pieza, software… */
  detalle: string;
  estado: EstadoNodo;
  codigos: CodigoLeido[];
}

/** Los sistemas que casi todo vehículo tiene: si no aparecen en la lectura, igual se dibujan (en gris). */
export const SISTEMAS: { nombre: string; re: RegExp }[] = [
  { nombre: "Motor", re: /motor|pcm|ecm|engine/i },
  { nombre: "Transmisión (si es automática)", re: /transmisi|tcm|caja/i },
  { nombre: "Frenos ABS / ESC", re: /abs|freno|esc\b|vsc|esp\b/i },
  { nombre: "Airbag", re: /airbag|srs|rcm/i },
  { nombre: "Carrocería (BCM)", re: /carrocer|bcm|central|gateway|confort/i },
  { nombre: "Tablero", re: /tablero|ipc|cluster|instrument/i },
  { nombre: "Dirección asistida", re: /direcci|eps|mdps|pscm/i },
  { nombre: "Inmovilizador / llave", re: /inmovil|llave|smart|immo/i },
  { nombre: "Aire acondicionado", re: /aire|hvac|clima/i },
];

const ICONOS: [RegExp, LucideIcon][] = [
  [/motor|pcm|ecm|engine|h[ií]brido/i, Gauge],
  [/transmisi|tcm|caja/i, Cog],
  [/abs|freno|esc\b|vsc|esp\b/i, Disc],
  [/airbag|srs|rcm/i, Shield],
  [/carrocer|bcm|central|gateway|confort|puerta|asiento/i, Car],
  [/tablero|ipc|cluster|instrument/i, LayoutDashboard],
  [/direcci|eps|mdps|pscm/i, Compass],
  [/inmovil|llave|smart|immo/i, KeyRound],
  [/aire|hvac|clima/i, Snowflake],
];
const iconoDe = (nombre: string): LucideIcon => ICONOS.find(([re]) => re.test(nombre))?.[1] ?? Cpu;

const TEXTO_ESTADO: Record<EstadoNodo, (n: number) => string> = {
  fallas: (n) => `${n} ${n === 1 ? "falla" : "fallas"}`,
  bien: () => "Sin fallas",
  "sin-lectura": () => "No dejó leer",
  "sin-leer": () => "Sin leer",
};

/**
 * La topología de la red, como en un escáner: el conector OBD2, la línea de la red y cada módulo colgando de ella,
 * con su color (rojo con fallas, verde sin fallas, gris sin leer). Al tocar un módulo se ven sus códigos.
 */
export function Topologia({ red, nodos, sinLeer = [], porQue = "", buscando }: { red: string; nodos: NodoRed[]; sinLeer?: NodoRed[]; porQue?: string; buscando?: string }) {
  const [elegido, setElegido] = useState<string | null>(() => nodos.find((n) => n.estado === "fallas")?.clave ?? null);
  const visto = [...nodos, ...sinLeer].find((n) => n.clave === elegido) ?? null;
  const mitad = Math.ceil(nodos.length / 2);
  const nodo = (n: NodoRed) => {
    const Icono = iconoDe(n.nombre);
    return (
      <button
        key={n.clave}
        type="button"
        className={`topo-nodo ${n.estado}${elegido === n.clave ? " elegido" : ""}`}
        onClick={() => setElegido(elegido === n.clave ? null : n.clave)}
        aria-pressed={elegido === n.clave}
      >
        <Icono size={26} aria-hidden="true" />
        <strong>{n.nombre}</strong>
        <span className="topo-estado">{TEXTO_ESTADO[n.estado](n.codigos.length)}</span>
      </button>
    );
  };
  return (
    <div className="topo">
      <div className="topo-conector"><Plug size={22} aria-hidden="true" /> Conector OBD2</div>
      <div className="topo-red">
        {nodos.length > 1 && <div className="topo-fila arriba">{nodos.slice(0, mitad).map(nodo)}</div>}
        <div className={`topo-bus${buscando !== undefined ? " activo" : ""}`} role="img" aria-label={red}>
          <span className="topo-bus-h" /><span className="topo-bus-l" />
          <span className="topo-bus-nombre">
            <Network size={16} aria-hidden="true" /> {red}
            {buscando && <span className="topo-buscando">Preguntando a la dirección {buscando}…</span>}
          </span>
        </div>
        <div className="topo-fila abajo">
          {(nodos.length > 1 ? nodos.slice(mitad) : nodos).map(nodo)}
          {buscando !== undefined && <span className="topo-nodo fantasma" aria-hidden="true"><Cpu size={26} /><strong>Buscando…</strong></span>}
        </div>
      </div>
      {sinLeer.length > 0 && (
        <div className="topo-red topo-sin-leer">
          <div className="topo-bus otra" role="img" aria-label="Sistemas sin leer">
            <span className="topo-bus-nombre">Sin leer{porQue && `: ${porQue}`}</span>
          </div>
          <div className="topo-fila abajo">{sinLeer.map(nodo)}</div>
        </div>
      )}
      {visto && (
        <div className={`topo-detalle ${visto.estado}`}>
          <strong>{visto.nombre}</strong>
          {visto.detalle && <span className="suave"> · {visto.detalle}</span>}
          {visto.codigos.length > 0 ? (
            <ul>
              {visto.codigos.map((c) => (
                <li key={c.codigo}><strong>{c.codigo}</strong>{c.estado && <span className="suave"> · {NOMBRE_ESTADO_CODIGO[c.estado]}</span>}{c.descripcion && ` · ${c.descripcion}`}</li>
              ))}
            </ul>
          ) : (
            <p className="suave">{visto.estado === "sin-leer" ? porQue || "No se leyó." : visto.estado === "sin-lectura" ? "Contestó, pero no dejó leer sus fallas: revísalo con el escáner." : "Sin códigos de falla."}</p>
          )}
        </div>
      )}
      {buscando === undefined && <p className="suave topo-ayuda">Toca un módulo para ver sus códigos.</p>}
    </div>
  );
}

/** La topología armada con los sistemas de un informe del escáner (PDF o fotos), cuando no hay lectura del ELM327. */
/** Si el informe no dice el módulo, el sistema sale de la letra del código. */
const POR_LETRA: Record<string, string> = { P: "Motor y transmisión", B: "Carrocería", C: "Chasis (frenos, dirección)", U: "Red de comunicación" };
export function sistemaDelCodigo(c: CodigoLeido): string {
  return c.modulo.trim() || POR_LETRA[c.codigo.trim().charAt(0).toUpperCase()] || "Sistema sin nombre";
}

export function TopologiaInforme({ codigos }: { codigos: CodigoLeido[] }) {
  const porSistema = new Map<string, CodigoLeido[]>();
  for (const c of codigos) {
    const m = sistemaDelCodigo(c);
    porSistema.set(m, [...(porSistema.get(m) ?? []), c]);
  }
  if (!porSistema.size) return null;
  const nodos: NodoRed[] = [...porSistema].map(([nombre, cs]) => ({ clave: nombre, nombre, detalle: "según el informe", estado: "fallas", codigos: cs }));
  return (
    <div className="red-vehiculo">
      <h3><Network size={22} aria-hidden="true" /> Topología (según el informe)</h3>
      <Topologia red="Red del vehículo" nodos={nodos} />
      <p className="nota">Se dibujan los sistemas con fallas que trae el informe. Para ver todos los módulos, también los sin fallas, lee el auto con el ELM327 («Conectar directo»).</p>
    </div>
  );
}
