"use client";

import { Activity, BatteryMedium, Car, CircleAlert, Cpu, Gauge, Network, ScanLine, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { compararParametros, type LecturaEscaner } from "@/lib/escaner";
import { sistemaDelCodigo } from "./Topologia";

/** La cabecera del Escáner: título, el vehículo elegido y cómo va la lectura. */
export function CabeceraEscaner({ vehiculo, estado, acciones }: { vehiculo: string; estado: string; acciones?: ReactNode }) {
  return (
    <header className="escaner-cabecera solo-pantalla">
      <div className="escaner-cabecera-icono" aria-hidden="true"><ScanLine size={30} /></div>
      <div className="escaner-cabecera-texto">
        <h1>Escáner y códigos</h1>
        <p>Diagnóstico OBD2: leer el auto, entender las fallas y saber qué revisar.</p>
        <div className="escaner-chips">
          <span className={`escaner-chip${vehiculo ? "" : " vacio"}`}><Car size={16} aria-hidden="true" /> {vehiculo || "Sin vehículo elegido"}</span>
          {estado && <span className="escaner-chip estado"><Activity size={16} aria-hidden="true" /> {estado}</span>}
        </div>
      </div>
      {acciones && <div className="escaner-cabecera-acciones">{acciones}</div>}
    </header>
  );
}

/** Las pestañas del Escáner, como tarjetas: cada una dice para qué sirve. */
export function PestanasEscaner<T extends string>({ opciones, actual, alElegir }: {
  opciones: readonly { valor: T; texto: string; detalle: string; Icono: LucideIcon }[];
  actual: T;
  alElegir: (valor: T) => void;
}) {
  return (
    <nav className="escaner-pestanas" aria-label="Qué hacer">
      {opciones.map(({ valor, texto, detalle, Icono }) => (
        <button key={valor} type="button" aria-pressed={valor === actual} onClick={() => alElegir(valor)}>
          <Icono size={24} aria-hidden="true" />
          <span><strong>{texto}</strong><small>{detalle}</small></span>
        </button>
      ))}
    </nav>
  );
}

/** El encabezado de cada paso: número, título y una línea de para qué sirve. */
export function EncabezadoPaso({ numero, titulo, texto, Icono }: { numero?: number; titulo: string; texto?: ReactNode; Icono?: LucideIcon }) {
  return (
    <header className="paso-cabecera">
      <span className="paso-numero" aria-hidden="true">{numero ?? (Icono ? <Icono size={20} /> : "•")}</span>
      <div>
        <h2>{numero ? <span className="solo-lector">Paso {numero}: </span> : null}{titulo}</h2>
        {texto && <p>{texto}</p>}
      </div>
    </header>
  );
}

function Cifra({ Icono, titulo, valor, detalle, tono = "" }: { Icono: LucideIcon; titulo: string; valor: string; detalle?: string; tono?: "" | "bien" | "mal" | "ojo" }) {
  return (
    <div className={`diag-cifra ${tono}`}>
      <Icono size={22} aria-hidden="true" />
      <span className="diag-cifra-titulo">{titulo}</span>
      <strong>{valor}</strong>
      {detalle && <small>{detalle}</small>}
    </div>
  );
}

/** El resumen del diagnóstico en cifras, arriba del resultado. */
export function ResumenDiagnostico({ lectura, combustible }: { lectura: LecturaEscaner; combustible: string }) {
  const n = lectura.codigos.length;
  const red = lectura.red;
  const conFallas = red ? red.modulos.filter((m) => m.fallas > 0).length : new Set(lectura.codigos.map(sistemaDelCodigo)).size;
  const fuera = compararParametros(lectura.parametros, combustible).filter((c) => c.estado === "revisar").length;
  const bateria = Number(red?.bateria);
  return (
    <div className="diag-resumen">
      <Cifra Icono={CircleAlert} titulo="Códigos de falla" valor={String(n)} detalle={n ? "Qué significan: pestaña Códigos" : "Sin códigos"} tono={n ? "mal" : "bien"} />
      <Cifra
        Icono={Cpu} titulo={red ? "Módulos que contestaron" : "Sistemas con fallas"} valor={String(red ? red.modulos.length : conFallas)}
        detalle={red ? (conFallas ? `${conFallas} con fallas` : "Ninguno con fallas") : undefined} tono={conFallas ? "mal" : red ? "bien" : ""}
      />
      <Cifra Icono={Gauge} titulo="Datos leídos" valor={String(lectura.parametros.length)} detalle={fuera ? `${fuera} fuera de lo normal` : lectura.parametros.length ? "Dentro de lo normal" : undefined} tono={fuera ? "ojo" : ""} />
      {red && <Cifra Icono={Network} titulo="Red del vehículo" valor={red.nombreRed.split(",")[0]} detalle={red.nombreRed.split(",").slice(1).join(",").trim() || undefined} />}
      {red && Number.isFinite(bateria) && bateria > 0 && (
        <Cifra Icono={BatteryMedium} titulo="Batería" valor={`${bateria} V`} detalle={bateria < 12.2 ? "Baja: revisar" : bateria > 15 ? "Alta: revisar" : "Bien"} tono={bateria < 12.2 || bateria > 15 ? "ojo" : "bien"} />
      )}
    </div>
  );
}

/** El índice del resultado: saltar a cada apartado. */
export function IndiceResultado({ apartados }: { apartados: { id: string; texto: string }[] }) {
  if (apartados.length < 2) return null;
  return (
    <nav className="diag-indice solo-pantalla" aria-label="Apartados del resultado">
      {apartados.map((a) => <a key={a.id} href={`#${a.id}`}>{a.texto}</a>)}
    </nav>
  );
}

export interface OpcionBloque {
  id: string;
  texto: string;
  Icono: LucideIcon;
  /** Un número o una palabra corta junto al nombre. */
  cuenta?: string;
  tono?: "mal" | "ojo" | "bien" | "vivo";
}

/** Los bloques del resultado como pestañas: se ve uno a la vez, para no tener todo junto. */
export function BloquesResultado({ bloques, actual, alElegir }: { bloques: OpcionBloque[]; actual: string; alElegir: (id: string) => void }) {
  return (
    <nav className="bloques-resultado solo-pantalla" aria-label="Partes del resultado">
      {bloques.map(({ id, texto, Icono, cuenta, tono }) => (
        <button key={id} type="button" aria-pressed={actual === id} onClick={() => alElegir(id)}>
          <Icono aria-hidden="true" />
          <span>{texto}</span>
          {cuenta && <span className={`bloque-cuenta${tono ? ` ${tono}` : ""}`}>{cuenta}</span>}
        </button>
      ))}
    </nav>
  );
}
