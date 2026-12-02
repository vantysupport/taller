"use client";

import { BellRing, CalendarPlus, CarFront, MessageCircle, Pencil, Phone, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  archivoCalendario, AVISO_INICIAL, AVISOS, claveRecordatorio, enlaceCalendario, enlaceWhatsApp, leerCita, MAX_MOTIVO, mensajeRecordatorio, mismaHora, momentoAviso, momentoRecordatorio, numeroWhatsApp, pendientes, personaDe,
  recordado, RECORDATORIOS, recordatorioPendiente, textoAviso, textoVehiculo, vehiculoDe, type CitaDicha,
} from "@/lib/citas";
import { aFecha, textoCuando } from "@/lib/cuando";
import { fichaIniciada } from "@/lib/guia";
import { diaDe, nombreDia } from "@/lib/historial";
import { notificar, pedirPermiso, revisarPermiso, usePermiso } from "@/lib/notificaciones";
import { supabase } from "@/lib/repo";
import { avisar, borrar, cambiarCita, editarFicha, guardarCita, limpiarFicha, marcarRecordatorio, usarCliente, usarVehiculo, useTaller, type DatosCita } from "@/lib/store";
import { capitalizar, hoyISO, paraCampoFecha, soloHora } from "@/lib/texto";
import type { Cita } from "@/lib/tipos";
import { Combo } from "./Combo";
import { Dictar } from "./Dictar";

const OPCIONES_AVISO = AVISOS.map(([min, texto]) => ({ valor: String(min), texto }));
type Campos = Omit<CitaDicha, "rara" | "dia" | "hora"> & { dia: string; hora: string; aviso: string };
const VACIOS: Campos = { cliente_id: null, vehiculo_id: null, nombre: "", telefono: "", vehiculo: "", motivo: "", dia: "", hora: "", aviso: String(AVISO_INICIAL) };

