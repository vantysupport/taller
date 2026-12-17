"use client";

import { BookOpen, CircuitBoard, ClipboardCheck, ListChecks, Plus, Search, TriangleAlert } from "lucide-react";
import { EncabezadoPaso } from "./EscanerDiseno";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Dictar } from "./Dictar";
import { FilaGuia } from "./Guias";
import { buscarCodigos, cuantosCodigos, leerCodigos, type InfoCodigo } from "@/lib/codigos";
import { guiasDelCodigo } from "@/lib/guias";
import { useTaller } from "@/lib/store";

const MAX_LISTA = 40;

const LETRA: Record<string, string> = { P: "Motor y transmisión", B: "Carrocería", C: "Chasis", U: "Red entre módulos" };
const SUBSISTEMA_P: Record<string, string> = {
  "0": "Mezcla aire y combustible", "1": "Mezcla aire y combustible", "2": "Combustible e inyectores", "3": "Encendido y fallas de cilindro",
  "4": "Control de emisiones", "5": "Velocidad, ralentí y entradas", "6": "Computador y salidas", "7": "Transmisión", "8": "Transmisión", "9": "Transmisión", A: "Sistema híbrido",
};

/** Cómo se lee el código, letra por letra (norma SAE J2012). */
function PartesCodigo({ info }: { info: InfoCodigo }) {
  const c = info.codigo.toUpperCase();
  if (!/^[PBCU][0-9A-F]{4}$/.test(c)) return null;
  const partes = [
    { t: c[0], d: LETRA[c[0]] },
    { t: c[1], d: info.generico ? "Genérico (igual en todas las marcas)" : "Del fabricante" },
    { t: c[2], d: c[0] === "P" ? SUBSISTEMA_P[c[2]] ?? "Subsistema" : "Subsistema" },
    { t: c.slice(3), d: "Falla específica" },
  ];
  return (
    <div className="codigo-partes" aria-label="Cómo se lee el código">
      {partes.map((p) => <span key={p.d + p.t}><strong>{p.t}</strong><small>{p.d}</small></span>)}
    </div>
  );
}

function TarjetaCodigo({ info }: { info: InfoCodigo }) {
  const guias = useTaller((s) => s.guias);
  const relacionadas = useMemo(() => guiasDelCodigo(info, guias), [info, guias]);
  const titulo = info.titulo ? `${info.codigo}: ${info.titulo}` : info.codigo;
  const nueva = `/guias?nueva=1&${new URLSearchParams({ titulo })}`;

  return (
    <article className="panel codigo ficha-codigo">
      <header className="ficha-codigo-cabecera">
        <span className="ficha-codigo-numero">{info.codigo}</span>
        <div>
          <h2>{info.titulo ?? (info.generico ? "Código genérico" : "Código de la marca")}</h2>
          <p className="insignias">
            <span className={`insignia ${info.generico ? "estado-terminado" : "pago-pendiente"}`}>{info.generico ? "Genérico: igual en todas las marcas" : "Propio de cada marca"}</span>
            <span className="insignia">{info.sistema}</span>
          </p>
        </div>
      </header>
      <PartesCodigo info={info} />

      {!info.generico && (
        <p className="nota">Los códigos que empiezan con {info.codigo.slice(0, 2)} los define cada fabricante. El significado cambia según la marca: búscalo en el manual o pregúntale al asistente nombrando la marca, por ejemplo «¿qué significa {info.codigo} en Toyota?».</p>
      )}
      {info.generico && !info.familia && <p className="nota">Este código genérico no está en la lista. Revisa su descripción en el escáner.</p>}

      {info.familia && (
        <>
          <section className="ficha-apartado">
            <h3><ListChecks size={22} aria-hidden="true" /> Causas más comunes</h3>
            <ul className="lista-codigo">{info.familia.causas.map((c) => <li key={c}>{c}</li>)}</ul>
          </section>
          <section className="ficha-apartado">
            <h3><ClipboardCheck size={22} aria-hidden="true" /> Qué revisar, en orden</h3>
            <ol className="pasos">
              {info.familia.revisar.map((r, i) => (
                <li key={r} className="paso paso-fijo"><span className="paso-numero" aria-hidden="true">{i + 1}</span><span className="paso-texto">{r}</span></li>
              ))}
            </ol>
          </section>
          {info.familia.ojo && <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> {info.familia.ojo}</p>}
        </>
      )}

      {relacionadas.length > 0 && (
        <section className="ficha-apartado">
          <h3><BookOpen size={22} aria-hidden="true" /> Tus guías relacionadas</h3>
          <div className="filas">{relacionadas.map((g) => <FilaGuia key={g.id} guia={g} />)}</div>
        </section>
      )}
      <div className="fila-botones">
        <Link href={nueva} className="boton claro"><Plus size={20} /> Escribir una guía para este código</Link>
      </div>
    </article>
  );
}

