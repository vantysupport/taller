"use client";

import { ArrowLeft, ArrowRight, Camera, Mic, Plus, Save, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Buscador } from "@/componentes/Buscador";
import { Combo } from "@/componentes/Combo";
import { Dictar } from "@/componentes/Dictar";
import { nombreAuto } from "@/componentes/FilaOrden";
import { LlenarConFoto } from "@/componentes/LlenarConFoto";
import { InsigniaCliente, Placa, Titulo } from "@/componentes/Piezas";
import { SelectorSII } from "@/componentes/SelectorSII";
import { piezasParaTrabajo } from "@/lib/averias";
import { COLORES, COMBUSTIBLES, TRACCIONES, TRANSMISIONES } from "@/lib/catalogo";
import { fichaIniciada, leerPatente, leerRespuesta } from "@/lib/guia";
import { faltanEn, NOMBRE_PASO, pasoInicial, PASOS, type PasoIngreso } from "@/lib/ingreso";
import { pedirGuia, usePanel } from "@/lib/panel";
import { agregarFotoFicha, avisar, editarFicha, guardarFicha, leerArchivo, limpiarFicha, quitarFotoFicha, usarCliente, usarVehiculo, useTaller } from "@/lib/store";
import { capitalizar, fechaCorta, miles, normalizar, placaBonita, placaLimpia, soloDigitos } from "@/lib/texto";
import { FICHA_VACIA, NOMBRE_TIPO, type Ficha, type TipoCliente } from "@/lib/tipos";

const NIVELES = [{ valor: "", texto: "Sin anotar" }, ...["Vacío", "1/4", "1/2", "3/4", "Lleno"].map((texto, i) => ({ valor: String(i), texto }))];

const campo = (ficha: Ficha, clave: keyof Ficha) => ({
  value: String(ficha[clave] ?? ""),
  onChange: (e: { target: { value: string } }) => editarFicha({ [clave]: e.target.value }),
});

function PasoCliente({ ficha }: { ficha: Ficha }) {
  const { clientes } = useTaller();
  const [aMano, setAMano] = useState(false);
  const nombre = normalizar(ficha.nombre.trim());
  const parecidos = nombre.length >= 3 && !ficha.cliente_id ? clientes.filter((c) => normalizar(c.nombre).includes(nombre)).slice(0, 3) : [];
  const buscando = ficha.cliente_tipo === "antiguo" && !ficha.cliente_id && !aMano && !ficha.nombre.trim();

  const elegirTipo = (tipo: TipoCliente) => {
    setAMano(false);
    if (tipo === "antiguo") return editarFicha({ cliente_tipo: tipo });
    // Si se había elegido uno registrado, se empieza con un cliente nuevo y sin sus datos.
    editarFicha({ cliente_tipo: tipo, ...(ficha.cliente_id ? { cliente_id: null, nombre: "", telefono: "" } : {}), ...(ficha.vehiculo_id ? sinVehiculo() : {}) });
  };
  const usarDictado = (dicho: string) => {
    // Se lee como si faltaran ambos datos, para poder corregirlos dictando otra vez.
    const r = leerRespuesta("cliente", dicho, FICHA_VACIA, { registrado: null, conocido: null, carrocerias: [], fotos: 0 });
    if (r.tipo !== "datos") return avisar("No entendí. Di el nombre y el teléfono, o escríbelos.", { error: true });
    editarFicha({ ...(r.datos.nombre ? { nombre: r.datos.nombre } : {}), ...(r.datos.telefono ? { telefono: r.datos.telefono } : {}) });
  };

  return (
    <section className="panel">
      <h2>¿El cliente es nuevo o antiguo?</h2>
      <div className="elegir-dos" role="group" aria-label="Tipo de cliente">
        {(["nuevo", "antiguo"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={ficha.cliente_tipo === t} onClick={() => elegirTipo(t)}>{t === "nuevo" ? "Cliente nuevo" : "Cliente antiguo"}</button>
        ))}
      </div>

      {ficha.cliente_id ? (
        <div className="sugerencias">
          <span><strong>{ficha.nombre}</strong><br />{ficha.telefono}</span>
          <button type="button" onClick={() => editarFicha({ ...sinVehiculo(), cliente_id: null, cliente_tipo: "antiguo", nombre: "", telefono: "" })}>Elegir otro cliente</button>
        </div>
      ) : buscando ? (
        <>
          <p>Búscalo por su patente, nombre o teléfono.</p>
          <Buscador alElegir={(r) => (r.vehiculo ? usarVehiculo(r.vehiculo, r.cliente) : usarCliente(r.cliente))} />
          <button type="button" className="boton texto" onClick={() => setAMano(true)}>No lo encuentro: escribir sus datos</button>
        </>
      ) : (
        (ficha.cliente_tipo || ficha.nombre || ficha.telefono) && (
          <>
            <Dictar etiqueta="Dictar nombre y teléfono" alTexto={usarDictado} />
            <label className="campo"><span>Nombre del cliente</span><input {...campo(ficha, "nombre")} maxLength={120} autoComplete="off" /></label>
            {parecidos.length > 0 && (
              <div className="sugerencias">
                <span>¿Es alguno de estos?</span>
                {parecidos.map((c) => <button key={c.id} type="button" onClick={() => usarCliente(c)}>{c.nombre} · {c.telefono}</button>)}
              </div>
            )}
            <label className="campo"><span>Teléfono</span><input {...campo(ficha, "telefono")} maxLength={40} inputMode="tel" autoComplete="off" placeholder="9 1234 5678" /></label>
          </>
        )
      )}
    </section>
  );
}

