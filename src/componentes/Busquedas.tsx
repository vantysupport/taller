import { Image as Imagen, Search, SquarePlay } from "lucide-react";
import { enlacesBusqueda } from "@/lib/escaner";

/** Cada búsqueda con tres botones: páginas de Google, imágenes (diagramas) y videos. */
export function Busquedas({ consultas, titulo = "Buscar como guía" }: { consultas: string[]; titulo?: string }) {
  if (!consultas.length) return null;
  return (
    <div className="busquedas">
      <p className="suave busquedas-titulo"><Search size={18} aria-hidden="true" /> {titulo}</p>
      <ul>
        {consultas.map((c) => {
          const e = enlacesBusqueda(c);
          return (
            <li key={c}>
              <span className="busquedas-texto">{c}</span>
              <span className="busquedas-botones">
                <a href={e.google} target="_blank" rel="noopener noreferrer"><Search size={16} aria-hidden="true" /> Google</a>
                <a href={e.imagenes} target="_blank" rel="noopener noreferrer"><Imagen size={16} aria-hidden="true" /> Diagramas e imágenes</a>
                <a href={e.videos} target="_blank" rel="noopener noreferrer"><SquarePlay size={16} aria-hidden="true" /> Videos</a>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
