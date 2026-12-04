"use client";

import { Bus, Camera, CarFront, LoaderCircle, RefreshCw, RotateCcw, Truck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fotosDelModelo, type FotoModelo } from "@/lib/fotos";
import { cambiarFotoVehiculo, quitarFotoVehiculo, urlFoto, useTaller } from "@/lib/store";
import type { Vehiculo } from "@/lib/tipos";

type Datos = Pick<Vehiculo, "marca" | "modelo" | "anio" | "combustible"> & { tipo: Vehiculo["tipo"] | ""; foto?: string | null };

/**
 * Muestra la foto que eligió el taller o, si no hay, una foto real del modelo.
 * `detalle` agrega los enlaces al autor y la licencia, y permite ver otra foto.
 * Con `cambiar`, el taller puede subir la foto real del vehículo o volver a la referencial.
 */
export function FotoVehiculo({ vehiculo, detalle = false, cambiar }: {
  vehiculo: Datos;
  detalle?: boolean;
  cambiar?: { vehiculoId: string; ordenId: string };
}) {
  const { tipo, marca, modelo, anio, combustible } = vehiculo;
  const ruta = useTaller((s) => (vehiculo.foto ? (s.fotos.find((f) => f.id === vehiculo.foto)?.ruta ?? null) : null));
  const caja = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [propia, setPropia] = useState<string | null>(null);
  const [fotos, setFotos] = useState<FotoModelo[] | null>(null);
  const [cual, setCual] = useState(0);
  const [subiendo, setSubiendo] = useState(false);
  const subir = async (entrada: HTMLInputElement) => {
    const archivo = entrada.files?.[0];
    entrada.value = "";
    if (!archivo || !cambiar) return;
    setSubiendo(true);
    try {
      await cambiarFotoVehiculo(cambiar.vehiculoId, cambiar.ordenId, archivo);
    } finally {
      setSubiendo(false);
    }
  };

  // Solo se consulta cuando la tarjeta está por aparecer en pantalla.
  useEffect(() => {
    const nodo = caja.current;
    if (!nodo) return;
    const observador = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setVisible(true);
        observador.disconnect();
      },
      { rootMargin: "150px" },
    );
    observador.observe(nodo);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    setPropia(null);
    if (!ruta || !visible) return;
    let vigente = true;
    urlFoto(ruta).then((u) => vigente && setPropia(u), () => {});
    return () => {
      vigente = false;
    };
  }, [ruta, visible]);

  useEffect(() => {
    setFotos(null);
    setCual(0);
    if (ruta || !visible) return;
    if (marca.trim().length < 2 || !modelo.trim()) {
      setFotos([]);
      return;
    }
    let vigente = true;
    // La espera evita una consulta por cada letra mientras se escribe el modelo.
    const espera = setTimeout(() => {
      void fotosDelModelo({ marca: marca.trim(), modelo: modelo.trim(), anio, combustible }).then((f) => vigente && setFotos(f));
    }, 700);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [ruta, visible, marca, modelo, anio, combustible]);

  const actual = !ruta && fotos?.length ? fotos[cual % fotos.length] : null;
  const imagen = ruta ? propia : actual?.url;
  const cargando = ruta ? !propia : fotos === null;
  const Icono = tipo === "bus" ? Bus : tipo === "camion" || tipo === "tracto" ? Truck : CarFront;

  return (
    <figure className="foto-vehiculo" ref={caja}>
      <div className="foto-vehiculo-marco">
        {imagen ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={imagen} src={imagen} alt={`${ruta ? "Foto del taller" : "Foto referencial"}: ${marca} ${modelo}`} referrerPolicy="no-referrer"
            onError={() => (ruta ? setPropia(null) : setFotos((f) => f?.filter((x) => x.url !== imagen) ?? []))}
          />
        ) : (
          <span className="foto-vehiculo-vacia"><Icono size={40} strokeWidth={1.4} aria-hidden="true" />{cargando ? "Buscando foto…" : "Sin foto confiable"}</span>
        )}
        {imagen && <span className="foto-vehiculo-tipo">{ruta ? "Foto del taller" : "Foto referencial"}</span>}
      </div>
      {cambiar && (
        <div className="foto-vehiculo-cambiar">
          <label className={`boton claro subir ${subiendo ? "inactivo" : ""}`}>
            {subiendo ? <LoaderCircle size={20} className="girando" aria-hidden="true" /> : <Camera size={20} aria-hidden="true" />}
            {subiendo ? "Subiendo…" : "Cambiar foto"}
            <input type="file" accept="image/*" disabled={subiendo} aria-label="Tomar o elegir la foto del vehículo" onChange={(e) => void subir(e.target)} />
          </label>
          {ruta && (
            <button type="button" className="boton texto" disabled={subiendo} onClick={() => void quitarFotoVehiculo(cambiar.vehiculoId)}>
              <RotateCcw size={18} aria-hidden="true" /> Usar foto referencial
            </button>
          )}
        </div>
      )}
      {actual && (
        <figcaption>
          {detalle ? (
            <>
              <span>
                Foto: <a href={actual.pagina} target="_blank" rel="noopener noreferrer">{actual.autor}</a>,{" "}
                {actual.licenciaUrl ? <a href={actual.licenciaUrl} target="_blank" rel="noopener noreferrer">{actual.licencia}</a> : actual.licencia}. Recortada. Puede ser otra versión.
              </span>
              {fotos && fotos.length > 1 && (
                <button type="button" className="boton texto" onClick={() => setCual((n) => n + 1)}><RefreshCw size={15} /> Ver otra</button>
              )}
            </>
          ) : (
            <span>Foto: {actual.autor}, {actual.licencia}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
