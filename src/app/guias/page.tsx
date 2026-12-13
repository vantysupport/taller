"use client";

import { ArrowLeft, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Combo } from "@/componentes/Combo";
import { Dictar } from "@/componentes/Dictar";
import { BORRADOR_VACIO, borradorDe, confirmarBorrarGuia, EditorGuia, enlaceGuia, FilaGuia, OPCIONES_CATEGORIA, VerGuia, type Borrador } from "@/componentes/Guias";
import { Titulo } from "@/componentes/Piezas";
import { buscarGuias, marcasDeGuias } from "@/lib/guias";
import { useTaller } from "@/lib/store";
import type { CategoriaGuia } from "@/lib/tipos";

const POR_VEZ = 40;

function Lista() {
  const inicial = useSearchParams().get("q") ?? "";
  const guias = useTaller((s) => s.guias);
  const [texto, setTexto] = useState(inicial);
  const [categoria, setCategoria] = useState<CategoriaGuia | "">("");
  const [marca, setMarca] = useState("");
  const [cuantas, setCuantas] = useState(POR_VEZ);
  // El asistente puede cambiar la búsqueda con la página ya abierta.
  useEffect(() => setTexto(inicial), [inicial]);

  const marcas = useMemo(
    () => [{ valor: "", texto: "Todas" }, { valor: "general", texto: "Para todos los vehículos" }, ...marcasDeGuias(guias).map((m) => ({ valor: m, texto: m }))],
    [guias],
  );
  const lista = useMemo(() => buscarGuias(guias, { texto, categoria, marca }), [guias, texto, categoria, marca]);
  const nueva = <Link href="/guias?nueva=1" className="boton"><Plus size={22} /> Nueva guía</Link>;

  return (
    <>
      <Titulo acciones={guias.length > 0 && nueva}>Guías de reparación</Titulo>
      <p>Tus apuntes de cómo hacer cada trabajo: pasos, torques, medidas, fotos y manuales en PDF. La marca y el vehículo son opcionales.</p>
      {guias.length === 0 ? (
        <div className="vacio">
          <h2>Todavía no tienes guías</h2>
          <p>Escribe o dicta cómo haces un trabajo, para tenerlo a mano la próxima vez. Puede servir para un modelo o para todos los vehículos.</p>
          {nueva}
        </div>
      ) : (
        <>
          <div className="busqueda">
            <div className="agregar">
              <label className="buscador">
                <Search size={26} aria-hidden="true" />
                <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: embrague hilux" aria-label="Buscar en las guías" />
              </label>
              <Dictar compacto etiqueta="Buscar una guía hablando" alTexto={(t) => setTexto(t.replace(/[.!?¿¡]+/g, "").trim())} />
            </div>
            <div className="rejilla">
              <Combo etiqueta="Categoría" estricto valor={categoria} opciones={[{ valor: "", texto: "Todas" }, ...OPCIONES_CATEGORIA]} alCambiar={(c) => setCategoria(c as CategoriaGuia | "")} />
              <Combo etiqueta="Marca" estricto valor={marca} opciones={marcas} alCambiar={setMarca} />
            </div>
          </div>
          {lista.length === 0 && <p className="nota">No hay guías con esa búsqueda. Prueba con menos palabras o quita los filtros.</p>}
          <div className="filas">{lista.slice(0, cuantas).map((g) => <FilaGuia key={g.id} guia={g} />)}</div>
          {lista.length > cuantas && <button type="button" className="boton claro" onClick={() => setCuantas(cuantas + POR_VEZ)}>Ver más guías</button>}
          <p className="suave">La búsqueda revisa el título, el vehículo, los pasos, los datos y los repuestos.</p>
        </>
      )}
    </>
  );
}

function Contenido() {
  const p = useSearchParams();
  const router = useRouter();
  const guias = useTaller((s) => s.guias);
  const id = p.get("id");
  const copiar = p.get("copiar");
  const guia = guias.find((g) => g.id === (id ?? copiar));
  const volver = <Link href={guia && !copiar && p.get("editar") ? enlaceGuia(guia.id) : "/guias"} className="volver"><ArrowLeft size={22} aria-hidden="true" /> {guia && p.get("editar") ? "La guía" : "Guías"}</Link>;
  const alTerminar = (nuevo: string | null) => router.push(nuevo ? enlaceGuia(nuevo) : guia ? enlaceGuia(guia.id) : "/guias");

  if (p.get("nueva") || copiar) {
    let inicial: Partial<Borrador>;
    if (copiar && guia) {
      // Las fotos y los PDF no se copian: son de la otra guía y se borran con ella.
      inicial = { ...borradorDe(guia), titulo: guia.titulo, marca: "", modelo: "", anio_desde: "", anio_hasta: "", motor: "", fotos: [], archivos: [], fijada: false };
    } else {
      inicial = { ...BORRADOR_VACIO, titulo: (p.get("titulo") ?? "").slice(0, 160), marca: p.get("marca") ?? "", modelo: p.get("modelo") ?? "", anio_desde: p.get("anio") ?? "", anio_hasta: p.get("anio") ?? "" };
    }
    return <>{volver}<EditorGuia key={copiar ?? "nueva"} inicial={inicial} alTerminar={(nuevo) => router.push(nuevo ? enlaceGuia(nuevo) : "/guias")} /></>;
  }
  if (id && !guia) {
    return (
      <div className="vacio">
        <h1>No encontramos esa guía</h1>
        <p>Puede que se haya eliminado.</p>
        <Link className="boton" href="/guias">Ver las guías</Link>
      </div>
    );
  }
  if (guia && p.get("editar")) return <>{volver}<EditorGuia key={guia.id} guia={guia} alTerminar={alTerminar} /></>;
  if (guia) {
    return (
      <>
        {volver}
        <VerGuia
          guia={guia}
          alEditar={() => router.push(`${enlaceGuia(guia.id)}&editar=1`)}
          alCopiar={() => router.push(`/guias?copiar=${guia.id}`)}
          alBorrar={async () => (await confirmarBorrarGuia(guia)) && router.push("/guias")}
        />
      </>
    );
  }
  return <Lista />;
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando las guías…</p>}>
      <Contenido />
    </Suspense>
  );
}
