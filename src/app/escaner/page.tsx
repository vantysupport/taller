"use client";

import { FileText, LoaderCircle, Search, Sparkles, Trash2, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Dictar } from "@/componentes/Dictar";
import { FilaGuia } from "@/componentes/Guias";
import { Titulo } from "@/componentes/Piezas";
import { ProbarThinkDiag } from "@/componentes/ProbarThinkDiag";
import { BotonesFoto } from "@/componentes/TomarFoto";
import { analizarConIA, leerCapturaConIA, leerInformeConIA, motivoSinApoyo, SinApoyo, useApoyo } from "@/lib/apoyo";
import { buscar, ordenActiva } from "@/lib/busqueda";
import { textoVehiculo } from "@/lib/citas";
import { explicarCodigo, leerCodigos } from "@/lib/codigos";
import {
  codigoBase, juntarLecturas, lecturaVacia, MAX_CAPTURAS, MAX_CODIGOS, NOMBRE_ESTADO_CODIGO, NOMBRE_ORIGEN, revisarParametros, textoParaNota,
  type AnalisisEscaner, type LecturaEscaner,
} from "@/lib/escaner";
import { sitioDe } from "@/lib/fuentes";
import { guiasDelCodigo, guiasPara } from "@/lib/guias";
import { prepararFoto } from "@/lib/imagen";
import { leerPdf } from "@/lib/pdf";
import { fechaHora } from "@/lib/texto";
import { actualizar, anotar, avisar, borrar, guardarEscaneo, useTaller } from "@/lib/store";
import type { Escaneo, Guia, Vehiculo } from "@/lib/tipos";

/** Lo que dice la base de códigos, para la IA. */
function baseDe(codigo: string): string {
  const info = explicarCodigo(codigoBase(codigo));
  if (!info.familia) return info.titulo ?? "";
  return `${info.titulo ?? info.sistema}. Causas comunes: ${info.familia.causas.join("; ")}. Revisar: ${info.familia.revisar.join("; ")}.`.slice(0, 600);
}