function FormularioCita({ cita, boton, alGuardar, alCancelar }: {
  cita?: Cita;
  boton: string;
  alGuardar: (c: DatosCita) => Promise<boolean>;
  alCancelar: () => void;
}) {
  const { clientes, vehiculos, citas } = useTaller();
  const [f, setF] = useState<Campos>(() => {
    if (!cita) return VACIOS;
    const [dia, hora] = paraCampoFecha(cita.fecha).split("T");
    return { ...VACIOS, ...cita, ...personaDe(cita, clientes), vehiculo: vehiculoDe(cita, vehiculos), dia, hora, aviso: String(cita.aviso_min) };
  });
  const [guardando, setGuardando] = useState(false);
  const poner = (c: Partial<Campos>) => setF((x) => ({ ...x, ...c }));

  const opcionesCliente = useMemo(() => clientes.map((c) => ({ valor: `${c.nombre} · ${c.telefono}`, texto: `${c.nombre} · ${c.telefono}`, c })), [clientes]);
  const opcionesVehiculo = useMemo(
    () => vehiculos.filter((v) => !f.cliente_id || v.cliente_id === f.cliente_id).map((v) => ({ valor: textoVehiculo(v), texto: textoVehiculo(v), v })),
    [vehiculos, f.cliente_id],
  );

  const ponerCliente = (texto: string) => {
    const c = opcionesCliente.find((o) => o.valor === texto)?.c;
    if (c) return poner({ nombre: c.nombre, telefono: c.telefono, cliente_id: c.id, ...(f.cliente_id !== c.id && f.vehiculo_id ? { vehiculo: "", vehiculo_id: null } : {}) });
    // Si se escribe otro nombre, ya no es ese cliente: tampoco su teléfono ni su vehículo.
    if (texto !== f.nombre) poner({ nombre: texto, ...(f.cliente_id ? { cliente_id: null, telefono: "" } : {}), ...(f.vehiculo_id ? { vehiculo_id: null, vehiculo: "" } : {}) });
  };
  const ponerVehiculo = (texto: string) => {
    const v = opcionesVehiculo.find((o) => o.valor === texto)?.v;
    const dueno = v && !f.nombre.trim() ? clientes.find((c) => c.id === v.cliente_id) : undefined;
    // Sin el cliente elegido, el vehículo se guarda solo como texto: lo puede traer otra persona.
    const unir = v && (dueno || v.cliente_id === f.cliente_id);
    poner({ vehiculo: texto, vehiculo_id: unir ? v.id : null, ...(dueno ? { cliente_id: dueno.id, nombre: dueno.nombre, telefono: dueno.telefono } : {}) });
  };
  const usarDictado = (dicho: string) => {
    const { rara, dia, hora, ...c } = leerCita(dicho, { clientes, vehiculos });
    // Solo cambia lo que se entendió, y los datos del cliente van juntos.
    const persona = c.nombre ? { cliente_id: c.cliente_id, nombre: c.nombre, telefono: c.telefono, vehiculo_id: c.vehiculo_id, vehiculo: c.vehiculo } : {};
    const suelto = Object.fromEntries(Object.entries({ telefono: f.cliente_id ? "" : c.telefono, motivo: c.motivo, dia, hora }).filter(([, v]) => v)) as Partial<Campos>;
    if (!Object.keys({ ...persona, ...suelto }).length && !rara) return avisar("No entendí. Di, por ejemplo: «Ana Soto, mañana a las 10, por cambio de aceite».", { error: true });
    poner({ ...suelto, ...persona });
    if (rara) avisar("La fecha o la hora no está clara. Revísala.", { error: true });
  };

  const fecha = aFecha(f.dia, f.hora);
  const aviso_min = f.aviso === "null" ? null : Number(f.aviso);
  const sinCambiar = cita !== undefined && fecha === Date.parse(cita.fecha);
  const pasada = fecha !== null && fecha <= Date.now() && !sinCambiar;
  const otra = fecha ? mismaHora(citas, fecha, cita?.id) : undefined;
  const avisara = fecha && !pasada ? momentoAviso({ fecha: new Date(fecha).toISOString(), aviso_min, estado: "pendiente", creado_en: new Date().toISOString(), editado_en: null }) : null;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (!f.nombre.trim()) return avisar("Escribe quién viene", { error: true });
    if (!fecha) return avisar("Elige el día y la hora", { error: true });
    if (fecha <= Date.now() && !sinCambiar) return avisar("Esa fecha y hora ya pasaron. Elige otra.", { error: true });
    setGuardando(true);
    const listo = await alGuardar({
      cliente_id: f.cliente_id, vehiculo_id: f.vehiculo_id, nombre: f.nombre.trim().slice(0, 120), telefono: f.telefono.trim().slice(0, 40), vehiculo: f.vehiculo.trim().slice(0, 160),
      motivo: capitalizar(f.motivo.trim()).slice(0, MAX_MOTIVO), aviso_min, fecha: sinCambiar ? cita.fecha : new Date(fecha).toISOString(),
    });
    if (!listo) setGuardando(false);
  }

  return (
    <form className="registro-formulario" onSubmit={enviar}>
      <Dictar etiqueta="Dictar la cita completa" alTexto={usarDictado} />
      {!cita && <p className="suave">Por ejemplo: «Ana Soto, mañana a las 10, por cambio de aceite». También puedes escribir los datos.</p>}
      <div className="rejilla">
        <Combo etiqueta="¿Quién viene?" placeholder="Nombre del cliente" maxLength={160} valor={f.nombre} opciones={opcionesCliente} alCambiar={ponerCliente} mensajeVacio="Es un cliente nuevo. Sigue con los demás datos." />
        <label className="campo"><span>Teléfono (opcional)</span><input type="tel" maxLength={40} value={f.telefono} readOnly={Boolean(f.cliente_id)} onChange={(e) => poner({ telefono: e.target.value })} placeholder="+56 9 1234 5678" /></label>
        <label className="campo"><span>Día</span><input type="date" required min={cita ? undefined : hoyISO()} value={f.dia} onChange={(e) => poner({ dia: e.target.value })} /></label>
        <label className="campo"><span>Hora</span><input type="time" required value={f.hora} onChange={(e) => poner({ hora: e.target.value })} /></label>
        <Combo etiqueta="Vehículo (opcional)" placeholder="Patente, marca o modelo" maxLength={160} valor={f.vehiculo} opciones={opcionesVehiculo} alCambiar={ponerVehiculo} mensajeVacio="No está registrado. Puedes escribirlo igual." />
        <Combo etiqueta="¿Cuándo te aviso?" estricto valor={f.aviso} opciones={OPCIONES_AVISO} alCambiar={(aviso) => poner({ aviso })} />
      </div>
      <label className="campo"><span>¿Por qué viene? (opcional)</span><input maxLength={MAX_MOTIVO} value={f.motivo} onChange={(e) => poner({ motivo: e.target.value })} placeholder="Ej.: cambio de aceite" /></label>
      {fecha !== null && (
        <p className="cita-revision" aria-live="polite">
          <strong>{capitalizar(textoCuando(fecha, Date.now(), false))}.</strong>{" "}
          {pasada ? "Esa fecha y hora ya pasaron." : avisara ? `Aviso: ${textoCuando(avisara)}.` : "Sin aviso."}
          {otra && ` Ya tienes otra cita a esa hora: ${personaDe(otra, clientes).nombre}.`}
        </p>
      )}
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando}><Save size={20} /> {boton}</button>
        <button type="button" className="boton claro" disabled={guardando} onClick={alCancelar}>{cita ? "No cambiar nada" : "Cerrar sin guardar"}</button>
      </div>
    </form>
  );
}

