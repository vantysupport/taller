"use client";

import { Plus, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Dictar } from "@/componentes/Dictar";
import { FilaGuia } from "@/componentes/Guias";
import { Titulo } from "@/componentes/Piezas";
import { buscarCodigos, cuantosCodigos, leerCodigos, type InfoCodigo } from "@/lib/codigos";
import { textoDeGuia } from "@/lib/guias";
import { normalizar } from "@/lib/texto";
import { useTaller } from "@/lib/store";
import type { Guia } from "@/lib/tipos";

const MAX_LISTA = 40;

/** Las guías que nombran el código o hablan del mismo sistema. Cada palabra o frase se busca completa. */
function guiasDelCodigo(info: InfoCodigo, guias: Guia[]): Guia[] {
  const buscadas = [info.codigo, ...(info.familia?.buscar ?? [])].map((b) => normalizar(b));
  return guias
    .filter((g) => {
      const texto = ` ${normalizar(textoDeGuia(g)).replace(/[^a-z0-9ñ]+/g, " ")} `;
      return buscadas.some((b) => texto.includes(` ${b} `));
    })
    .slice(0, 6);
}

function TarjetaCodigo({ info }: { info: InfoCodigo }) {
  const guias = useTaller((s) => s.guias);
  const relacionadas = useMemo(() => guiasDelCodigo(info, guias), [info, guias]);
  const titulo = info.titulo ? `${info.codigo}: ${info.titulo}` : info.codigo;
  const nueva = `/guias?nueva=1&${new URLSearchParams({ titulo })}`;

  return (
    <article className="panel codigo">
      <header className="guia-cabecera">
        <h2><span className="codigo-letras">{info.codigo}</span> {info.titulo ?? (info.generico ? "Código genérico" : "Código de la marca")}</h2>
        <p className="insignias">
          <span className={`insignia ${info.generico ? "estado-terminado" : "pago-pendiente"}`}>{info.generico ? "Genérico: igual en todas las marcas" : "Propio de cada marca"}</span>
          <span className="insignia">{info.sistema}</span>
        </p>
      </header>

      {!info.generico && (
        <p className="nota">Los códigos que empiezan con {info.codigo.slice(0, 2)} los define cada fabricante. El significado cambia según la marca: búscalo en el manual o pregúntale al asistente nombrando la marca, por ejemplo «¿qué significa {info.codigo} en Toyota?».</p>
      )}
      {info.generico && !info.familia && <p className="nota">Este código genérico no está en la lista. Revisa su descripción en el escáner.</p>}

      {info.familia && (
        <>
          <section>
            <h3>Causas más comunes</h3>
            <ul className="lista-codigo">{info.familia.causas.map((c) => <li key={c}>{c}</li>)}</ul>
          </section>
          <section>
            <h3>Qué revisar, en orden</h3>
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
        <section>
          <h3>Tus guías relacionadas</h3>
          <div className="filas">{relacionadas.map((g) => <FilaGuia key={g.id} guia={g} />)}</div>
        </section>
      )}
      <div className="fila-botones">
        <Link href={nueva} className="boton claro"><Plus size={20} /> Escribir una guía para este código</Link>
      </div>
    </article>
  );
}

function Contenido() {
  const pedido = useSearchParams().get("c") ?? "";
  const [texto, setTexto] = useState(pedido);
  // El asistente puede abrir otro código con la página ya abierta.
  useEffect(() => setTexto(pedido), [pedido]);

  const exactos = useMemo(() => leerCodigos(texto), [texto]);
  const resultados = useMemo(() => (texto.trim() ? buscarCodigos(texto) : []), [texto]);

  return (
    <>
      <Titulo>Códigos de falla</Titulo>
      <p>Escribe o dicta el código que muestra el escáner, por ejemplo <strong>P0301</strong>. También puedes buscar por palabra, como «oxígeno» o «cilindro 3». Hay {cuantosCodigos()} códigos genéricos.</p>
      <div className="agregar">
        <label className="buscador">
          <Search size={26} aria-hidden="true" />
          <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: P0420" aria-label="Código de falla o palabra" autoCapitalize="characters" />
        </label>
        <Dictar compacto etiqueta="Dictar el código" alTexto={(t) => setTexto(t.replace(/[.!?¿¡]+/g, "").trim())} />
      </div>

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
        <div className="nota">
          <p><strong>Cómo leer un código:</strong> la letra dice el sistema. <strong>P</strong> es motor y caja, <strong>B</strong> carrocería, <strong>C</strong> chasis (ABS, dirección) y <strong>U</strong> comunicación entre módulos.</p>
          <p>Si el número siguiente es <strong>0</strong> (P0…, U0…), el código es genérico y significa lo mismo en todas las marcas. Si es <strong>1</strong> (P1…), lo define cada fabricante.</p>
        </div>
      )}

      <p className="suave">Es una orientación para empezar a revisar, no un diagnóstico. Confirma siempre con el escáner, las mediciones y los datos del fabricante.</p>
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando los códigos…</p>}>
      <Contenido />
    </Suspense>
  );
}