/** Buscar qué significa un código de falla y qué revisar. `pedido` viene del enlace (?c=P0420). */
export function BuscarCodigo({ pedido }: { pedido: string }) {
  const [texto, setTexto] = useState(pedido);
  // El asistente puede abrir otro código con la página ya abierta.
  useEffect(() => setTexto(pedido), [pedido]);

  const exactos = useMemo(() => leerCodigos(texto), [texto]);
  const resultados = useMemo(() => (texto.trim() ? buscarCodigos(texto) : []), [texto]);

  return (
    <>
      <section className="panel paso-escaner">
      <EncabezadoPaso Icono={CircuitBoard} titulo="Buscar un código de falla" texto={<>Escribe o dicta el código que muestra el escáner, por ejemplo <strong>P0301</strong>, o busca por palabra, como «oxígeno» o «cilindro 3». Hay {cuantosCodigos()} códigos genéricos.</>} />
      <div className="agregar">
        <label className="buscador">
          <Search size={26} aria-hidden="true" />
          <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: P0420" aria-label="Código de falla o palabra" autoCapitalize="characters" />
        </label>
        <Dictar compacto etiqueta="Dictar el código" alTexto={(t) => setTexto(t.replace(/[.!?¿¡]+/g, "").trim())} />
      </div>
      </section>

      {exactos.length > 0 ? (
        resultados.map((info) => <TarjetaCodigo key={info.codigo} info={info} />)
      ) : texto.trim() ? (
        resultados.length ? (
          <div className="filas">
            {resultados.slice(0, MAX_LISTA).map((info) => (
              <button key={info.codigo} type="button" className="fila fila-simple" onClick={() => setTexto(info.codigo)}>
                <span className="codigo-letras">{info.codigo}</span>
                <span className="fila-texto"><strong>{info.titulo}</strong><span className="suave">{info.sistema}</span></span>
              </button>
            ))}
            {resultados.length > MAX_LISTA && <p className="suave">Hay {resultados.length - MAX_LISTA} más. Escribe más palabras para acotar.</p>}
          </div>
        ) : (
          <p className="nota">No encontré códigos con esa búsqueda. Escribe el código completo, con su letra: P, B, C o U y cuatro caracteres.</p>
        )
      ) : (
        <div className="nota guia-leer-codigo">
          <p><strong>Cómo leer un código:</strong> la letra dice el sistema. <strong>P</strong> es motor y caja, <strong>B</strong> carrocería, <strong>C</strong> chasis (ABS, dirección) y <strong>U</strong> comunicación entre módulos.</p>
          <p>Si el número siguiente es <strong>0</strong> (P0…, U0…), el código es genérico y significa lo mismo en todas las marcas. Si es <strong>1</strong> (P1…), lo define cada fabricante.</p>
        </div>
      )}

      <p className="suave">Es una orientación para empezar a revisar, no un diagnóstico. Confirma siempre con el escáner, las mediciones y los datos del fabricante.</p>
    </>
  );
}