/** Botón que abre el formulario para agendar. */
export function NuevaCita({ abierta = false, alGuardar }: { abierta?: boolean; alGuardar?: (c: Cita) => void }) {
  const [abierto, setAbierto] = useState(abierta);
  if (!abierto) return <button type="button" className="boton grande" onClick={() => setAbierto(true)}><Plus size={24} /> Agendar una cita</button>;
  return (
    <FormularioCita
      boton="Guardar cita" alCancelar={() => setAbierto(false)}
      alGuardar={async (datos) => {
        const cita = await guardarCita(datos);
        if (cita) {
          setAbierto(false);
          alGuardar?.(cita);
        }
        return cita !== null;
      }}
    />
  );
}

/** Empieza un ingreso con los datos de la cita. Queda atendida cuando se guarda el ingreso. */
function prepararDesdeCita(cita: Cita): boolean {
  const s = useTaller.getState();
  if ((fichaIniciada(s.ficha) || s.fotosFicha.length) && !window.confirm("Hay un ingreso sin guardar. ¿Borrarlo y empezar este?")) return false;
  limpiarFicha();
  const cliente = s.clientes.find((c) => c.id === cita.cliente_id);
  const vehiculo = s.vehiculos.find((v) => v.id === cita.vehiculo_id);
  if (cliente && vehiculo) usarVehiculo(vehiculo, cliente);
  else if (cliente) usarCliente(cliente);
  else editarFicha({ cliente_tipo: "nuevo", nombre: cita.nombre, telefono: cita.telefono });
  // El vehículo escrito a mano no está separado en marca y modelo: se deja a la vista en el motivo.
  editarFicha({ motivo: [cita.motivo, !vehiculo && cita.vehiculo && `Vehículo de la cita: ${cita.vehiculo}`].filter(Boolean).join(". ") });
  useTaller.setState({ citaFicha: cita.id });
  return true;
}

