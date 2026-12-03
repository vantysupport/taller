"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { OTRAS } from "@/componentes/Marco";
import { Titulo } from "@/componentes/Piezas";
import { modoDemo } from "@/lib/store";

/** El resto de las secciones, para el menú del celular. */
export default function Pagina() {
  return (
    <>
      <Titulo>Más</Titulo>
      <nav className="filas" aria-label="Más secciones">
        {OTRAS.map(({ ruta, nombre, ayuda, Icono, tono = "" }) => (
          <Link key={ruta} href={ruta} className="fila fila-simple">
            <span className={`mas-icono ${tono}`}><Icono aria-hidden="true" /></span>
            <span className="fila-texto"><strong>{nombre}</strong><span className="suave">{ayuda}</span></span>
            <ChevronRight size={26} aria-hidden="true" />
          </Link>
        ))}
      </nav>
      {modoDemo && <p className="nota"><strong>Modo demo.</strong> Los datos son de ejemplo y quedan solo en este navegador.</p>}
    </>
  );
}
