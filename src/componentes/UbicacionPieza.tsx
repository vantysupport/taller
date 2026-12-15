"use client";

import { Camera, Image as Imagen, MapPin, Video, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CausaProbable } from "@/lib/escaner";
import { guardarGuia, soltarFotosGuia, subirFotoGuia, useTaller } from "@/lib/store";
import { MAX_FOTOS_GUIA } from "@/lib/guias";
import { NOMBRE_ZONA, ZONAS, type Zona } from "@/lib/zonas";
import type { Disposicion } from "@/lib/dibujo";
import { DiagramaPieza, DiagramaZona } from "./DiagramaZona";
import { enlaceGuia, FotoGuia } from "./Guias";
import { BotonesFoto } from "./TomarFoto";

/** Para qué vehículo queda guardada la ubicación. */
export interface ParaVehiculo {
  marca: string;
  modelo: string;
  motor: string;
}

const AVISO_IA = /\s*\(?ubicaci[oó]n habitual[^)]*\)?\.?\s*$/i;
const sinAviso = (t: string) => t.replace(AVISO_IA, "").trim();
/** «Sensor de oxígeno B1S2 (después del catalizador) defectuoso» → «Sensor de oxígeno B1S2 (después del catalizador)». */
const piezaDe = (causa: string) =>
  causa.replace(/\s+(?:defectuos[oa]s?|dañad[oa]s?|suci[oa]s?|deteriorad[oa]s?|gastad[oa]s?|obstruid[oa]s?|tapad[oa]s?|quemad[oa]s?|suelt[oa]s?|roto|rot[oa]s?|malo|mal[oa]s?|fallando|con falla|en mal estado|desconectad[oa]s?|cortad[oa]s?|con señal baja|o (?:sucio|dañado|defectuoso)\b)\b.*$/i, "").trim().slice(0, 120);

/** Dónde está la pieza de una causa: la del taller si ya se confirmó, o la de la IA con su zona. */
/** Para buscar fotos y videos de la pieza en internet: «Ford EcoSport 2006 PCM ubicación». */
function BuscarEnInternet({ vehiculo, pieza }: { vehiculo: string; pieza: string }) {
  if (!vehiculo || !pieza) return null;
  const q = encodeURIComponent(`${vehiculo} ${pieza} ubicación`);
  return (
    <div className="fila-botones ubicacion-buscar">
      <a className="boton claro" href={`https://www.google.com/search?tbm=isch&q=${q}`} target="_blank" rel="noopener noreferrer"><Imagen size={20} /> Fotos de esta pieza</a>
      <a className="boton claro" href={`https://www.youtube.com/results?search_query=${q}`} target="_blank" rel="noopener noreferrer"><Video size={20} /> Videos</a>
    </div>
  );
}

export function UbicacionPieza({ causa, para, vehiculo, disposicion, alGuardada }: {
  causa: CausaProbable; para: ParaVehiculo | null; vehiculo: string; disposicion?: Disposicion; alGuardada: (id: string) => void;
}) {
  const guia = useTaller((s) => (causa.ubicacion_guia ? s.guias.find((g) => g.id === causa.ubicacion_guia) : undefined));
  const [abierto, setAbierto] = useState(false);

  if (guia) {
    return (
      <div className="ubicacion-pieza confirmada">
        <p className="ubicacion-titulo"><MapPin size={20} aria-hidden="true" /> <strong>Dónde está</strong> <span className="insignia estado-terminado">Confirmado por el taller</span></p>
        <div className="ubicacion-cuerpo">
          {guia.zona && <DiagramaZona zona={guia.zona} pieza={guia.titulo.replace(/^ubicaci[oó]n:\s*/i, "")} confirmada />}
          <div className="ubicacion-texto">
            {guia.pasos && <p>{guia.pasos}</p>}
            {guia.fotos.length > 0 && <div className="fotos">{guia.fotos.slice(0, 3).map((r, i) => <FotoGuia key={r} ruta={r} numero={i + 1} />)}</div>}
            <Link href={enlaceGuia(guia.id)}>Ver o corregir esta ubicación</Link>
          </div>
        </div>
      </div>
    );
  }
  if (!causa.ubicacion && !causa.zona && !causa.componente) return null;
  const nombre = causa.pieza || piezaDe(causa.causa);
  const dudosa = causa.certeza === "no_segura";
  return (
    <div className={`ubicacion-pieza${dudosa ? " dudosa" : ""}`}>
      <p className="ubicacion-titulo">
        <MapPin size={20} aria-hidden="true" /> <strong>Dónde está</strong>
        <span className={`insignia${dudosa ? " pago-pendiente" : ""}`}>{dudosa ? "La IA no está segura en este modelo" : "Según la IA"}</span>
      </p>
      <div className="ubicacion-cuerpo">
        <DiagramaPieza componente={causa.componente} zona={causa.zona} disposicion={disposicion} pieza={nombre} certeza={causa.certeza === "confirmada" ? "confirmada" : dudosa ? "no_segura" : "habitual"} />
        <div className="ubicacion-texto">
          {causa.ubicacion && <p>{causa.ubicacion}</p>}
          <BuscarEnInternet vehiculo={vehiculo} pieza={nombre} />
          {!abierto && para && (
            <button type="button" className="boton claro" onClick={() => setAbierto(true)}><Camera size={20} /> Guardar la ubicación real</button>
          )}
          {!para && <p className="suave">Para guardar la ubicación real, elige el vehículo o usa un informe con marca y modelo.</p>}
        </div>
      </div>
      {abierto && para && <GuardarUbicacion causa={causa} para={para} alCerrar={() => setAbierto(false)} alGuardada={alGuardada} />}
    </div>
  );
}

