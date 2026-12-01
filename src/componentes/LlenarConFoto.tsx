"use client";

import { Camera, Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apoyoListo, mirarFotoConIA, motivoSinApoyo, useApoyo } from "@/lib/apoyo";
import { aplicarSugerencias, proponer } from "@/lib/lectura";
import type { LecturaFoto } from "@/lib/protocolo";
import { datosDeVehiculo, nombreCandidato, NO_VEHICULO, patenteValida, preguntaVehiculo, reconocer, SI_VEHICULO, type Candidato } from "@/lib/reconocer";
import { agregarFotoFicha, avisar, ejecutar, leerArchivo, usarVehiculo, useTaller } from "@/lib/store";
import { placaBonita } from "@/lib/texto";

interface Resultado {
  foto: string;
  lectura: LecturaFoto;
  candidatos: Candidato[];
}

/** Llena el vehículo con una foto. Cada dato se confirma antes de anotarlo. */
export function LlenarConFoto() {
  const { disponible, activa } = useApoyo();
  const [leyendo, setLeyendo] = useState(false);
  const [r, setR] = useState<Resultado | null>(null);
  const [quitadas, setQuitadas] = useState<ReadonlySet<string>>(new Set());
  const { ficha, vehiculos, clientes } = useTaller();
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);

  async function recibir(entrada: HTMLInputElement) {
    const archivo = entrada.files?.[0];
    entrada.value = "";
    if (!archivo || leyendo) return;
    control.current?.abort();
    const este = new AbortController();
    control.current = este;
    setR(null);
    setLeyendo(true);
    try {
      const jpg = await leerArchivo(archivo);
      if (!jpg || este.signal.aborted || !agregarFotoFicha(jpg)) return;
      const foto = useTaller.getState().fotosFicha.at(-1)?.url ?? "";
      if (!apoyoListo("foto")) return avisar("La foto quedó guardada, pero la IA no está disponible ahora. Escribe los datos.", { error: true });
      const lectura = await mirarFotoConIA(jpg, este.signal);
      const candidatos = await reconocer(lectura, useTaller.getState().ficha);
      if (este.signal.aborted) return;
      setQuitadas(new Set());
      setR({ foto, lectura, candidatos });
    } catch (e) {
      if (!este.signal.aborted) avisar(`${motivoSinApoyo(e)} La foto quedó guardada. Escribe los datos.`, { error: true });
    } finally {
      if (control.current === este) setLeyendo(false);
    }
  }

  // Se compara con lo que hay escrito ahora: pudo cambiar mientras se leía la foto.
  const placa = r && !ficha.placa.trim() ? patenteValida(r.lectura.placa) : "";
  const vehiculo = placa ? vehiculos.find((v) => v.placa === placa) : undefined;
  const dueno = clientes.find((c) => c.id === vehiculo?.cliente_id);
  const { sugerencias, diferencias } = r ? proponer(r.lectura, ficha, ficha.trabajos.map((t) => t.titulo)) : { sugerencias: [], diferencias: [] };
  const elegidas = sugerencias.filter((s) => !quitadas.has(s.id));
  const [primero, ...otros] = r && !(ficha.marca.trim() && ficha.modelo.trim()) ? r.candidatos : [];

  // Después de responder cuál es, no se advierte que la foto decía otra cosa.
  const yaRespondio = () => setR((x) => x && { ...x, candidatos: [], lectura: { ...x.lectura, marca: "", modelo: "" } });
  const usarCandidato = (c: Candidato) => {
    void ejecutar([{ tipo: "completar_ficha", datos: datosDeVehiculo(c), trabajos: [] }], null, () => {});
    yaRespondio();
  };
  const usarDatos = () => {
    if (!r) return;
    const { datos, trabajos } = aplicarSugerencias(elegidas);
    void ejecutar([{ tipo: "completar_ficha", datos, trabajos }], null, () => {});
    setR(null);
  };
  const alternar = (id: string) =>
    setQuitadas((antes) => {
      const nuevas = new Set(antes);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });

  if (disponible !== true || !activa) return null;
  return (
    <div className="llenar-foto">
      <label className={`boton subir ${leyendo ? "inactivo" : ""}`}>
        {leyendo ? <LoaderCircle size={22} className="girando" aria-hidden="true" /> : <Camera size={22} aria-hidden="true" />} {leyendo ? "Mirando la foto…" : "Llenar con una foto"}
        <input type="file" accept="image/*" disabled={leyendo} aria-label="Llenar el vehículo con una foto" onChange={(e) => void recibir(e.target)} />
      </label>
      {!r && <p className="suave">Toma el vehículo de frente, con la patente visible. La IA propone los datos y tú los confirmas. La foto se envía a Groq.</p>}
      {r && (
        <div className="llenar-foto-resultado" aria-live="polite">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {r.foto && <img src={r.foto} alt="La foto que se está revisando" />}
          <div>
            {vehiculo && dueno ? (
              <>
                <strong>Leí la patente {placaBonita(placa)}. Ya vino antes: {vehiculo.marca} {vehiculo.modelo}, de {dueno.nombre}. ¿Es el mismo?</strong>
                <div className="fila-botones">
                  <button
                    type="button" className="boton"
                    onClick={() => {
                      usarVehiculo(vehiculo, dueno);
                      setR(null);
                    }}
                  >
                    <Check size={20} /> Sí, usar sus datos
                  </button>
                  {/* No puede haber dos vehículos con la misma patente: se leyó mal. */}
                  <button type="button" className="boton claro" onClick={() => setR({ ...r, lectura: { ...r.lectura, placa: "" } })}>No, es otro</button>
                </div>
              </>
            ) : primero ? (
              <>
                <strong>{preguntaVehiculo(primero)}</strong>
                <div className="fila-botones">
                  <button type="button" className="boton" onClick={() => usarCandidato(primero)}><Check size={20} /> {SI_VEHICULO}</button>
                  {otros.map((o) => <button key={nombreCandidato(o)} type="button" className="boton claro" onClick={() => usarCandidato(o)}>Es {nombreCandidato(o)}</button>)}
                  <button type="button" className="boton claro" onClick={yaRespondio}>{NO_VEHICULO}</button>
                </div>
                <span className="suave">Si es otro, elige la marca y el modelo más abajo.</span>
              </>
            ) : sugerencias.length > 0 ? (
              <>
                <strong>Revisa lo que se leyó en la foto. ¿Está bien?</strong>
                {sugerencias.map((s) => (
                  <label key={s.id} className="casilla">
                    <input type="checkbox" checked={!quitadas.has(s.id)} onChange={() => alternar(s.id)} />
                    <span>{s.etiqueta}: {s.valor}</span>
                  </label>
                ))}
                <div className="fila-botones">
                  <button type="button" className="boton" disabled={!elegidas.length} onClick={usarDatos}><Check size={20} /> Usar lo marcado</button>
                  <button type="button" className="boton claro" onClick={() => setR(null)}>No usar</button>
                </div>
              </>
            ) : (
              <>
                <strong>Listo. No hay más datos para confirmar.</strong>
                <span className="suave">Revisa los datos más abajo. Si falta algo, escríbelo o prueba con otra foto.</span>
              </>
            )}
            {diferencias.map((d) => <span key={d} className="suave">Ojo. {d}. No lo cambié.</span>)}
          </div>
        </div>
      )}
    </div>
  );
}
