"use client";

import {
  ArrowLeft, CarFront, Check, CircleCheckBig, CircleDashed, Circle, FileText, History, MessageCircle, Phone, Play, Plus, Printer, RotateCcw, Trash2, Wallet, Wrench,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { estaActiva, ordenesDe, tipoDeCliente } from "@/lib/busqueda";
import { COLORES, COMBUSTIBLES, TRACCIONES, TRANSMISIONES } from "@/lib/catalogo";
import { numeroWhatsApp } from "@/lib/citas";
import { cuentaDeOrden, type Cuenta } from "@/lib/cuentas";
import { actualizar, avisar, borrar, cambiarEstado, cambiarEstadoTrabajos, subirFoto, useTaller } from "@/lib/store";
import { dinero, fechaCorta, fechaHora, hoyISO, miles, placaBonita, placaLimpia, soloDigitos } from "@/lib/texto";
import { diaDe } from "@/lib/historial";
import { momentoDelDia, textoDias, tiempoDeTarea, tiempoEnTaller } from "@/lib/tiempos";
import {
  ESTADOS, NOMBRE_ESTADO, NOMBRE_ESTADO_TRABAJO, NOMBRE_TIPO, TIPOS_VEHICULO,
  type Cliente, type EstadoOrden, type Evento, type Foto, type Orden, type Perfil, type TipoCliente, type TipoVehiculo, type Trabajo, type Vehiculo,
} from "@/lib/tipos";
import { AvancesTrabajo, NotasDeVisita, NuevoTrabajo } from "./AvancesTrabajo";
import { Cobros } from "./Cobros";
import { CampoOpciones, Combo } from "./Combo";
import { nombreAuto, prepararIngreso } from "./FilaOrden";
import { FotoVehiculo } from "./FotoVehiculo";
import { EscaneosDelVehiculo } from "./Escaneos";
import { GuiasDelVehiculo } from "./Guias";
import { BotonesFoto } from "./TomarFoto";
import { GastosDeOrden } from "./Gastos";
import { useArchivo } from "./Medios";
import { Bitacora, idDeNota } from "./Historial";
import { NotaDelDia } from "./NotaDelDia";
import { CampoFecha, CampoTexto, CaritaCliente, ElegirCalificacion, Estado, EstadoPago, InsigniaCliente, Pestanas, Placa, textoPago } from "./Piezas";
import { PrecioTrabajo } from "./PrecioTrabajo";
import { ResumenVehiculo } from "./ResumenVehiculo";
import { TextoTiempo, Tiempo, useAhora } from "./Tiempo";

const PESTANAS = [
  { valor: "trabajo", texto: "Trabajo", Icono: Wrench },
  { valor: "historial", texto: "Historial", Icono: History },
  { valor: "cobros", texto: "Cobros", Icono: Wallet },
  { valor: "datos", texto: "Datos", Icono: FileText },
] as const;
type Vista = (typeof PESTANAS)[number]["valor"];

const NIVELES = [{ valor: "", texto: "Sin anotar" }, ...["Vacío", "1/4", "1/2", "3/4", "Lleno"].map((texto, i) => ({ valor: String(i), texto }))];
const TIPOS_CLIENTE = [{ valor: "", texto: "Automático, según sus visitas" }, { valor: "nuevo", texto: "Nuevo" }, { valor: "antiguo", texto: "Antiguo" }];
const LISTA_COLORES = Object.keys(COLORES);
const CARROCERIAS = TIPOS_VEHICULO.map((t) => ({ valor: t, texto: NOMBRE_TIPO[t] }));

/** Las fechas de algo que ya pasó no pueden ser futuras. */
function yaPaso(fecha: string | null): fecha is string {
  if (!fecha) avisar("Escribe una fecha y una hora válidas", { error: true });
  else if (Date.parse(fecha) > Date.now() + 60_000) avisar("La fecha no puede ser futura", { error: true });
  else return true;
  return false;
}

/** Igual, pero solo con el día. */
function diaPasado(dia: string | null): dia is string {
  if (!dia) avisar("Escribe una fecha válida", { error: true });
  else if (dia > hoyISO()) avisar("La fecha no puede ser futura", { error: true });
  else return true;
  return false;
}

function enlaceWhatsApp(perfil: Perfil, cliente: Cliente, vehiculo: Vehiculo, orden: Orden): string {
  const auto = `${vehiculo.marca} ${vehiculo.modelo}${vehiculo.placa ? ` (${placaBonita(vehiculo.placa)})` : ""}`;
  const texto: Partial<Record<EstadoOrden, string>> = {
    recibido: `recibimos tu ${auto}. Te avisaremos cuando el trabajo esté terminado.`,
    terminado: `terminamos el trabajo en tu ${auto}.`,
  };
  const mensaje = `Hola ${cliente.nombre.split(" ")[0]}, te escribimos de ${perfil.nombre_taller}: ${texto[orden.estado] ?? `tu ${auto} está en este estado: ${NOMBRE_ESTADO[orden.estado].toLowerCase()}.`}`;
  return `https://wa.me/${numeroWhatsApp(cliente.telefono, perfil)}?text=${encodeURIComponent(mensaje)}`;
}

// --- Trabajo ---

const ICONO = { pendiente: Circle, en_proceso: CircleDashed, hecho: CircleCheckBig };

function FilaTrabajo({ trabajo, orden, vehiculo, ahora }: { trabajo: Trabajo; orden: Orden; vehiculo: Vehiculo; ahora: number }) {
  const tiempo = tiempoDeTarea(trabajo, ahora);
  const Icono = ICONO[trabajo.estado];
  const pasar = (estado: Trabajo["estado"]) => void cambiarEstadoTrabajos([trabajo.id], estado);
  return (
    <li className={`trabajo trabajo-${trabajo.estado}`}>
      <div className="trabajo-texto">
        <strong>{trabajo.titulo}</strong>
        <span className="insignias">
          <span className="trabajo-estado"><Icono size={22} aria-hidden="true" /> {NOMBRE_ESTADO_TRABAJO[trabajo.estado]}</span>
          {trabajo.urgente && trabajo.estado !== "hecho" && <span className="urgente">Urgente</span>}
        </span>
        <span className="suave">Agregado: {fechaHora(trabajo.creado_en)}</span>
        {trabajo.detalle && <span>{trabajo.detalle}</span>}
        {trabajo.estado === "hecho" && trabajo.hecho_en && <span className="suave">Terminado: {fechaCorta(trabajo.hecho_en)}</span>}
        {tiempo && <span className="suave">{tiempo.hasta ? "Duró" : "Lleva"} {textoDias(tiempo.dias)}</span>}
      </div>
      <AvancesTrabajo trabajo={trabajo} />
      <div className="fila-botones">
        {trabajo.estado === "pendiente" && <button type="button" className="boton claro" onClick={() => pasar("en_proceso")}><Play size={20} /> Empezar</button>}
        {trabajo.estado !== "hecho" && <button type="button" className="boton" onClick={() => pasar("hecho")}><Check size={22} /> Ya está hecho</button>}
        {trabajo.estado === "hecho" && <button type="button" className="boton texto" onClick={() => pasar("pendiente")}><RotateCcw size={20} /> Volver a pendiente</button>}
      </div>
      <PrecioTrabajo trabajo={trabajo} orden={orden} vehiculo={vehiculo} />
      <details>
        <summary>Editar o eliminar</summary>
        <CampoTexto
          etiqueta="Trabajo" valor={trabajo.titulo}
          alGuardar={(v) => (v.trim() ? void actualizar("trabajos", trabajo.id, { titulo: v.trim().slice(0, 300) }) : avisar("El trabajo no puede quedar sin nombre", { error: true }))}
        />
        <CampoTexto etiqueta="Detalle" multilinea valor={trabajo.detalle ?? ""} alGuardar={(v) => void actualizar("trabajos", trabajo.id, { detalle: v.trim() || null })} />
        <div className="rejilla">
          <CampoFecha etiqueta="Agregado" valor={diaDe(trabajo.creado_en)} alGuardar={(d) => diaPasado(d) && void actualizar("trabajos", trabajo.id, { creado_en: momentoDelDia(d, trabajo.creado_en, null, Date.now()) })} />
          {trabajo.estado === "hecho" && (
            <CampoFecha etiqueta="Terminado" valor={trabajo.hecho_en && diaDe(trabajo.hecho_en)} alGuardar={(d) => diaPasado(d) && void actualizar("trabajos", trabajo.id, { hecho_en: momentoDelDia(d, trabajo.hecho_en, null, Date.now()) })} />
          )}
        </div>
        <label className="casilla">
          <input type="checkbox" checked={trabajo.urgente} onChange={(e) => void actualizar("trabajos", trabajo.id, { urgente: e.target.checked })} /> Es urgente
        </label>
        <button type="button" className="boton peligro" onClick={() => window.confirm(`¿Eliminar «${trabajo.titulo}» y su precio de referencia? No se puede recuperar. Sus fotos y avances quedarán en Historial.`) && void borrar("trabajos", trabajo.id)}>
          <Trash2 size={20} /> Eliminar este trabajo
        </button>
      </details>
    </li>
  );
}

function VistaTrabajo({ orden, vehiculo, trabajos, ahora }: { orden: Orden; vehiculo: Vehiculo; trabajos: Trabajo[]; ahora: number }) {
  const faltan = trabajos.filter((t) => t.estado !== "hecho").length;
  const pedida = useSearchParams().get("nota");
  // Desde Historial se abre aquí la misma nota.
  useEffect(() => {
    const nota = pedida ? document.getElementById(idDeNota(pedida)) : null;
    nota?.scrollIntoView({ block: "center" });
    nota?.classList.add("nota-pedida");
    return () => nota?.classList.remove("nota-pedida");
  }, [pedida]);
  const elegir = (estado: EstadoOrden) => {
    // Al volver se borra la hora de término, así que no debe pasar por un toque sin querer.
    if (orden.estado === "terminado" && estado === "recibido" && !window.confirm("¿Volver a Recibido? Se quitará la fecha de término y los días seguirán contando desde el ingreso.")) return;
    void cambiarEstado(orden.id, estado);
  };
  return (
    <>
      <section className="panel">
        <h2>Etapa</h2>
        <div className="elegir-dos etapas" role="group" aria-label="Etapa">
          {ESTADOS.map((e) => (
            <button key={e} type="button" aria-pressed={orden.estado === e} onClick={() => elegir(e)}>{orden.estado === e && <Check size={22} aria-hidden="true" />} {NOMBRE_ESTADO[e]}</button>
          ))}
        </div>
        {orden.estado === "cancelado" && <p className="nota">Esta orden está cancelada. Para abrirla otra vez, toca Recibido.</p>}
        {orden.estado === "terminado" && faltan > 0 && (
          <p className="nota">{faltan === 1 ? "Queda 1 trabajo sin marcar como hecho. Si lo hiciste, toca «Ya está hecho»." : `Quedan ${faltan} trabajos sin marcar como hechos. En los que hiciste, toca «Ya está hecho».`}</p>
        )}
      </section>
      <NotaDelDia ordenId={orden.id} />
      <NotasDeVisita ordenId={orden.id} pedida={pedida} />
      <section className="panel">
        <h2>Trabajos</h2>
        {orden.motivo && <p className="motivo"><strong>Llegó por:</strong> {orden.motivo}</p>}
        {trabajos.length === 0 && <p className="suave">Todavía no hay trabajos en la lista.</p>}
        {trabajos.length > 0 && <ul className="trabajos">{trabajos.map((t) => <FilaTrabajo key={t.id} trabajo={t} orden={orden} vehiculo={vehiculo} ahora={ahora} />)}</ul>}
        <NuevoTrabajo ordenId={orden.id} />
      </section>
      <EscaneosDelVehiculo vehiculo={vehiculo} />
      <GuiasDelVehiculo vehiculo={vehiculo} />
      <Tiempo orden={orden} />
    </>
  );
}

// --- Historial ---

function Visitas({ visitas, ahora }: { visitas: Orden[]; ahora: number }) {
  const { trabajos, pagos, eventos, perfil } = useTaller();
  return (
    <section className="seccion">
      <h2>Visitas al taller ({visitas.length})</h2>
      {visitas.map((o) => {
        const suyos = trabajos.filter((t) => t.orden_id === o.id).sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en));
        const total = tiempoEnTaller(o, ahora);
        const fechas: [string, string | null | undefined][] = [
          ["Ingreso", fechaCorta(o.creado_en)], ["Término", o.terminado_en && fechaCorta(o.terminado_en)],
          ["Entrega", o.entregado_en && fechaCorta(o.entregado_en)], [total?.hasta ? "Estuvo en el taller" : "Lleva en el taller", total && textoDias(total.dias)],
        ];
        return (
          <details key={o.id} className="panel visita">
            <summary>
              <span className="fila-texto"><span>{fechaCorta(o.creado_en)}</span><small className="suave">Orden {o.numero} · {NOMBRE_ESTADO[o.estado]}</small></span>
            </summary>
            <div className="insignias">
              <Estado estado={o.estado} />
              <EstadoPago cuenta={cuentaDeOrden(o, { trabajos: suyos, pagos, eventos })} perfil={perfil} />
              <TextoTiempo orden={o} ahora={ahora} />
            </div>
            <dl className="tiempo-fechas">{fechas.filter(([, t]) => t).map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl>
            {o.motivo && <p><strong>Llegó por:</strong> {o.motivo}</p>}
            {o.diagnostico && <p><strong>Diagnóstico:</strong> {o.diagnostico}</p>}
            {suyos.length > 0 && (
              <ul className="visita-trabajos">
                {suyos.map((t) => (
                  <li key={t.id}>
                    <strong>{NOMBRE_ESTADO_TRABAJO[t.estado]}:</strong> {t.titulo}
                    {t.estado === "hecho" && t.hecho_en && <span className="suave"> ({fechaCorta(t.hecho_en)})</span>}
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/orden?id=${o.id}&ver=trabajo`} className="boton claro">Abrir esta visita</Link>
          </details>
        );
      })}
    </section>
  );
}

function VistaHistorial({ vehiculo, visitas, ahora }: { vehiculo: Vehiculo; visitas: Orden[]; ahora: number }) {
  const todos = useTaller((s) => s.eventos);
  const eventos = useMemo(() => {
    const ids = new Set(visitas.map((o) => o.id));
    return todos.filter((e) => ids.has(e.orden_id));
  }, [visitas, todos]);
  const numeros = new Map(visitas.map((o) => [o.id, o.numero]));
  return (
    <>
      <Bitacora
        key={vehiculo.id} eventos={eventos} antes={<ResumenVehiculo vehiculo={vehiculo} />}
        cabecera={(e) => (visitas.length > 1 ? <small>Orden {numeros.get(e.orden_id)}</small> : null)}
      />
      <Visitas visitas={visitas} ahora={ahora} />
    </>
  );
}

// --- Datos ---

function FotoGuardada({ foto, vehiculo }: { foto: Foto; vehiculo: Vehiculo }) {
  const portada = vehiculo.foto === foto.id;
  const esVideo = foto.tipo === "video";
  const { url, fallo, alFallar } = useArchivo(foto.ruta);
  const nota = useTaller((s) => (foto.evento_id ? s.eventos.find((e) => e.id === foto.evento_id) : undefined));
  const fecha = nota?.creado_en ?? foto.creado_en;
  return (
    <div className="foto-ficha">
      <figure className="foto">
        {url && !fallo ? (
          esVideo ? (
            <video src={url} controls playsInline preload="metadata" aria-label={`Video del ${fechaHora(fecha)}`} onError={alFallar} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={`Foto del ${fechaHora(fecha)}`} onError={alFallar} />
          )
        ) : <span>{fallo ? "No disponible" : "Cargando…"}</span>}
      </figure>
      <small className="suave">{fechaHora(fecha)}{foto.evento_id ? " · Del historial" : ""}</small>
      <CampoTexto etiqueta="Descripción" valor={foto.descripcion ?? ""} alGuardar={(v) => void actualizar("fotos", foto.id, { descripcion: v.trim().slice(0, 300) || null })} />
      {!esVideo && <button type="button" className="boton claro" aria-pressed={portada} onClick={() => void actualizar("vehiculos", vehiculo.id, { foto: portada ? null : foto.id })}>
        <CarFront size={20} /> {portada ? "Quitar de portada" : "Usar de portada"}
      </button>}
      <button type="button" className="boton texto" onClick={() => window.confirm(`¿Eliminar ${esVideo ? "este video" : "esta foto"}? No se puede recuperar.${foto.evento_id ? " También se quitará del historial." : ""}`) && void borrar("fotos", foto.id)}><Trash2 size={20} /> Eliminar {esVideo ? "video" : "foto"}</button>
    </div>
  );
}

function DatosVehiculo({ v }: { v: Vehiculo }) {
  const texto = (campo: keyof Vehiculo) => (valor: string) => void actualizar("vehiculos", v.id, { [campo]: valor.trim() || null });
  const obligatorio = (campo: "marca" | "modelo") => (valor: string) => {
    if (!valor.trim()) return avisar("La marca y el modelo no pueden quedar vacíos", { error: true });
    // El código del SII describe otro modelo: deja de corresponder.
    void actualizar("vehiculos", v.id, { [campo]: valor.trim(), version: null, codigo_sii: null, puertas: null });
  };
  const numero = (campo: keyof Vehiculo, min: number, max: number) => (valor: string) => {
    const n = valor.trim() ? Number(soloDigitos(valor)) : null;
    if (n !== null && (n < min || n > max)) return avisar("Ese número está fuera de rango", { error: true });
    void actualizar("vehiculos", v.id, { [campo]: n });
  };
  return (
    <div className="rejilla">
      <CampoTexto etiqueta="Patente" valor={v.placa ?? ""} alGuardar={(x) => void actualizar("vehiculos", v.id, { placa: placaLimpia(x).slice(0, 10) || null })} />
      <CampoTexto etiqueta="Kilometraje" inputMode="numeric" valor={v.km?.toString() ?? ""} alGuardar={numero("km", 0, 5_000_000)} />
      <CampoTexto etiqueta="Marca" valor={v.marca} alGuardar={obligatorio("marca")} />
      <CampoTexto etiqueta="Modelo" valor={v.modelo} alGuardar={obligatorio("modelo")} />
      <CampoTexto etiqueta="Año" inputMode="numeric" valor={v.anio?.toString() ?? ""} alGuardar={numero("anio", 1900, 2100)} />
      <CampoTexto etiqueta="Versión" valor={v.version ?? ""} alGuardar={texto("version")} />
      <Combo
        etiqueta="Carrocería" estricto valor={v.tipo} opciones={CARROCERIAS}
        alCambiar={(tipo) => void actualizar("vehiculos", v.id, { tipo: tipo as TipoVehiculo })}
      />
      <CampoOpciones etiqueta="Color" opciones={LISTA_COLORES} valor={v.color ?? ""} alGuardar={texto("color")} />
      <CampoTexto etiqueta="VIN o chasis" valor={v.vin ?? ""} alGuardar={(x) => void actualizar("vehiculos", v.id, { vin: x.trim().toUpperCase().slice(0, 25) || null })} />
      <CampoOpciones etiqueta="Combustible" opciones={COMBUSTIBLES} valor={v.combustible ?? ""} alGuardar={texto("combustible")} />
      <CampoOpciones etiqueta="Transmisión" opciones={TRANSMISIONES} valor={v.transmision ?? ""} alGuardar={texto("transmision")} />
      <CampoOpciones etiqueta="Tracción" opciones={TRACCIONES} valor={v.traccion ?? ""} alGuardar={texto("traccion")} />
      <CampoTexto etiqueta="Motor" valor={v.motor ?? ""} alGuardar={texto("motor")} />
      <CampoTexto etiqueta="Cilindros" inputMode="numeric" valor={v.cilindros?.toString() ?? ""} alGuardar={numero("cilindros", 0, 24)} />
      <CampoTexto etiqueta="Potencia" valor={v.potencia ?? ""} alGuardar={texto("potencia")} />
      <CampoTexto etiqueta="Puertas" inputMode="numeric" valor={v.puertas?.toString() ?? ""} alGuardar={numero("puertas", 0, 10)} />
      <CampoTexto etiqueta="Aceite usado" placeholder="Según el manual" valor={v.aceite ?? ""} alGuardar={texto("aceite")} />
      <CampoTexto etiqueta="Refrigerante" placeholder="Según el manual" valor={v.refrigerante ?? ""} alGuardar={texto("refrigerante")} />
      <CampoTexto etiqueta="Neumáticos" valor={v.neumaticos ?? ""} alGuardar={texto("neumaticos")} />
      <CampoTexto etiqueta="Batería" valor={v.bateria ?? ""} alGuardar={texto("bateria")} />
    </div>
  );
}

function VistaDatos({ orden, vehiculo, cliente }: { orden: Orden; vehiculo: Vehiculo; cliente: Cliente }) {
  const router = useRouter();
  const todas = useTaller((s) => s.fotos);
  const fotos = todas.filter((f) => f.orden_id === orden.id);
  const guardarCliente = (cambios: Partial<Cliente>) => void actualizar("clientes", cliente.id, cambios);
  return (
    <>
      <p className="suave">Toca un grupo para abrirlo. Los cambios se guardan solos al salir de cada campo.</p>

      <details className="panel">
        <summary>Cliente</summary>
        <div className="rejilla">
          <CampoTexto
            etiqueta="Nombre" valor={cliente.nombre}
            alGuardar={(v) => (v.trim() ? guardarCliente({ nombre: v.trim().slice(0, 120) }) : avisar("El nombre no puede quedar vacío", { error: true }))}
          />
          <CampoTexto
            etiqueta="Teléfono" inputMode="tel" valor={cliente.telefono}
            alGuardar={(v) => (soloDigitos(v).length >= 7 ? guardarCliente({ telefono: v.trim().slice(0, 40) }) : avisar("Escribe un teléfono válido", { error: true }))}
          />
          <Combo etiqueta="Tipo de cliente" estricto valor={cliente.tipo ?? ""} opciones={TIPOS_CLIENTE} alCambiar={(t) => guardarCliente({ tipo: (t || null) as TipoCliente | null })} />
        </div>
        <ElegirCalificacion valor={cliente.calificacion} alCambiar={(c) => guardarCliente({ calificacion: c })} />
        <p className="suave">Cambia en todas sus visitas.</p>
      </details>

      <details className="panel">
        <summary>Vehículo</summary>
        <div className="formulario"><FotoVehiculo vehiculo={vehiculo} detalle cambiar={{ vehiculoId: vehiculo.id, ordenId: orden.id }} /></div>
        {vehiculo.codigo_sii && <p className="suave">Versión de la nómina del SII, código {vehiculo.codigo_sii}. El aceite, el refrigerante, los neumáticos y la batería se anotan según el manual.</p>}
        <DatosVehiculo v={vehiculo} />
      </details>

      <details className="panel">
        <summary>Esta visita</summary>
        <CampoTexto etiqueta="Por qué llegó" multilinea valor={orden.motivo ?? ""} alGuardar={(v) => void actualizar("ordenes", orden.id, { motivo: v.trim() || null })} />
        <CampoTexto etiqueta="Diagnóstico" multilinea valor={orden.diagnostico ?? ""} alGuardar={(v) => void actualizar("ordenes", orden.id, { diagnostico: v.trim() || null })} />
        {orden.notas && <CampoTexto etiqueta="Notas internas" multilinea valor={orden.notas} alGuardar={(v) => void actualizar("ordenes", orden.id, { notas: v.trim() || null })} />}
        <div className="rejilla">
          <CampoFecha conHora etiqueta="Ingreso" valor={orden.creado_en} alGuardar={(f) => yaPaso(f) && void actualizar("ordenes", orden.id, { creado_en: f })} />
          <CampoFecha etiqueta="Entrega prometida" valor={orden.fecha_prometida} alGuardar={(f) => void actualizar("ordenes", orden.id, { fecha_prometida: f })} />
          {orden.entregado_en && (
            <CampoFecha conHora etiqueta="Entregado" valor={orden.entregado_en} alGuardar={(f) => yaPaso(f) && void actualizar("ordenes", orden.id, { entregado_en: f })} />
          )}
          <CampoTexto
            etiqueta="Kilometraje al llegar" inputMode="numeric" valor={orden.km_ingreso?.toString() ?? ""}
            alGuardar={(v) => {
              const km = soloDigitos(v) ? Number(soloDigitos(v)) : null;
              if (km !== null && km > 5_000_000) return avisar("Ese kilometraje está fuera de rango", { error: true });
              void actualizar("ordenes", orden.id, { km_ingreso: km });
            }}
          />
          <Combo
            etiqueta="Combustible al llegar" estricto valor={orden.nivel_combustible === null ? "" : String(orden.nivel_combustible)} opciones={NIVELES}
            alCambiar={(v) => void actualizar("ordenes", orden.id, { nivel_combustible: v === "" ? null : Number(v) })}
          />
        </div>
      </details>

      <details className="panel">
        <summary>Fotos y videos ({fotos.length})</summary>
        <div className="fila-botones">
          <BotonesFoto
            multiple
            alElegir={async (archivos) => {
              for (const a of archivos) await subirFoto(orden.id, a);
            }}
          />
        </div>
        {fotos.length > 0 && <div className="fotos">{fotos.map((f) => <FotoGuardada key={f.id} foto={f} vehiculo={vehiculo} />)}</div>}
      </details>

      <details className="panel">
        <summary>Imprimir, cancelar o eliminar</summary>
        <div className="fila-botones">
          <button type="button" className="boton claro" onClick={() => window.print()}><Printer size={22} /> Imprimir la orden</button>
          {orden.estado !== "cancelado" && (
            <button type="button" className="boton peligro" onClick={() => window.confirm(`¿Cancelar la orden ${orden.numero}? Se conserva en el historial.`) && void cambiarEstado(orden.id, "cancelado")}>Cancelar la orden</button>
          )}
          <button
            type="button" className="boton peligro"
            onClick={async () => {
              if (window.confirm(`¿Eliminar la orden ${orden.numero} con sus trabajos, precios de referencia, fotos, videos, cobros e historial? No se puede recuperar. Los gastos se conservan.`) && (await borrar("ordenes", orden.id))) router.push("/vehiculos");
            }}
          >
            <Trash2 size={20} /> Eliminar la orden
          </button>
        </div>
      </details>
    </>
  );
}

// --- Pantalla ---

/** Todo sobre un vehículo en una sola pantalla. `orden` es la visita que se está viendo. */
export function FichaVehiculo({ orden, vehiculo, cliente }: { orden: Orden; vehiculo: Vehiculo; cliente: Cliente }) {
  const router = useRouter();
  const ruta = usePathname();
  const parametros = useSearchParams();
  const { ordenes, trabajos: todos, pagos, eventos, perfil } = useTaller();
  const ahora = useAhora();
  const visitas = useMemo(() => ordenesDe(vehiculo.id, ordenes), [vehiculo.id, ordenes]);
  const trabajos = useMemo(
    () => todos.filter((t) => t.orden_id === orden.id).sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en)),
    [todos, orden.id],
  );
  const cuenta = cuentaDeOrden(orden, { trabajos, pagos, eventos });
  const tiempo = tiempoEnTaller(orden, ahora);
  const actual = visitas.find(estaActiva) ?? visitas[0];
  const atrasada = orden.fecha_prometida && orden.fecha_prometida < hoyISO() && estaActiva(orden);

  const pedida = parametros.get("ver");
  // No depende de la etapa: al tocar «Terminado» no se cambia de pestaña.
  const vista: Vista = PESTANAS.find((p) => p.valor === pedida)?.valor ?? "trabajo";
  // La pestaña queda en la dirección, para volver a la misma con «Atrás».
  const ver = (v: Vista) => router.push(`${ruta}?id=${parametros.get("id") ?? ""}&ver=${v}`, { scroll: false });

  return (
    <>
      <div className="seccion ficha solo-pantalla">
        <Link href="/vehiculos" className="volver"><ArrowLeft size={22} aria-hidden="true" /> Vehículos</Link>

        <header className="ficha-cabecera">
          <FotoVehiculo vehiculo={vehiculo} cambiar={{ vehiculoId: vehiculo.id, ordenId: orden.id }} />
          <div>
            <Placa placa={vehiculo.placa} />
            <h1>{nombreAuto(vehiculo)}</h1>
            <span>{cliente.nombre}</span>
            <span className="insignias"><InsigniaCliente tipo={tipoDeCliente(cliente, ordenes)} /><CaritaCliente calificacion={cliente.calificacion} /></span>
          </div>
          <div className="ficha-contacto">
            <a className="boton claro" href={`tel:${cliente.telefono.replace(/[^\d+]/g, "")}`}><Phone size={22} /> Llamar</a>
            <a className="boton claro" href={enlaceWhatsApp(perfil, cliente, vehiculo, orden)} target="_blank" rel="noopener noreferrer"><MessageCircle size={22} /> WhatsApp</a>
            {!visitas.some(estaActiva) && (
              <button type="button" className="boton" onClick={() => prepararIngreso(cliente, vehiculo) && router.push("/nueva")}><Plus size={22} /> Nuevo ingreso</button>
            )}
          </div>
        </header>

        {actual && actual.id !== orden.id && (
          <p className="nota">Estás viendo una visita anterior: orden {orden.numero}, del {fechaCorta(orden.creado_en)}. <Link href={`/orden?id=${actual.id}`}>Ver la más reciente</Link></p>
        )}
        {atrasada && <p className="nota"><span className="urgente">Atrasado</span> Se prometió entregar el {fechaCorta(orden.fecha_prometida!)}.</p>}

        <div className="ficha-datos">
          <button type="button" onClick={() => ver("trabajo")}><span>Etapa</span><strong>{NOMBRE_ESTADO[orden.estado]}</strong></button>
          <button type="button" onClick={() => ver("trabajo")}><span>Tiempo</span><strong>{tiempo ? `${textoDias(tiempo.dias)} en el taller` : "Sin fechas"}</strong></button>
          <button type="button" onClick={() => ver("cobros")}><span>Pago</span><strong>{textoPago(cuenta, perfil)}</strong></button>
        </div>

        <Pestanas nombre="Partes de la ficha" actual={vista} alElegir={ver} opciones={PESTANAS} />

        {vista === "trabajo" && <VistaTrabajo key={orden.id} orden={orden} vehiculo={vehiculo} trabajos={trabajos} ahora={ahora} />}
        {vista === "historial" && <VistaHistorial vehiculo={vehiculo} visitas={visitas} ahora={ahora} />}
        {vista === "cobros" && <><Cobros key={orden.id} orden={orden} /><GastosDeOrden key={`gastos-${orden.id}`} orden={orden} /></>}
        {vista === "datos" && <VistaDatos key={orden.id} orden={orden} vehiculo={vehiculo} cliente={cliente} />}
      </div>

      <Hoja perfil={perfil} orden={orden} cliente={cliente} vehiculo={vehiculo} trabajos={trabajos} adicionales={eventos.filter((e) => e.orden_id === orden.id && e.precio)} cuenta={cuenta} ahora={ahora} />
    </>
  );
}

/** La orden impresa. */
function Hoja({ perfil, orden, cliente, vehiculo: v, trabajos, adicionales, cuenta, ahora }: {
  perfil: Perfil; orden: Orden; cliente: Cliente; vehiculo: Vehiculo; trabajos: Trabajo[]; adicionales: Evento[]; cuenta: Cuenta; ahora: number;
}) {
  const tiempo = tiempoEnTaller(orden, ahora);
  const datos: [string, string | number | null][] = [
    ["Cliente", cliente.nombre], ["Teléfono", cliente.telefono], ["Vehículo", [v.marca, v.modelo, v.version, v.anio].filter(Boolean).join(" ")],
    ["Patente", v.placa && placaBonita(v.placa)], ["VIN", v.vin], ["Kilometraje", orden.km_ingreso !== null ? miles(orden.km_ingreso) : null],
    ["Motor", [v.motor, v.combustible].filter(Boolean).join(" ")], ["Etapa", NOMBRE_ESTADO[orden.estado]],
    ["Término", orden.terminado_en && fechaCorta(orden.terminado_en)],
    ["Días en el taller", tiempo?.hasta ? textoDias(tiempo.dias) : null],
  ];
  return (
    <article className="hoja">
      <header>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" width={960} height={556} />
        <div><h1>Orden de trabajo {orden.numero}</h1><p>{perfil.nombre_taller}</p><p>{[perfil.direccion, perfil.telefono].filter(Boolean).join(" · ")}</p><p>Ingreso: {fechaCorta(orden.creado_en)}</p></div>
      </header>
      <dl>{datos.filter(([, x]) => x).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
      {orden.motivo && <p><strong>Motivo:</strong> {orden.motivo}</p>}
      {orden.diagnostico && <p><strong>Diagnóstico:</strong> {orden.diagnostico}</p>}
      <table>
        <thead><tr><th>Trabajo</th><th>Estado</th><th>Mano de obra</th><th>Repuestos</th></tr></thead>
        <tbody>
          {trabajos.map((t) => (
            <tr key={t.id}>
              <td>{t.titulo}</td>
              <td>{NOMBRE_ESTADO_TRABAJO[t.estado]}</td><td>{dinero(Number(t.mano_obra), perfil)}</td><td>{dinero(Number(t.repuestos), perfil)}</td>
            </tr>
          ))}
          {/* Las notas son internas: en la hoja del cliente solo va la fecha. */}
          {adicionales.map((e) => <tr key={e.id}><td colSpan={3}>Trabajo adicional del {fechaCorta(e.creado_en)}</td><td>{dinero(Number(e.precio), perfil)}</td></tr>)}
        </tbody>
        <tfoot>
          {orden.valor !== null && cuenta.adicional > 0 && <tr><td colSpan={3}>Precio acordado</td><td>{dinero(Number(orden.valor), perfil)}</td></tr>}
          <tr><td colSpan={3}>Total{cuenta.adicional > 0 ? " con adicionales" : orden.valor !== null ? " acordado" : ""}</td><td>{dinero(cuenta.total, perfil)}</td></tr>
          <tr><td colSpan={3}>Pagado</td><td>{dinero(cuenta.pagado, perfil)}</td></tr>
          {cuenta.total > 0 && <tr><td colSpan={3}>{cuenta.saldo < 0 ? "A favor" : "Falta"}</td><td>{dinero(Math.abs(cuenta.saldo), perfil)}</td></tr>}
        </tfoot>
      </table>
      <footer><span>Firma del cliente</span><span>Firma del taller</span></footer>
    </article>
  );
}
