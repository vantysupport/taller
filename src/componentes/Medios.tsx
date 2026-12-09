"use client";

import { Camera, ChevronLeft, ChevronRight, Trash2, Video, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { avisar, prepararAdjunto, urlFoto } from "@/lib/store";
import { fechaHora } from "@/lib/texto";
import type { Adjunto, Foto } from "@/lib/tipos";
import { BotonesFoto } from "./TomarFoto";

export const MAX_ADJUNTOS = 10;

export function useArchivo(ruta: string) {
  const [url, setUrl] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vigente = true;
    setUrl(null);
    setFallo(false);
    urlFoto(ruta).then((u) => vigente && setUrl(u), () => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, [ruta]);
  return { url, fallo, alFallar: () => setFallo(true) };
}

/** Botones para elegir o tomar fotos y videos. Entrega cada archivo cuando está listo. */
export function BotonesMedios({ cuantos, ocupado, alOcupar, alAgregar }: {
  /** Los que ya hay. */
  cuantos: number;
  ocupado: boolean;
  alOcupar: (ocupado: boolean) => void;
  alAgregar: (a: Adjunto) => void | Promise<void>;
}) {
  async function recibir(archivos: File[]) {
    const caben = archivos.slice(0, Math.max(0, MAX_ADJUNTOS - cuantos));
    if (!archivos.length) return;
    alOcupar(true);
    for (const archivo of caben) {
      const listo = await prepararAdjunto(archivo);
      if (listo) await alAgregar(listo);
    }
    alOcupar(false);
    if (caben.length < archivos.length) avisar(`Puedes agregar hasta ${MAX_ADJUNTOS} fotos y videos en cada nota.`, { error: true });
  }
  const boton = (texto: string, aceptar: string, Icono: typeof Camera) => (
    <label className={`boton claro subir ${ocupado ? "inactivo" : ""}`}>
      <Icono size={22} aria-hidden="true" /> {texto}
      <input
        type="file" accept={aceptar} multiple disabled={ocupado} aria-label={`Agregar ${texto.toLowerCase()}`}
        onChange={(e) => {
          const archivos = [...(e.target.files ?? [])];
          e.target.value = "";
          void recibir(archivos);
        }}
      />
    </label>
  );
  return (
    <>
      <BotonesFoto multiple disabled={ocupado} alElegir={(fotos) => void recibir(fotos)} />
      {boton("Video", "video/mp4,video/quicktime,video/webm", Video)}
    </>
  );
}

/** Lo elegido, antes de guardar. */
export function VistaPrevia({ adjuntos, alQuitar }: { adjuntos: Adjunto[]; alQuitar: (a: Adjunto) => void }) {
  if (!adjuntos.length) return null;
  return (
    <ul className="vista-previa">
      {adjuntos.map((a, i) => (
        <li key={a.id}>
          {a.tipo === "video" ? (
            <video src={a.url} controls playsInline preload="metadata" aria-label={`Video ${i + 1}`} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={a.url} alt={`Foto ${i + 1}`} />
          )}
          <button type="button" className="boton claro" aria-label={`Quitar ${a.tipo} ${i + 1}`} onClick={() => alQuitar(a)}><X size={20} /> Quitar</button>
        </li>
      ))}
    </ul>
  );
}

function Medio({ foto, alAbrir }: { foto: Foto; alAbrir: () => void }) {
  const { url, fallo, alFallar } = useArchivo(foto.ruta);
  if (fallo) return <span className="medio-vacio">{foto.tipo === "video" ? "Video" : "Foto"} no disponible</span>;
  if (!url) return <span className="medio-vacio">Cargando…</span>;
  if (foto.tipo === "video") return <video src={url} controls playsInline preload="metadata" aria-label={`Video del ${fechaHora(foto.creado_en)}`} onError={alFallar} />;
  return (
    <button type="button" className="medio-foto" aria-label="Ver la foto en grande" onClick={alAbrir}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={foto.descripcion ?? `Foto del ${fechaHora(foto.creado_en)}`} loading="lazy" onError={alFallar} />
    </button>
  );
}

function Visor({ fotos, inicial, alCerrar }: { fotos: Foto[]; inicial: number; alCerrar: () => void }) {
  const [cual, setCual] = useState(inicial);
  const caja = useRef<HTMLDialogElement>(null);
  const foto = fotos[cual] ?? fotos[0];
  const { url, fallo } = useArchivo(foto.ruta);
  const mover = (n: number) => setCual((c) => (c + n + fotos.length) % fotos.length);
  useEffect(() => {
    // No se cierra al desmontar: se quita solo, y el aviso de cierre podría llegar cuando ya se abrió otra vez.
    if (!caja.current?.open) caja.current?.showModal();
  }, []);
  return (
    <dialog
      ref={caja} className="visor" aria-label="Foto en grande" onClose={alCerrar}
      onClick={(e) => e.target === caja.current && caja.current?.close()}
      onKeyDown={(e) => {
        if (fotos.length < 2) return;
        if (e.key === "ArrowRight") mover(1);
        if (e.key === "ArrowLeft") mover(-1);
      }}
    >
      <header>
        <span>{fotos.length > 1 ? `Foto ${cual + 1} de ${fotos.length}` : "Foto"}</span>
        <button type="button" className="boton claro" onClick={() => caja.current?.close()}><X size={22} /> Cerrar</button>
      </header>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && !fallo ? <img src={url} alt={foto.descripcion ?? `Foto del ${fechaHora(foto.creado_en)}`} /> : <p>{fallo ? "La foto no está disponible." : "Cargando…"}</p>}
      {fotos.length > 1 && (
        <footer>
          <button type="button" className="boton claro" onClick={() => mover(-1)}><ChevronLeft size={24} /> Anterior</button>
          <button type="button" className="boton claro" onClick={() => mover(1)}>Siguiente <ChevronRight size={24} /></button>
        </footer>
      )}
    </dialog>
  );
}

/** Las fotos y los videos de una nota. Al tocar una foto, se ve en grande. */
export function Medios({ fotos, alEliminar }: { fotos: Foto[]; alEliminar?: (f: Foto) => void }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const soloFotos = fotos.filter((f) => f.tipo !== "video");
  if (!fotos.length) return null;
  const inicial = soloFotos.findIndex((f) => f.id === abierta);
  return (
    <>
      <ul className={`medios ${fotos.length === 1 ? "medios-uno" : ""}`}>
        {fotos.map((f) => (
          <li key={f.id}>
            <Medio foto={f} alAbrir={() => setAbierta(f.id)} />
            {alEliminar && <button type="button" className="boton claro" onClick={() => alEliminar(f)}><Trash2 size={20} /> Eliminar {f.tipo ?? "foto"}</button>}
          </li>
        ))}
      </ul>
      {inicial >= 0 && <Visor fotos={soloFotos} inicial={inicial} alCerrar={() => setAbierta(null)} />}
    </>
  );
}