function bajarCalendario(cita: Cita) {
  const url = URL.createObjectURL(new Blob([archivoCalendario(cita, useTaller.getState())], { type: "text/calendar;charset=utf-8" }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `cita-${paraCampoFecha(cita.fecha).replace(/[T:]/g, "-")}.ics`;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  avisar("Abre el archivo descargado para agregar la cita al calendario");
}

export function FilaCita({ cita, conDia = false }: { cita: Cita; conDia?: boolean }) {
  const router = useRouter();
  const { clientes, vehiculos, perfil } = useTaller();
  const [editando, setEditando] = useState(false);
  const { nombre, telefono } = personaDe(cita, clientes);
  const vehiculo = vehiculoDe(cita, vehiculos);
  const pendiente = cita.estado === "pendiente";
  const futura = pendiente && Date.parse(cita.fecha) > Date.now();
  // A mano se envía el que toca ahora o, si no toca ninguno, la confirmación con el enlace al calendario.
  const tipo = futura ? (recordatorioPendiente(cita, Date.now()) ?? "agendada") : null;
  const enlace = supabase && typeof window !== "undefined" ? enlaceCalendario(cita, window.location.origin) : "";
  const mensaje = tipo ? enlaceWhatsApp(telefono, mensajeRecordatorio(tipo, cita, nombre, perfil, enlace), perfil) : "";
  const pasar = async (estado: Cita["estado"], aviso: string) => {
    if (await cambiarCita(cita, { estado })) avisar(aviso, { deshacer: () => void cambiarCita({ ...cita, estado }, { estado: cita.estado }) });
  };

  if (editando) {
    return (
      <li id={`cita-${cita.id}`}>
        <FormularioCita
          cita={cita} boton="Guardar cambios" alCancelar={() => setEditando(false)}
          alGuardar={async (datos) => {
            const listo = await cambiarCita(cita, datos);
            if (listo) {
              avisar(`Cita cambiada: ${textoCuando(datos.fecha)}`);
              setEditando(false);
            }
            return listo;
          }}
        />
      </li>
    );
  }
  return (
    <li id={`cita-${cita.id}`} className="cita">
      <div className="cita-hora">{soloHora(cita.fecha)}</div>
      <div className="cita-texto">
        <strong>{nombre}</strong>
        {conDia && <span>{nombreDia(diaDe(cita.fecha))}</span>}
        {vehiculo && <span>{vehiculo}</span>}
        {cita.motivo && <span>{cita.motivo}</span>}
        <small className="suave">{pendiente ? (cita.aviso_min === null ? "Sin aviso" : `Aviso: ${textoAviso(cita.aviso_min).toLowerCase()}`) : cita.estado === "atendida" ? "Atendida" : "Cancelada"}</small>
        {futura && <EstadoWhatsApp cita={cita} conNumero={Boolean(numeroWhatsApp(telefono, perfil))} />}
      </div>
      <div className="fila-botones">
        {pendiente && <button type="button" className="boton" onClick={() => prepararDesdeCita(cita) && router.push("/nueva")}><CarFront size={20} /> Llegó: crear ingreso</button>}
        {telefono && <a className="boton claro" href={`tel:${telefono.replace(/[^\d+]/g, "")}`}><Phone size={20} /> Llamar</a>}
        {mensaje && tipo && <a className="boton claro" href={mensaje} target="_blank" rel="noopener noreferrer" onClick={() => void marcarRecordatorio(cita, claveRecordatorio(cita, tipo))}><MessageCircle size={20} /> Enviar WhatsApp</a>}
        {pendiente && Date.parse(cita.fecha) > Date.now() && <button type="button" className="boton claro" onClick={() => bajarCalendario(cita)}><CalendarPlus size={20} /> Agregar al calendario</button>}
        {pendiente && <button type="button" className="boton claro" aria-label={`Cambiar la cita de ${nombre}`} onClick={() => setEditando(true)}><Pencil size={19} /> Cambiar</button>}
        {pendiente && <button type="button" className="boton claro" aria-label={`Cancelar la cita de ${nombre}`} onClick={() => void pasar("cancelada", "Cita cancelada")}><X size={20} /> Cancelar cita</button>}
        {!pendiente && <button type="button" className="boton claro" onClick={() => void pasar("pendiente", "La cita quedó pendiente otra vez")}><RotateCcw size={19} /> Dejar pendiente</button>}
        {!pendiente && (
          <button type="button" className="boton peligro" aria-label={`Eliminar la cita de ${nombre}`} onClick={() => window.confirm(`¿Eliminar la cita de ${nombre}? No se puede recuperar.`) && void borrar("citas", cita.id)}>
            <Trash2 size={20} /> Eliminar
          </button>
        )}
      </div>
    </li>
  );
}

/** Qué WhatsApp al cliente se enviaron y cuáles faltan. */
function EstadoWhatsApp({ cita, conNumero }: { cita: Cita; conNumero: boolean }) {
  if (!conNumero) return <small className="suave">Sin teléfono: no se puede enviar WhatsApp al cliente.</small>;
  const partes = RECORDATORIOS.flatMap(([tipo, texto]) => {
    const momento = momentoRecordatorio(cita, tipo);
    if (momento === null) return [];
    return [`${texto}: ${recordado(cita, tipo) ? "listo" : momento <= Date.now() ? "por enviar" : textoCuando(momento)}`];
  });
  return <small className="suave">WhatsApp al cliente. {partes.join(" · ")}</small>;
}

/** Las próximas citas, agrupadas por día. Las que ya pasaron y siguen pendientes van primero. */
export function ListaCitas({ ahora }: { ahora: number }) {
  const { citas } = useTaller();
  const todas = useMemo(() => pendientes(citas), [citas]);
  const atrasadas = todas.filter((c) => Date.parse(c.fecha) < ahora);
  const proximas = todas.filter((c) => Date.parse(c.fecha) >= ahora);
  const dias = [...new Set(proximas.map((c) => diaDe(c.fecha)))];
  const manana = diaDe(new Date(ahora).setDate(new Date(ahora).getDate() + 1));
  const titulo = (dia: string) => (dia === diaDe(ahora) ? "Hoy" : dia === manana ? "Mañana" : nombreDia(dia));
  return (
    <>
      {atrasadas.length > 0 && (
        <section className="panel">
          <h2>Ya pasó la hora</h2>
          <p className="suave">Si el vehículo llegó, crea el ingreso. Si no vino, cambia o cancela la cita.</p>
          <ul className="pagos">{atrasadas.map((c) => <FilaCita key={c.id} cita={c} conDia />)}</ul>
        </section>
      )}
      <section className="panel">
        <h2>Próximas citas</h2>
        {proximas.length === 0 && <p className="suave">No hay próximas citas.</p>}
        {dias.map((dia) => (
          <section key={dia} className="dia-cobros">
            <h3>{titulo(dia)}</h3>
            <ul className="pagos">{proximas.filter((c) => diaDe(c.fecha) === dia).map((c) => <FilaCita key={c.id} cita={c} />)}</ul>
          </section>
        ))}
      </section>
    </>
  );
}

/** Activa y prueba las notificaciones del equipo. */
export function PermisoAvisos() {
  const permiso = usePermiso((s) => s.permiso);
  useEffect(revisarPermiso, []);
  const probar = async () => {
    const listo = await notificar("Así te avisaré de tus citas", "Esta es una prueba de repar.mecanic.", `prueba-${Date.now()}`, "/citas");
    if (listo) avisar("Envié un aviso de prueba. Si no aparece, revisa las notificaciones del navegador y el modo No molestar.");
    else avisar("No se pudo mostrar el aviso en este equipo.", { error: true });
  };
  const activar = async () => {
    const p = await pedirPermiso();
    if (p === "si") await probar();
  };
  if (permiso === null) return null;
  return (
    <section className="panel">
      <h2>Avisos en este equipo</h2>
      {permiso === "falta" && <><p>Activa los avisos para verlos aunque estés en otra pestaña o programa.</p><button type="button" className="boton" onClick={() => void activar()}><BellRing size={20} /> Activar avisos</button></>}
      {permiso === "si" && <><p><strong>Permiso activado.</strong> Haz una prueba para confirmar que los avisos aparecen.</p><button type="button" className="boton claro" onClick={() => void probar()}>Probar aviso</button></>}
      {permiso === "bloqueado" && <p><strong>Los avisos están bloqueados.</strong> Toca el candado junto a la dirección de la página, permite «Notificaciones» y recarga la página. Mientras tanto, los verás dentro de la app.</p>}
      {permiso === "no_hay" && <p>Este navegador no permite avisos del equipo. Los verás dentro de la app.</p>}
      <p className="suave"><strong>La app debe estar abierta para avisarte.</strong> Si la cierras, apagas el equipo o el celular la detiene, el aviso puede no llegar. Para no depender de la app, toca «Agregar al calendario» en cada cita. Si después cambias o cancelas la cita, cámbiala también en el calendario.</p>
    </section>
  );
}