/** Deja vacío el vehículo y conserva todo lo demás. */
function sinVehiculo(): Partial<Ficha> {
  const { cliente_id, cliente_tipo, nombre, telefono, motivo, fecha_prometida, nivel_combustible, trabajos, ...vehiculo } = FICHA_VACIA;
  return vehiculo;
}

function PasoVehiculo({ ficha }: { ficha: Ficha }) {
  const { clientes, vehiculos } = useTaller();
  const placa = placaLimpia(ficha.placa);
  const registrado = placa.length >= 4 ? vehiculos.find((v) => v.placa === placa && v.id !== ficha.vehiculo_id) : undefined;
  const dueno = clientes.find((c) => c.id === registrado?.cliente_id);
  const elegido = vehiculos.find((v) => v.id === ficha.vehiculo_id);
  const suyos = vehiculos.filter((v) => v.cliente_id === ficha.cliente_id);
  const cliente = clientes.find((c) => c.id === ficha.cliente_id);
  const lista = (etiqueta: string, clave: "color" | "combustible" | "transmision" | "traccion", opciones: string[]) => (
    <Combo
      etiqueta={etiqueta} valor={ficha[clave]} opciones={opciones} alCambiar={(v) => editarFicha({ [clave]: v })}
      mensajeVacio="No está en la lista. Puedes escribirlo igual."
    />
  );
  const km = <label className="campo"><span>Kilometraje (si lo sabes)</span><input {...campo(ficha, "km")} maxLength={9} inputMode="numeric" placeholder="Ej.: 85.000" /></label>;

  return (
    <section className="panel">
      <h2>¿Qué vehículo trae?</h2>
      {elegido ? (
        <>
          <div className="sugerencias">
            <Placa placa={elegido.placa} />
            <strong>{nombreAuto(elegido)}</strong>
            <button type="button" onClick={() => editarFicha(sinVehiculo())}>Trajo otro vehículo</button>
          </div>
          {km}
        </>
      ) : (
        <>
          <LlenarConFoto />
          {cliente && suyos.length > 0 && !ficha.placa && !ficha.marca && (
            <div className="sugerencias">
              <span>¿Es uno de sus vehículos?</span>
              {suyos.map((v) => <button key={v.id} type="button" onClick={() => usarVehiculo(v, cliente)}>{v.placa ? `${placaBonita(v.placa)} · ` : ""}{nombreAuto(v)}</button>)}
            </div>
          )}
          <div className="agregar">
            <label className="campo campo-placa"><span>Patente (si la tiene)</span><input {...campo(ficha, "placa")} maxLength={10} autoComplete="off" placeholder="BBCL45" /></label>
            <Dictar
              compacto etiqueta="Dictar la patente"
              alTexto={(t) => {
                const leida = leerPatente(t);
                if (leida) editarFicha({ placa: leida });
                else avisar("No entendí la patente. Dila letra por letra o escríbela.", { error: true });
              }}
            />
          </div>
          {registrado && dueno && (
            <div className="sugerencias">
              <span>Esta patente ya vino: <strong>{nombreAuto(registrado)}</strong>, de {dueno.nombre}.</span>
              <button type="button" onClick={() => usarVehiculo(registrado, dueno)}>Usar sus datos</button>
            </div>
          )}
          <SelectorSII datos={ficha} alCambiar={editarFicha} />
          {km}
          <details>
            <summary>Más datos (opcional)</summary>
            <div className="rejilla">
              {lista("Color", "color", Object.keys(COLORES))}
              {lista("Combustible", "combustible", COMBUSTIBLES)}
              {lista("Transmisión", "transmision", TRANSMISIONES)}
              {lista("Tracción", "traccion", TRACCIONES)}
              <label className="campo"><span>Motor</span><input {...campo(ficha, "motor")} /></label>
              <label className="campo"><span>Cilindros</span><input {...campo(ficha, "cilindros")} inputMode="numeric" maxLength={2} /></label>
              <label className="campo"><span>Potencia</span><input {...campo(ficha, "potencia")} /></label>
              <label className="campo"><span>VIN o chasis</span><input {...campo(ficha, "vin")} maxLength={25} /></label>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function PasoTrabajo({ ficha, trabajo, setTrabajo, agregar }: { ficha: Ficha; trabajo: string; setTrabajo: (t: string) => void; agregar: () => void }) {
  const fotos = useTaller((s) => s.fotosFicha);
  return (
    <section className="panel">
      <h2>¿Qué le pasa o qué hay que hacer?</h2>
      <Dictar etiqueta="Dictar por qué llegó" largo alTexto={(t) => editarFicha({ motivo: [ficha.motivo.trim(), t].filter(Boolean).join(" ") })} />
      <label className="campo"><span>Por qué llegó</span><textarea rows={3} maxLength={1000} {...campo(ficha, "motivo")} placeholder="Ej.: vibra al frenar" /></label>

      <div className="seccion">
        <strong>Trabajos por hacer (opcional)</strong>
        {ficha.trabajos.length > 0 && (
          <ul className="lista-simple">
            {ficha.trabajos.map((t, i) => (
              <li key={i}>
                <span>{t.titulo}</span>
                <button type="button" className="boton texto" aria-label={`Quitar ${t.titulo}`} onClick={() => editarFicha({ trabajos: ficha.trabajos.filter((_, j) => j !== i) })}><X size={20} /> Quitar</button>
              </li>
            ))}
          </ul>
        )}
        <div className="agregar">
          <input
            value={trabajo} maxLength={300} placeholder="Ej.: cambiar pastillas" aria-label="Trabajo por hacer" onChange={(e) => setTrabajo(e.target.value)}
            onKeyDown={(e) => {
              // Enter agrega el trabajo, no pasa al paso siguiente.
              if (e.key !== "Enter") return;
              e.preventDefault();
              agregar();
            }}
          />
          <button type="button" className="boton claro" onClick={agregar} disabled={!trabajo.trim()}><Plus size={22} /> Agregar</button>
        </div>
      </div>

      <details open={fotos.length > 0}>
        <summary>Fotos y entrega (opcional)</summary>
        <p className="suave">Las fotos se guardan con el ingreso. Para llenar los datos con una foto, usa «Llenar con una foto» en Vehículo o el botón Hablar.</p>
        {fotos.length > 0 && (
          <div className="fotos">
            {fotos.map((f, i) => (
              <div key={f.id} className="foto-ficha">
                <figure className="foto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt={`Foto ${i + 1} del ingreso`} />
                </figure>
                <button type="button" className="boton texto" aria-label={`Quitar la foto ${i + 1}`} onClick={() => quitarFotoFicha(f.id)}><X size={20} /> Quitar foto</button>
              </div>
            ))}
          </div>
        )}
        <label className="boton claro subir">
          <Camera size={22} /> Agregar fotos
          <input
            type="file" accept="image/*" multiple aria-label="Agregar fotos"
            onChange={async (e) => {
              const archivos = [...(e.target.files ?? [])];
              e.target.value = "";
              for (const a of archivos) {
                const jpg = await leerArchivo(a);
                if (jpg && !agregarFotoFicha(jpg)) break;
              }
            }}
          />
        </label>
        <div className="rejilla">
          <label className="campo"><span>Entrega prometida</span><input type="date" {...campo(ficha, "fecha_prometida")} /></label>
          <Combo
            etiqueta="Combustible al llegar" estricto valor={ficha.nivel_combustible === null ? "" : String(ficha.nivel_combustible)} opciones={NIVELES}
            alCambiar={(v) => editarFicha({ nivel_combustible: v === "" ? null : Number(v) })}
          />
        </div>
      </details>
    </section>
  );
}

function PasoRevisar({ ficha, alCambiar }: { ficha: Ficha; alCambiar?: (p: PasoIngreso) => void }) {
  const fotos = useTaller((s) => s.fotosFicha.length);
  const sin = "Sin anotar";
  const grupos: [PasoIngreso, [string, string][]][] = [
    ["cliente", [["Nombre", ficha.nombre], ["Teléfono", ficha.telefono]]],
    ["vehiculo", [
      ["Patente", ficha.placa && placaBonita(placaLimpia(ficha.placa))], ["Vehículo", [ficha.marca, ficha.modelo, ficha.anio].filter(Boolean).join(" ")],
      ["Carrocería", ficha.tipo && NOMBRE_TIPO[ficha.tipo]], ["Kilometraje", soloDigitos(ficha.km) && `${miles(Number(soloDigitos(ficha.km)))} km`],
    ]],
    ["trabajo", [
      ["Por qué llegó", ficha.motivo], ["Trabajos", ficha.trabajos.map((t) => t.titulo).join("; ")], ["Fotos", fotos ? String(fotos) : "Ninguna"],
      ...(ficha.fecha_prometida ? [["Entrega", fechaCorta(ficha.fecha_prometida)] as [string, string]] : []),
    ]],
  ];
  return (
    <div className="revisar">
      {grupos.map(([paso, datos]) => (
        <section key={paso} className="panel">
          <div className="panel-titulo">
            <h2>{NOMBRE_PASO[paso]}</h2>
            {paso === "cliente" && ficha.cliente_tipo && <InsigniaCliente tipo={ficha.cliente_tipo} />}
            {alCambiar && <button type="button" className="boton claro" aria-label={`Cambiar ${NOMBRE_PASO[paso].toLowerCase()}`} onClick={() => alCambiar(paso)}>Cambiar</button>}
          </div>
          <dl className="datos-lista">{datos.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || sin}</dd></div>)}</dl>
        </section>
      ))}
    </div>
  );
}

/** Nuevo ingreso, una pregunta por pantalla. */
export default function Pagina() {
  const router = useRouter();
  const ficha = useTaller((s) => s.ficha);
  const hayFotos = useTaller((s) => s.fotosFicha.length > 0);
  const conversando = usePanel((s) => s.conversando);
  const [paso, setPaso] = useState<PasoIngreso>(() => pasoInicial(useTaller.getState().ficha));
  const [trabajo, setTrabajo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [falta, setFalta] = useState("");
  const arriba = useRef<HTMLDivElement>(null);
  const primera = useRef(true);
  const numero = PASOS.indexOf(paso);

  // Al cambiar de paso se parte desde arriba, sin mover la pantalla al entrar.
  useEffect(() => {
    if (primera.current) primera.current = false;
    else arriba.current?.scrollIntoView({ block: "start" });
  }, [paso]);
  // El mensaje se quita al completar algo. No cubre la pantalla, como los avisos.
  useEffect(() => setFalta(""), [ficha]);
  // Al terminar de conversar, se sigue donde falte algo.
  const antes = useRef(conversando);
  useEffect(() => {
    if (antes.current && !conversando) setPaso(pasoInicial(useTaller.getState().ficha));
    antes.current = conversando;
  }, [conversando]);

  const agregar = () => {
    const titulo = capitalizar(trabajo.trim());
    if (!titulo) return;
    const { trabajos } = useTaller.getState().ficha;
    editarFicha({ trabajos: [...trabajos, { titulo, detalle: null, piezas: piezasParaTrabajo(titulo), urgente: false }] });
    setTrabajo("");
  };

  async function seguir(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (paso !== "revisar") {
      const faltan = faltanEn(paso, ficha);
      if (faltan.length) return setFalta(`Falta: ${faltan.join(", ")}`);
      setFalta("");
      // Lo escrito sin tocar «Agregar» no se pierde.
      if (paso === "trabajo") agregar();
      return setPaso(PASOS[numero + 1]);
    }
    const incompleto = PASOS.find((p) => faltanEn(p, ficha).length > 0);
    if (incompleto) {
      setFalta(`Falta: ${faltanEn(incompleto, ficha).join(", ")}`);
      return setPaso(incompleto);
    }
    setGuardando(true);
    const id = await guardarFicha();
    setGuardando(false);
    if (id) router.push(`/orden?id=${id}`);
  }

  if (conversando) {
    return (
      <div className="ingreso">
        <Titulo>Nuevo ingreso</Titulo>
        <p className="nota">Responde las preguntas. Aquí verás lo que se va anotando.</p>
        <PasoRevisar ficha={ficha} />
      </div>
    );
  }

  return (
    <div className="ingreso" ref={arriba}>
      <Titulo>Nuevo ingreso</Titulo>
      <div className="avance">
        <ol aria-hidden="true">{PASOS.map((p, i) => <li key={p} className={i <= numero ? "listo" : ""} />)}</ol>
        <strong aria-live="polite">Paso {numero + 1} de {PASOS.length}: {NOMBRE_PASO[paso]}</strong>
      </div>
      {paso !== "revisar" && <button type="button" className="boton claro" onClick={pedirGuia}><Mic size={24} /> Prefiero hacerlo hablando</button>}

      {/* El buscador tiene su propio formulario, así que este paso no puede ir dentro de otro. */}
      {paso === "cliente" && <PasoCliente ficha={ficha} />}
      <form className="formulario" onSubmit={seguir}>
        {paso === "vehiculo" && <PasoVehiculo ficha={ficha} />}
        {paso === "trabajo" && <PasoTrabajo ficha={ficha} trabajo={trabajo} setTrabajo={setTrabajo} agregar={agregar} />}
        {paso === "revisar" && <PasoRevisar ficha={ficha} alCambiar={(p) => { setFalta(""); setPaso(p); }} />}
        {falta && <p className="falta" role="alert">{falta}</p>}
        <div className="navegar">
          {numero > 0 && <button type="button" className="boton claro grande" onClick={() => { setFalta(""); setPaso(PASOS[numero - 1]); }}><ArrowLeft size={22} /> Atrás</button>}
          <button type="submit" className="boton grande" disabled={guardando}>
            {paso === "revisar" ? <><Save size={24} /> {guardando ? "Guardando…" : "Guardar ingreso"}</> : <>Siguiente <ArrowRight size={24} /></>}
          </button>
        </div>
      </form>
      {(fichaIniciada(ficha) || hayFotos) && (
        <button
          type="button" className="boton texto"
          onClick={() => {
            if (!window.confirm("¿Borrar lo escrito y las fotos, y empezar de nuevo?")) return;
            limpiarFicha();
            setTrabajo("");
            setPaso("cliente");
          }}
        >
          <Trash2 size={20} /> Borrar y empezar de nuevo
        </button>
      )}
    </div>
  );
}
