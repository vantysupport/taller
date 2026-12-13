"use client";

import { BookmarkPlus, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { Fuente } from "@/lib/fuentes";
import { anioEn, nombreDeDato, nombradoEn, sitioSeguro, tituloFicha } from "@/lib/guias";
import { cargarIndice, cargarMarca } from "@/lib/sii";
import { guardarDatoDeInternet } from "@/lib/store";

/** Lo que se propone guardar de una respuesta de internet. El mecánico lo revisa antes. */
export interface PropuestaDato {
  /** Lo que se preguntó, para sacar el vehículo si no está registrado. */
  pregunta: string;
  nombre: string;
  valor: string;
  marca: string;
  modelo: string;
  anio: string;
  fuentes: Fuente[];
}

const sitio = (url: string) => sitioSeguro(url) || url;

/** «GRAND VITARA» → «Grand Vitara». Las siglas cortas quedan igual: «BMW», «CX-5». */
const enTitulo = (t: string) => t.split(" ").map((p) => (p.length <= 3 || /\d/.test(p) ? p : p.charAt(0) + p.slice(1).toLowerCase())).join(" ");

export function GuardarDato({ propuesta }: { propuesta: PropuestaDato }) {
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState(propuesta);
  const [fuente, setFuente] = useState(propuesta.fuentes[0]?.url ?? "");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [ficha, setFicha] = useState<string | null>(null);
  const cambiar = (c: Partial<PropuestaDato>) => setF((x) => ({ ...x, ...c }));

  // Sin vehículo registrado, se busca en la pregunta la marca y el modelo de la nómina del SII.
  useEffect(() => {
    if (!abierto || propuesta.marca) return;
    let vigente = true;
    (async () => {
      const indice = await cargarIndice();
      const marca = nombradoEn(propuesta.pregunta, indice.marcas.map(([n]) => n));
      if (!marca || !vigente) return;
      const modelo = nombradoEn(propuesta.pregunta, (await cargarMarca(marca)).map((m) => m.nombre)) ?? "";
      const anio = anioEn(propuesta.pregunta);
      if (!vigente) return;
      const nombre = nombreDeDato(propuesta.pregunta, { marca, modelo, anio });
      setF((x) => (x.marca ? x : { ...x, marca: enTitulo(marca), modelo: enTitulo(modelo), anio: anio ? String(anio) : x.anio, nombre: x.nombre === propuesta.nombre ? nombre : x.nombre }));
    })().catch(() => {});
    return () => {
      vigente = false;
    };
  }, [abierto, propuesta]);

  if (ficha) {
    return (
      <p className="dato-guardado" role="status">
        <Check size={20} aria-hidden="true" /> Guardado. La próxima vez te respondo desde tu ficha. <Link href={`/guias?id=${ficha}`}>Ver la ficha</Link>
      </p>
    );
  }
  if (!abierto) {
    return (
      <button type="button" className="boton claro guardar-dato" onClick={() => setAbierto(true)}>
        <BookmarkPlus size={20} aria-hidden="true" /> Guardar este dato
      </button>
    );
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const anio = f.anio.trim() ? Number(f.anio) : null;
    if (!f.nombre.trim() || !f.valor.trim()) return setError("Escribe qué dato es y su valor.");
    if (!f.marca.trim()) return setError("Escribe la marca del vehículo: el dato sirve solo para ese vehículo.");
    if (anio !== null && (!Number.isInteger(anio) || anio < 1950 || anio > 2100)) return setError("El año tiene que ser como 2021, o dejarse vacío.");
    if (!fuente) return setError("Elige de qué página salió.");
    setError("");
    setGuardando(true);
    const id = await guardarDatoDeInternet({ marca: f.marca, modelo: f.modelo, anio, nombre: f.nombre, valor: f.valor, fuente });
    setGuardando(false);
    if (id) setFicha(id);
  };

  return (
    <form className="propuesta guardar-dato-form" onSubmit={enviar}>
      <p className="guardar-titulo"><strong>Revisa el dato antes de guardarlo.</strong> Compáralo con la página de la fuente.</p>
      <label className="campo"><span>Qué dato es</span><input value={f.nombre} maxLength={60} onChange={(e) => cambiar({ nombre: e.target.value })} placeholder="Ej.: Torque pernos de culata" /></label>
      <label className="campo"><span>Valor</span><input value={f.valor} maxLength={200} onChange={(e) => cambiar({ valor: e.target.value })} placeholder="Ej.: 85 Nm + 90°" /></label>
      <div className="guardar-vehiculo">
        <label className="campo"><span>Marca</span><input value={f.marca} maxLength={60} onChange={(e) => cambiar({ marca: e.target.value })} placeholder="Ej.: Toyota" /></label>
        <label className="campo"><span>Modelo</span><input value={f.modelo} maxLength={80} onChange={(e) => cambiar({ modelo: e.target.value })} placeholder="Ej.: Hilux" /></label>
        <label className="campo"><span>Año (opcional)</span><input value={f.anio} inputMode="numeric" maxLength={4} onChange={(e) => cambiar({ anio: e.target.value.replace(/\D/g, "") })} placeholder="Ej.: 2021" /></label>
      </div>
      <fieldset className="guardar-fuentes">
        <legend>De qué página salió</legend>
        {propuesta.fuentes.map((x) => (
          <label key={x.url}>
            <input type="radio" name="fuente" checked={fuente === x.url} onChange={() => setFuente(x.url)} />
            <span><strong>{sitio(x.url)}</strong> <small>{x.titulo}</small></span>
          </label>
        ))}
      </fieldset>
      {f.marca.trim() && <p className="suave">Se guarda en «{tituloFicha({ marca: f.marca, modelo: f.modelo, anio: Number(f.anio) || null })}», en Guías.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando}><Check size={20} aria-hidden="true" /> {guardando ? "Guardando…" : "Guardar dato"}</button>
        <button type="button" className="boton claro" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
    </form>
  );
}
