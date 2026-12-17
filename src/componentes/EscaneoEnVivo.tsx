"use client";

import { CircleCheck, CircleDot, Circle } from "lucide-react";
import { Topologia, type NodoRed } from "@/componentes/Topologia";
import type { EventoEscaneo, PasoEscaneo } from "@/lib/elmWeb";
import { codigosModulo, esCan, nombreModulo, PROTOCOLOS } from "@/lib/obd";

export interface VistaEscaneo {
  paso: PasoEscaneo;
  protocolo: string;
  ofrece: number;
  buscando: string;
  modulos: Record<string, string>[];
}

export const VISTA_INICIAL: VistaEscaneo = { paso: "conectar", protocolo: "", ofrece: 0, buscando: "", modulos: [] };

/** Aplica lo que va pasando en la lectura a lo que se dibuja. */
export function aplicarEvento(v: VistaEscaneo, e: EventoEscaneo): VistaEscaneo {
  switch (e.tipo) {
    case "paso": return { ...v, paso: e.paso, buscando: e.paso === "modulos" ? v.buscando : "" };
    case "protocolo": return { ...v, protocolo: e.protocolo.toUpperCase().trim().replace(/^A(?=.$)/, ""), ofrece: e.ofrece };
    case "direccion": return { ...v, buscando: e.direccion };
    case "modulo": return { ...v, modulos: [...v.modulos, e.modulo] };
  }
}

const PASOS: { paso: PasoEscaneo; texto: string }[] = [
  { paso: "conectar", texto: "Conectar con el ELM327" },
  { paso: "protocolo", texto: "Reconocer cómo habla el auto (protocolo)" },
  { paso: "datos", texto: "Fallas del motor y datos en vivo" },
  { paso: "congelado", texto: "Cuadro congelado" },
  { paso: "modulos", texto: "Buscar los módulos de la red" },
  { paso: "pruebas", texto: "Pruebas del computador (modo 06)" },
];

/** El escaneo dibujándose en tiempo real: los pasos y la topología, con cada módulo apareciendo cuando contesta. */
export function EscaneoEnVivo({ vista, marca = "" }: { vista: VistaEscaneo; marca?: string }) {
  const ahora = PASOS.findIndex((p) => p.paso === vista.paso);
  const nodos: NodoRed[] = vista.modulos.map((m) => {
    const { nombre, probable } = nombreModulo(m.id, marca);
    const codigos = codigosModulo(m.dtc ?? "", m.dtc_kwp ?? "", vista.protocolo).map((c) => ({ codigo: c.codigo, descripcion: "", modulo: nombre, estado: c.estado }));
    return {
      clave: m.id,
      nombre: nombre + (probable ? " (probable)" : ""),
      detalle: `Dirección ${m.id}`,
      estado: codigos.length ? "fallas" : "bien",
      codigos,
    };
  });
  const can = esCan(vista.protocolo);
  return (
    <div className="escaneo-vivo">
      <ol className="escaneo-pasos">
        {PASOS.map((p, i) => {
          const Icono = i < ahora ? CircleCheck : i === ahora ? CircleDot : Circle;
          return (
            <li key={p.paso} className={i < ahora ? "hecho" : i === ahora ? "ahora" : ""}>
              <Icono size={18} aria-hidden="true" /> {p.texto}
              {p.paso === "protocolo" && vista.protocolo && ` · ${PROTOCOLOS[vista.protocolo] ?? vista.protocolo}`}
              {p.paso === "datos" && vista.ofrece > 0 && ` · el auto ofrece ${vista.ofrece} datos`}
            </li>
          );
        })}
      </ol>
      {vista.protocolo && (
        <Topologia
          key="vivo"
          red={`${can ? "Red CAN" : "Línea K"} · ${PROTOCOLOS[vista.protocolo] ?? vista.protocolo}`}
          nodos={nodos}
          buscando={vista.paso === "modulos" ? vista.buscando : undefined}
        />
      )}
    </div>
  );
}
