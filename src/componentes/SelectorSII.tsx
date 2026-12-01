"use client";

import { BadgeCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { MARCAS } from "@/lib/catalogo";
import {
  alElegirAnio, alElegirMarca, alElegirModelo, alElegirVersion, aniosDeMarca, aniosDeModelo, anioValido, carroceriasDe, modelosDelAnio, versionesDe,
  type DatosModelo,
} from "@/lib/seleccion";
import { cargarIndice, cargarMarca, describirVersion, mismoNombre, type IndiceSII, type ModeloSII } from "@/lib/sii";
import { NOMBRE_TIPO, TIPOS_VEHICULO, type TipoVehiculo } from "@/lib/tipos";
import { Combo } from "./Combo";

const FRECUENTES = MARCAS.slice(0, 14);
const CARROCERIAS = TIPOS_VEHICULO.map((t) => ({ valor: t, texto: NOMBRE_TIPO[t] }));

/** Marca, año, modelo, versión y carrocería, según la nómina del SII. También acepta vehículos que no están en la lista. */
export function SelectorSII({ datos, alCambiar }: { datos: DatosModelo; alCambiar: (c: Partial<DatosModelo>) => void }) {
  const [indice, setIndice] = useState<IndiceSII | null>(null);
  const [modelos, setModelos] = useState<ModeloSII[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vigente = true;
    cargarIndice().then((i) => vigente && setIndice(i), () => vigente && setError(true));
    return () => {
      vigente = false;
    };
  }, []);

  useEffect(() => {
    let vigente = true;
    setModelos([]);
    setCargando(datos.marca.trim() !== "");
    cargarMarca(datos.marca).then(
      (m) => {
        if (!vigente) return;
        setModelos(m);
        setCargando(false);
        setError(false);
      },
      () => {
        if (!vigente) return;
        setCargando(false);
        setError(true);
      },
    );
    return () => {
      vigente = false;
    };
  }, [datos.marca]);

  const anio = anioValido(datos.anio);
  const modelo = useMemo(() => modelos.find((m) => mismoNombre(m.nombre, datos.modelo)), [modelos, datos.modelo]);
  const marcas = useMemo(() => indice?.marcas.map(([nombre]) => nombre) ?? [], [indice]);
  const anios = useMemo(() => aniosDeMarca(modelos), [modelos]);
  const aniosPropios = useMemo(() => aniosDeModelo(modelo), [modelo]);
  const nombres = useMemo(() => modelosDelAnio(modelos, anio).map((m) => m.nombre), [modelos, anio]);
  const versiones = useMemo(() => versionesDe(modelo, anio), [modelo, anio]);
  const carrocerias = useMemo(() => carroceriasDe(modelo, anio), [modelo, anio]);
  const opcionesVersion = useMemo(
    () => [{ valor: "", texto: "Sin elegir" }, ...versiones.map((v) => ({ valor: v.codigo, texto: describirVersion(v) }))],
    [versiones],
  );

  // Cubre los modelos que llegan por voz antes de que termine de cargar la marca.
  useEffect(() => {
    if (modelo && !datos.tipo && carrocerias.length === 1) alCambiar({ tipo: carrocerias[0] });
  }, [modelo, datos.tipo, carrocerias, alCambiar]);

  const hayMarca = datos.marca.trim() !== "";
  const hayModelo = datos.modelo.trim() !== "";
  const ayudaCarroceria = datos.codigo_sii
    ? "Según la versión elegida."
    : carrocerias.length > 1 && !datos.tipo
      ? versiones.length
        ? "Este modelo tiene varias carrocerías. Elige la versión o la carrocería."
        : "Este modelo tiene varias carrocerías. Elige la que corresponde."
      : carrocerias.length === 1 && datos.tipo === carrocerias[0]
        ? "Según el modelo. Cámbiala si no corresponde."
        : "Elige la que corresponde al vehículo.";

  return (
    <>
      <div className="rejilla">
        <Combo
          etiqueta="Marca" valor={datos.marca} opciones={marcas} destacadas={FRECUENTES} placeholder="Busca o elige" maxLength={60}
          alCambiar={(marca) => alCambiar(alElegirMarca(datos, marca))}
          mensajeVacio={indice ? "No está en la lista. Puedes escribirla igual." : "Cargando marcas…"}
        />
        <Combo
          etiqueta="Año (si lo sabes)" valor={datos.anio} opciones={anios} destacadas={aniosPropios} tituloDestacadas="De este modelo" inputMode="numeric" maxLength={4}
          placeholder={hayMarca ? "Ej.: 2018" : "Elige antes la marca"}
          alCambiar={(texto) => alCambiar(alElegirAnio(datos, modelos, texto))}
          mensajeVacio={!hayMarca ? "Elige antes la marca." : cargando ? "Cargando años…" : "Ese año no está en la nómina. Puedes usarlo igual."}
        />
        <Combo
          etiqueta="Modelo" valor={datos.modelo} opciones={nombres} maxLength={80}
          placeholder={!hayMarca ? "Elige antes la marca" : anio ? `Modelos ${anio}` : "Busca o elige"}
          alCambiar={(nombre) => alCambiar(alElegirModelo(datos, modelos, nombre))}
          mensajeVacio={!hayMarca ? "Elige antes la marca." : cargando ? "Cargando modelos…" : "No está en la lista. Puedes escribirlo igual."}
        />
      </div>

      {versiones.length > 0 && (
        <Combo
          etiqueta={`Versión (opcional, ${versiones.length} en la lista del SII)`} estricto valor={datos.codigo_sii ?? ""} opciones={opcionesVersion}
          placeholder="Busca por motor, combustible o tracción"
          alCambiar={(codigo) => alCambiar(alElegirVersion(datos, versiones.find((v) => v.codigo === codigo)))}
        />
      )}
      {datos.codigo_sii && <p className="sello verificado"><BadgeCheck size={16} /> Datos de la nómina del SII, código {datos.codigo_sii}</p>}
      {!error && modelo && anio && versiones.length === 0 && (
        <p className="suave">
          {indice && anio > indice.anioMaximo
            ? `La nómina del SII llega hasta el año ${indice.anioMaximo}. Completa los datos a mano.`
            : "La nómina del SII no tiene este modelo para ese año. Revisa el año o completa los datos a mano."}
        </p>
      )}
      {error && <p className="suave">No se pudo cargar la lista del SII. Puedes escribir los datos a mano.</p>}

      {hayMarca && hayModelo ? (
        <>
          <Combo
            etiqueta="Carrocería" estricto valor={datos.tipo} opciones={CARROCERIAS} destacadas={carrocerias} tituloDestacadas="De este modelo"
            placeholder="Elige la carrocería" alCambiar={(tipo) => alCambiar({ tipo: tipo as TipoVehiculo })}
          />
          <p className="suave">{ayudaCarroceria}</p>
        </>
      ) : (
        <p className="suave">Elige la marca y el modelo.</p>
      )}
    </>
  );
}