function GuardarUbicacion({ causa, para, alCerrar, alGuardada }: { causa: CausaProbable; para: ParaVehiculo; alCerrar: () => void; alGuardada: (id: string) => void }) {
  const [pieza, setPieza] = useState(() => causa.pieza || piezaDe(causa.causa));
  const [zona, setZona] = useState<Zona | "">(causa.zona ?? "");
  // Lo que la IA no está segura, se guarda solo con lo que el mecánico vio.
  const [detalle, setDetalle] = useState(() => (causa.certeza === "no_segura" ? "" : sinAviso(causa.ubicacion ?? "")));
  const [fotos, setFotos] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  // Si se cierra sin guardar, las fotos subidas se borran.
  const pendientes = useRef<string[]>([]);
  pendientes.current = fotos;
  const guardada = useRef(false);
  useEffect(() => () => {
    if (!guardada.current) soltarFotosGuia(pendientes.current);
  }, []);

  const subir = async (archivos: File[]) => {
    setSubiendo(true);
    for (const a of archivos.slice(0, MAX_FOTOS_GUIA - fotos.length)) {
      const ruta = await subirFotoGuia(a);
      if (ruta) setFotos((f) => [...f, ruta]);
    }
    setSubiendo(false);
  };

  const guardar = async () => {
    if (!pieza.trim()) return;
    setGuardando(true);
    const id = await guardarGuia({
      titulo: `Ubicación: ${pieza.trim()}`.slice(0, 160),
      categoria: "ubicacion",
      marca: para.marca.slice(0, 60),
      modelo: para.modelo.slice(0, 80) || null,
      // Para todos los años del modelo: se puede acotar después en Guías.
      anio_desde: null,
      anio_hasta: null,
      tipo: null,
      motor: para.motor.slice(0, 60) || null,
      pasos: detalle.trim().slice(0, 2000),
      datos: [],
      repuestos: null,
      herramientas: null,
      tiempo_min: null,
      fotos,
      archivos: [],
      zona: zona || null,
      fijada: false,
    });
    setGuardando(false);
    if (!id) return;
    guardada.current = true;
    alGuardada(id);
    alCerrar();
  };

  const vehiculo = [para.marca, para.modelo, para.motor].filter(Boolean).join(" ");
  return (
    <div className="ubicacion-form">
      <p>Quedará guardada para <strong>{vehiculo}</strong>. La próxima vez que llegue uno igual, se mostrará esta ubicación con tus fotos.</p>
      <label className="campo">
        <span>Pieza</span>
        <input value={pieza} onChange={(e) => setPieza(e.target.value)} maxLength={120} placeholder="Ej.: Sensor de oxígeno después del catalizador" />
      </label>
      <label className="campo">
        <span>Zona del vehículo</span>
        <select value={zona} onChange={(e) => setZona(e.target.value as Zona | "")}>
          <option value="">Elegir la zona</option>
          {ZONAS.map((z) => <option key={z} value={z}>{NOMBRE_ZONA[z]}</option>)}
        </select>
      </label>
      {zona && <DiagramaZona zona={zona} pieza={pieza} compacto />}
      <label className="campo">
        <span>Dónde está y cómo se llega</span>
        <textarea value={detalle} onChange={(e) => setDetalle(e.target.value)} rows={3} maxLength={2000} placeholder="Ej.: Bajo el auto, después del catalizador, lado derecho. Se llega sin sacar nada." />
      </label>
      <BotonesFoto multiple disabled={subiendo || fotos.length >= MAX_FOTOS_GUIA} ocupado={subiendo} textoCamara="Foto de la pieza" textoGaleria="Desde la galería" alElegir={(f) => void subir(f)} />
      {fotos.length > 0 && <div className="fotos">{fotos.map((r, i) => <FotoGuia key={r} ruta={r} numero={i + 1} alQuitar={() => { soltarFotosGuia([r]); setFotos((f) => f.filter((x) => x !== r)); }} />)}</div>}
      <div className="fila-botones">
        <button type="button" className="boton" disabled={!pieza.trim() || subiendo || guardando} onClick={() => void guardar()}>Guardar ubicación</button>
        <button type="button" className="boton texto" onClick={alCerrar}><X size={20} /> Cancelar</button>
      </div>
    </div>
  );
}