function ElegirVehiculo({ alElegir }: { alElegir: (v: Vehiculo) => void }) {
  const [texto, setTexto] = useState("");
  const vehiculos = useTaller((s) => s.vehiculos);
  const clientes = useTaller((s) => s.clientes);
  const ordenes = useTaller((s) => s.ordenes);
  const resultados = useMemo(() => buscar(texto, { vehiculos, clientes, ordenes }).filter((r) => r.vehiculo).slice(0, 6), [texto, vehiculos, clientes, ordenes]);
  return (
    <>
      <label className="buscador">
        <Search size={26} aria-hidden="true" />
        <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Patente, marca o cliente" aria-label="Buscar el vehículo" />
      </label>
      {resultados.length > 0 && (
        <div className="filas">
          {resultados.map((r) => (
            <button key={r.clave} type="button" className="fila fila-simple" onClick={() => r.vehiculo && alElegir(r.vehiculo)}>
              <span className="fila-texto"><strong>{textoVehiculo(r.vehiculo!)}</strong><span className="suave">{r.cliente.nombre}</span></span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Lectura({ lectura, alQuitar }: { lectura: LecturaEscaner; alQuitar?: (codigo: string) => void }) {
  const revisiones = useMemo(() => revisarParametros(lectura.parametros), [lectura.parametros]);
  return (
    <>
      <section>
        <h3>Códigos de falla ({lectura.codigos.length})</h3>
        {lectura.codigos.length === 0 ? (
          <p className="nota">No hay códigos de falla. Si el escáner mostró alguno, escríbelo abajo.</p>
        ) : (
          <ul className="escaner-codigos">
            {lectura.codigos.map((c) => {
              const info = explicarCodigo(codigoBase(c.codigo));
              return (
                <li key={`${c.codigo}-${c.modulo}`}>
                  <span className="codigo-letras">{c.codigo}</span>
                  <span className="fila-texto">
                    <strong>{c.descripcion || info.titulo || (info.generico ? "Código genérico" : "Código de la marca: revisa su descripción en el escáner")}</strong>
                    <span className="insignias">
                      {c.modulo && <span className="insignia">{c.modulo}</span>}
                      {c.estado && <span className={`insignia ${c.estado === "actual" ? "pago-pendiente" : ""}`}>{NOMBRE_ESTADO_CODIGO[c.estado]}</span>}
                      <Link href={`/codigos?c=${codigoBase(c.codigo)}`} className="enlace-suave">Ver qué revisar</Link>
                    </span>
                  </span>
                  {alQuitar && (
                    <button type="button" className="boton texto icono" aria-label={`Quitar ${c.codigo}`} onClick={() => alQuitar(c.codigo)}><X size={22} /></button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {revisiones.length > 0 && (
        <section>
          <h3>Datos que llaman la atención</h3>
          {revisiones.map((r) => <p key={r.nombre} className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> <span><strong>{r.nombre}: {r.valor}.</strong> {r.aviso}</span></p>)}
        </section>
      )}

      {lectura.parametros.length > 0 && (
        <details>
          <summary>Datos en vivo ({lectura.parametros.length})</summary>
          <dl className="escaner-datos">
            {lectura.parametros.map((p) => (
              <div key={`${p.modulo}-${p.nombre}`}><dt>{p.nombre}</dt><dd>{p.valor}{p.unidad && !p.valor.includes(p.unidad) ? ` ${p.unidad}` : ""}</dd></div>
            ))}
          </dl>
        </details>
      )}
    </>
  );
}

function Analisis({ analisis, codigos, guias }: { analisis: AnalisisEscaner; codigos: string[]; guias: Guia[] }) {
  return (
    <article className="panel escaner-analisis">
      <h2><Sparkles size={24} aria-hidden="true" /> Análisis</h2>
      {analisis.resumen && <p className="escaner-resumen">{analisis.resumen}</p>}
      {analisis.ojo.map((o) => <p key={o} className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> {o}</p>)}

      {analisis.causas.length > 0 && (
        <section>
          <h3>Causas probables, de más a menos</h3>
          <ol className="escaner-causas">
            {analisis.causas.map((c) => (
              <li key={c.causa}>
                <strong>{c.causa}</strong> <span className="insignia">{NOMBRE_ORIGEN[c.origen]}</span>
                {c.por_que && <p><span className="suave">Por qué:</span> {c.por_que}</p>}
                {c.revisar && <p><span className="suave">Cómo comprobarlo:</span> {c.revisar}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {analisis.pasos.length > 0 && (
        <section>
          <h3>Qué hacer, en orden</h3>
          <ol className="pasos">
            {analisis.pasos.map((p, i) => <li key={p} className="paso paso-fijo"><span className="paso-numero" aria-hidden="true">{i + 1}</span><span className="paso-texto">{p}</span></li>)}
          </ol>
        </section>
      )}

      <section className="origen">
        <span>Fuentes de este análisis:</span>
        {codigos.length > 0 && (
          <span>Base de códigos de la app: {codigos.map((c, i) => <span key={c}>{i > 0 && ", "}<Link href={`/codigos?c=${c}`}>{c}</Link></span>)}</span>
        )}
        {guias.length > 0 && <div className="filas">{guias.map((g) => <FilaGuia key={g.id} guia={g} />)}</div>}
        {analisis.fuentes.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer nofollow"><strong>{sitioDe(f.url)}</strong>{f.titulo !== sitioDe(f.url) && <> {f.titulo}</>}</a>)}
        {analisis.fuentes.length === 0 && <span>No se buscó en internet esta vez.</span>}
      </section>
      <p className="suave">Son posibilidades para revisar, no un diagnóstico seguro. Confirma con mediciones y con los datos del fabricante antes de cambiar piezas.</p>
    </article>
  );
}

function Historial({ escaneos, alAbrir }: { escaneos: Escaneo[]; alAbrir: (e: Escaneo) => void }) {
  if (!escaneos.length) return null;
  return (
    <section className="panel">
      <h2>Escaneos anteriores</h2>
      <div className="filas">
        {escaneos.map((e) => (
          <div key={e.id} className="fila fila-simple escaner-anterior">
            <button type="button" className="fila-texto" onClick={() => alAbrir(e)}>
              <strong>{fechaHora(e.creado_en)} · {[e.marca, e.modelo, e.anio].filter(Boolean).join(" ") || "Vehículo sin datos"}</strong>
              <span className="suave">{e.codigos.length ? e.codigos.map((c) => c.codigo).join(", ") : "Sin códigos de falla"}</span>
            </button>
            <button
              type="button" className="boton texto icono" aria-label="Eliminar este escaneo"
              onClick={() => window.confirm("¿Eliminar este escaneo? No se puede recuperar.") && void borrar("escaneos", e.id)}
            >
              <Trash2 size={20} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function Contenido() {
  const pedido = useSearchParams().get("vehiculo");
  const vehiculos = useTaller((s) => s.vehiculos);
  const ordenes = useTaller((s) => s.ordenes);
  const todasLasGuias = useTaller((s) => s.guias);
  const todos = useTaller((s) => s.escaneos);
  const iaLista = useApoyo((s) => s.disponible === true && s.activa);

  const [vehiculoId, setVehiculoId] = useState<string | null>(pedido);
  useEffect(() => setVehiculoId(pedido), [pedido]);
  const vehiculo = vehiculos.find((v) => v.id === vehiculoId) ?? null;
  const orden = vehiculo ? ordenActiva(vehiculo.id, ordenes) : null;

  const [lectura, setLectura] = useState<LecturaEscaner | null>(null);
  const [analisis, setAnalisis] = useState<AnalisisEscaner | null>(null);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [escrito, setEscrito] = useState("");
  const [anotado, setAnotado] = useState(false);
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);

  // Datos del vehículo: los registrados mandan; si no está registrado, los del informe.
  const datos = vehiculo
    ? { marca: vehiculo.marca, modelo: vehiculo.modelo, anio: vehiculo.anio ? String(vehiculo.anio) : "", km: vehiculo.km ? String(vehiculo.km) : "" }
    : { marca: lectura?.vehiculo.marca ?? "", modelo: lectura?.vehiculo.modelo ?? "", anio: lectura?.vehiculo.anio ?? "", km: lectura?.vehiculo.km ?? "" };
  const vinDistinto = !!(vehiculo?.vin && lectura?.vehiculo.vin && vehiculo.vin.toUpperCase() !== lectura.vehiculo.vin);

  const codigos = useMemo(() => [...new Set((lectura?.codigos ?? []).map((c) => codigoBase(c.codigo)))], [lectura]);
  const { marca, modelo, anio } = datos;
  const guias = useMemo(() => {
    // Si no está registrado, se usan la marca, el modelo y el año del informe.
    const delVehiculo = vehiculo ? guiasPara(vehiculo, todasLasGuias) : marca ? guiasPara({ marca, modelo, anio: Number(anio) || null, tipo: null as never }, todasLasGuias) : [];
    // Del vehículo, las que hablan del mismo sistema. De las demás, solo las que nombran el código.
    const delCodigo = codigos.flatMap((c) => [...guiasDelCodigo(explicarCodigo(c), delVehiculo), ...guiasDelCodigo({ ...explicarCodigo(c), familia: null }, todasLasGuias)]);
    // Primero las que coinciden con los códigos; después las campañas y guías del vehículo.
    return [...new Set([...delCodigo, ...delVehiculo])].slice(0, 8);
  }, [vehiculo, marca, modelo, anio, todasLasGuias, codigos]);
  const escaneos = useMemo(
    () => [...todos].filter((e) => !vehiculoId || e.vehiculo_id === vehiculoId).sort((a, b) => b.creado_en.localeCompare(a.creado_en)).slice(0, 10),
    [todos, vehiculoId],
  );

  const nuevo = () => {
    control.current?.abort();
    setLectura(null);
    setAnalisis(null);
    setGuardado(null);
    setAnotado(false);
    setOcupado(null);
  };

  /** Suma lo leído a lo que ya había. */
  const sumar = (l: LecturaEscaner) => {
    setLectura((previa) => juntarLecturas(previa ?? lecturaVacia(), l));
    setAnalisis(null);
    setGuardado(null);
    setAnotado(false);
  };

  const conIA = async (trabajo: (signal: AbortSignal) => Promise<void>) => {
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    try {
      await trabajo(c.signal);
    } catch (e) {
      if (!(e instanceof SinApoyo && e.codigo === "cancelado")) avisar(e instanceof SinApoyo ? motivoSinApoyo(e) : "No se pudo leer el archivo.", { error: true });
    } finally {
      if (control.current === c) setOcupado(null);
    }
  };

  const traerFotos = (archivos: File[]) =>
    conIA(async (signal) => {
      const fotos = archivos.slice(0, MAX_CAPTURAS);
      if (archivos.length > MAX_CAPTURAS) avisar(`Se leen las primeras ${MAX_CAPTURAS} fotos.`);
      for (const [i, archivo] of fotos.entries()) {
        setOcupado(fotos.length > 1 ? `Leyendo la foto ${i + 1} de ${fotos.length}…` : "Leyendo la foto…");
        let jpg: Blob;
        try {
          jpg = await prepararFoto(archivo, 2000);
        } catch {
          avisar("Ese archivo no es una imagen compatible.", { error: true });
          continue;
        }
        sumar(await leerCapturaConIA(jpg, signal));
      }
    });

  const traerPdf = (archivo: File) =>
    conIA(async (signal) => {
      setOcupado("Abriendo el informe…");
      const pdf = await leerPdf(archivo, (n, total) => setOcupado(`Leyendo la página ${n} de ${total}…`));
      if (signal.aborted) return;
      if (pdf.texto) {
        if (!iaLista) {
          // Sin IA igual se sacan los códigos del texto.
          const encontrados = leerCodigos(pdf.texto).slice(0, MAX_CODIGOS);
          sumar({ ...lecturaVacia(), codigos: encontrados.map((codigo) => ({ codigo, descripcion: "", modulo: "", estado: "" })) });
          avisar("Sin la IA solo se sacaron los códigos, sin los datos en vivo.");
          return;
        }
        setOcupado("La IA está leyendo el informe…");
        sumar(await leerInformeConIA(pdf.texto, signal));
        return;
      }
      if (!pdf.fotos.length) throw new SinApoyo("entrada");
      for (const [i, foto] of pdf.fotos.entries()) {
        setOcupado(`La IA está leyendo la página ${i + 1} de ${pdf.fotos.length}…`);
        sumar(await leerCapturaConIA(foto, signal));
      }
    });

  const agregarEscritos = (texto: string) => {
    const encontrados = leerCodigos(texto);
    if (!encontrados.length) {
      avisar("No encontré códigos. Escríbelos con su letra y cuatro caracteres, por ejemplo P0301.", { error: true });
      return;
    }
    sumar({ ...lecturaVacia(), codigos: encontrados.map((codigo) => ({ codigo, descripcion: "", modulo: "", estado: "" })) });
    setEscrito("");
  };

  const quitar = (codigo: string) => {
    setLectura((l) => (l ? { ...l, codigos: l.codigos.filter((c) => c.codigo !== codigo) } : l));
    setAnalisis(null);
  };

  const guardar = async (a: AnalisisEscaner | null) => {
    if (!lectura) return;
    const fila = {
      vehiculo_id: vehiculo?.id ?? null,
      orden_id: orden?.id ?? null,
      marca: datos.marca.slice(0, 40) || null,
      modelo: datos.modelo.slice(0, 60) || null,
      anio: Number(datos.anio) || null,
      km: Number(datos.km) || null,
      codigos: lectura.codigos,
      parametros: lectura.parametros,
      analisis: a,
    };
    if (guardado) {
      if (await actualizar("escaneos", guardado, fila)) avisar("Escaneo actualizado.");
      return;
    }
    const id = await guardarEscaneo(fila);
    if (id) {
      setGuardado(id);
      avisar(vehiculo ? "Escaneo guardado en el vehículo." : "Escaneo guardado.");
    }
  };

  const analizar = () =>
    conIA(async (signal) => {
      if (!lectura) return;
      setOcupado("La IA está analizando…");
      const revisiones = revisarParametros(lectura.parametros).map((r) => `${r.nombre}: ${r.valor}. ${r.aviso}`);
      const a = await analizarConIA({
        vehiculo: { ...datos, motor: vehiculo?.motor ?? "", combustible: vehiculo?.combustible ?? "" },
        codigos: lectura.codigos.map((c) => ({ ...c, base: baseDe(c.codigo) })),
        parametros: lectura.parametros,
        revisiones,
        guias: guias.map((g) => g.titulo),
      }, signal);
      setAnalisis(a);
      await guardar(a);
    });

  const abrir = (e: Escaneo) => {
    control.current?.abort();
    setOcupado(null);
    if (e.vehiculo_id) setVehiculoId(e.vehiculo_id);
    setLectura({ vehiculo: { marca: e.marca ?? "", modelo: e.modelo ?? "", anio: e.anio ? String(e.anio) : "", vin: "", km: e.km ? String(e.km) : "" }, codigos: e.codigos, parametros: e.parametros });
    setAnalisis(e.analisis);
    setGuardado(e.id);
    setAnotado(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const hayAlgo = !!lectura && (lectura.codigos.length > 0 || lectura.parametros.length > 0);

  return (
    <>
      <Titulo acciones={lectura ? <button type="button" className="boton claro" onClick={nuevo}>Empezar otro</button> : undefined}>Escáner</Titulo>
      <p>Haz el diagnóstico con el ThinkDiag en su app. Después trae aquí el informe en PDF o fotos de la pantalla: la IA lee los códigos y los datos, y te dice qué revisar.</p>

      <section className="panel">
        <h2>1. El vehículo</h2>
        {vehiculo ? (
          <div className="fila-botones">
            <strong className="escaner-vehiculo">{textoVehiculo(vehiculo)}{vehiculo.anio ? ` ${vehiculo.anio}` : ""}</strong>
            <button type="button" className="boton texto" onClick={() => setVehiculoId(null)}>Cambiar</button>
          </div>
        ) : (
          <>
            <p className="suave">Búscalo para guardar el escaneo en su ficha. Si no está registrado, se usan la marca y el modelo del informe.</p>
            <ElegirVehiculo alElegir={(v) => setVehiculoId(v.id)} />
          </>
        )}
        {vinDistinto && <p className="paso-aviso"><TriangleAlert size={22} aria-hidden="true" /> El VIN del informe ({lectura?.vehiculo.vin}) no es el de este vehículo. Revisa que sea el informe correcto.</p>}
      </section>

      <section className="panel">
        <h2>2. El informe del escáner</h2>
        {!iaLista && <p className="nota">La IA no está disponible ahora. Puedes escribir los códigos o traer el PDF: se sacan los códigos, sin análisis.</p>}
        <div className="fila-botones">
          <label className={`boton subir ${ocupado ? "inactivo" : ""}`}>
            <FileText size={22} aria-hidden="true" /> Informe en PDF
            <input
              type="file" accept="application/pdf,.pdf" disabled={!!ocupado} aria-label="Informe en PDF"
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = "";
                if (archivo) void traerPdf(archivo);
              }}
            />
          </label>
          <BotonesFoto multiple disabled={!!ocupado || !iaLista} textoCamara="Foto de la pantalla" textoGaleria="Capturas" alElegir={(f) => void traerFotos(f)} />
        </div>
        {ocupado && (
          <p className="cargando escaner-ocupado">
            <LoaderCircle size={22} className="girando" aria-hidden="true" /> {ocupado}
            <button type="button" className="boton texto" onClick={() => { control.current?.abort(); setOcupado(null); }}>Cancelar</button>
          </p>
        )}
        <div className="agregar">
          <label className="campo escaner-escribir">
            <span>O escribe los códigos</span>
            <input value={escrito} onChange={(e) => setEscrito(e.target.value)} onKeyDown={(e) => e.key === "Enter" && agregarEscritos(escrito)} placeholder="Ej.: P0301 P0171" autoCapitalize="characters" />
          </label>
          <Dictar compacto etiqueta="Dictar los códigos" alTexto={(t) => agregarEscritos(t)} />
          <button type="button" className="boton claro" disabled={!escrito.trim()} onClick={() => agregarEscritos(escrito)}>Agregar</button>
        </div>
        <p className="suave">En la app del ThinkDiag, al terminar el diagnóstico, abre el informe y elige compartir o guardar en PDF. Si no puedes, toma capturas de la lista de códigos y de los datos en vivo.</p>
      </section>

      {lectura && (
        <section className="panel">
          <h2>3. Lo que se leyó</h2>
          {!vehiculo && (datos.marca || datos.modelo) && <p className="suave">Vehículo según el informe: {[datos.marca, datos.modelo, datos.anio].filter(Boolean).join(" ")}{datos.km && ` · ${datos.km} km`}</p>}
          <Lectura lectura={lectura} alQuitar={analisis ? undefined : quitar} />
          {hayAlgo && (
            <div className="fila-botones">
              {!analisis && (
                <button type="button" className="boton" disabled={!!ocupado || !iaLista} onClick={() => void analizar()}>
                  <Sparkles size={22} /> Analizar con IA
                </button>
              )}
              {!guardado && <button type="button" className="boton claro" disabled={!!ocupado} onClick={() => void guardar(analisis)}>Guardar sin analizar</button>}
            </div>
          )}
        </section>
      )}

      {analisis && lectura && <Analisis analisis={analisis} codigos={codigos} guias={guias} />}

      {lectura && guardado && orden && (
        <div className="fila-botones">
          <button
            type="button" className="boton claro" disabled={anotado}
            onClick={async () => {
              if (await anotar(orden.id, textoParaNota(lectura, analisis))) {
                setAnotado(true);
                avisar(`Anotado en la orden ${orden.numero}.`);
              }
            }}
          >
            {anotado ? "Ya está anotado en la visita" : `Anotar en la visita (orden ${orden.numero})`}
          </button>
        </div>
      )}

      <Historial escaneos={escaneos} alAbrir={abrir} />

      <ProbarThinkDiag />
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando el escáner…</p>}>
      <Contenido />
    </Suspense>
  );
}
