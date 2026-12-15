"use client";

import { Check, LoaderCircle, Mic, Plus, Send, Sparkles, Square, Volume2, VolumeX, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Accion, Contexto, RespuestaAsistente } from "@/lib/acciones";
import { apoyoListo, consultarApoyo, entenderConIA, mirarFotoConIA, motivoSinApoyo, preguntarConIA, useApoyo } from "@/lib/apoyo";
import { escuchar, FallaEscucha, puedeEscuchar, SIN_VOZ, type FaseEscucha } from "@/lib/escuchar";
import {
  afinarModelo, afirma, carroceriasDeFicha, conPregunta, fichaIniciada, leerRespuestaConRuido, niega, omite, omitible, pareceNombre, pregunta, responde, respuestasRapidas,
  siguientePaso, termina, type Entorno, type Hecho, type Paso,
} from "@/lib/guia";
import { dejarBorrador } from "@/lib/borradores";
import { leerConsulta } from "@/lib/consultas";
import { detectarCobro } from "@/lib/cuentas";
import { convertir, convieneIA, respuestaSegura } from "@/lib/ia";
import { esReporte } from "@/lib/avance";
import { AVISO_INICIAL, leerCita, leerNombre, pideCambiarCita, pideCita, respondeCitas, resumenCita, textoAviso } from "@/lib/citas";
import { aFecha, leerCuando, textoCuando } from "@/lib/cuando";
import { leerComparacion, limpiarPregunta, pideInformacion, preguntaDeAfuera, sitioDe, VALOR_TECNICO, type Fuente } from "@/lib/fuentes";
import { detectarGasto, type GastoDudoso } from "@/lib/gastos";
import { nombreDeDato, responderConGuias, valorDeRespuesta } from "@/lib/guias";
import { GuardarDato, type PropuestaDato } from "./GuardarDato";
import { codigosPedidos, explicarCodigo, respuestaCodigo } from "@/lib/codigos";
import { destinoDe, vehiculoNombrado } from "@/lib/destino";
import { esPregunta, hablaDeUnVehiculo, interpretar, pideIngreso } from "@/lib/interprete";
import { aplicarSugerencias, describirPropuesta, proponer, type Conocidos, type Propuesta } from "@/lib/lectura";
import { leerPermiso } from "@/lib/notificaciones";
import { tomarEscucha, tomarFrase, tomarGuia, usePanel } from "@/lib/panel";
import {
  datosDeVehiculo, descripcion, leerVehiculo, marcaNombrada, nombreCandidato, patenteCorregida, patenteValida, preguntaVehiculo, reconocer, respuestasVehiculo, type Candidato,
} from "@/lib/reconocer";
import { NivelMicrofono } from "./NivelMicrofono";
import { BotonesFoto } from "./TomarFoto";
import { cargarIndice, cargarMarca } from "@/lib/sii";
import {
  agregarFotoFicha, agregarTrabajos, anotar, modoDemo, contextoPara, editarFicha, ejecutar, guardarCita, guardarFoto, leerArchivo, limpiarFicha, ordenDePantalla, usarCliente, usarVehiculo,
  useTaller,
} from "@/lib/store";
import { capitalizar, dinero, fechaCorta, miles, normalizar, placaBonita, placaLimpia, soloDigitos } from "@/lib/texto";
import { NOMBRE_METODO, NOMBRE_TIPO, type Ficha } from "@/lib/tipos";
import { callar, elegirVoz, hablar, nombreEleccion, observarVoces, useVozApp, vozPreferida } from "@/lib/voz";

const EJEMPLOS = {
  ficha: ["Cliente Juan Pérez, 9 8765 4321", "Toyota Hilux 2021", "Cambiar las pastillas"],
  orden: ["Cambiar la batería", "Ya cambié las pastillas", "Me pagó 50 mil en efectivo", "¿Cuánto debe?"],
  otra: ["¿Cuál fue el último auto recibido?", "¿Cuánto cobré hoy?", "¿Quién me debe?", "Gasté 20 mil en repuestos", "Buscar BBCL 45"],
};

interface Mensaje {
  id: number;
  mio: boolean;
  texto: string;
  ia?: boolean;
  origen?: Origen;
  /** Un dato técnico de internet que se puede guardar. */
  dato?: PropuestaDato;
}

/** De dónde salió la respuesta. Con una lista vacía, la IA respondió sin buscar. */
type Origen = "taller" | Fuente[];

type Fase = "" | FaseEscucha | "entendiendo" | "buscando" | "mirando" | "hablando" | "esperando";
const TEXTO_FASE: Record<Fase, string> = {
  "": "Tocar y hablar",
  abriendo: "Abriendo micrófono…",
  escuchando: "Escuchando… toca para terminar",
  transcribiendo: "Transcribiendo…",
  entendiendo: "Entendiendo…",
  buscando: "Buscando la respuesta…",
  mirando: "Mirando la foto…",
  hablando: "Toca para responder ya",
  esperando: "Tocar y responder",
};

const DUDA_GASTO: Record<GastoDudoso["duda"], string> = {
  varios: "Escuché más de un monto, así que no guardé nada. Dime un gasto a la vez. Por ejemplo: «gasté 20 mil en repuestos».",
  unidad: "No sé cuánto fue en total, así que no guardé nada. Dime el total. Por ejemplo: «compré 4 ampolletas por 6 mil».",
  detalle: "No sé en qué fue el gasto, así que no lo guardé. Dilo completo. Por ejemplo: «gasté 20 mil en repuestos».",
};

/** Lo que puede llegar mientras el asistente espera una respuesta. */
type Entrada = { texto: string; hablado?: boolean } | { fotos: File[] };
const MAX_FOTOS_VEZ = 3;
/** Con ruido, seguir escuchando solo anota cosas que nadie dijo y gasta la cuota. */
const MAX_FALLOS = 3;

/** Vehículo registrado con la patente escrita, si todavía no se están usando sus datos. */
function registradoDe(f: Ficha) {
  const placa = placaLimpia(f.placa);
  const { vehiculos, clientes } = useTaller.getState();
  const vehiculo = placa.length >= 5 ? vehiculos.find((v) => v.placa === placa && v.id !== f.vehiculo_id) : undefined;
  const cliente = vehiculo && clientes.find((c) => c.id === vehiculo.cliente_id);
  return vehiculo && cliente ? { vehiculo, cliente } : null;
}

/** Cliente registrado con el nombre dicho. Si hay más de uno posible, no se adivina. */
function conocidoDe(f: Ficha) {
  if (f.cliente_id || !f.nombre.trim()) return null;
  const { clientes, vehiculos } = useTaller.getState();
  const nombre = normalizar(f.nombre.trim());
  const telefono = soloDigitos(f.telefono);
  const palabras = nombre.split(/\s+/);
  const iguales = clientes.filter((c) => normalizar(c.nombre.trim()) === nombre);
  // A un cliente antiguo también se le reconoce por una parte de su nombre.
  const posibles = iguales.length || f.cliente_tipo !== "antiguo" ? iguales : clientes.filter((c) => palabras.every((p) => normalizar(c.nombre).split(/\s+/).includes(p)));
  const cliente = posibles.length === 1 ? posibles[0] : posibles.find((c) => telefono.length >= 7 && soloDigitos(c.telefono) === telefono);
  // Con otro teléfono puede ser otra persona que se llama igual.
  if (!cliente || (telefono.length >= 7 && f.cliente_tipo !== "antiguo" && soloDigitos(cliente.telefono) !== telefono)) return null;
  const suyos = vehiculos.filter((v) => v.cliente_id === cliente.id);
  // Si ya se dijo una patente o una marca, puede ser otro vehículo.
  return { cliente, vehiculo: suyos.length === 1 && !f.placa.trim() && !f.marca.trim() ? suyos[0] : null };
}

async function entornoDe(f: Ficha): Promise<Entorno> {
  const r = registradoDe(f);
  const c = conocidoDe(f);
  const modelos = f.marca ? await cargarMarca(f.marca).catch(() => []) : [];
  return {
    registrado: r && `${r.vehiculo.marca} ${r.vehiculo.modelo} de ${r.cliente.nombre}`,
    conocido: c && (c.vehiculo ? `${c.cliente.nombre}, con su ${c.vehiculo.marca} ${c.vehiculo.modelo}${c.vehiculo.placa ? `, patente ${placaBonita(c.vehiculo.placa)}` : ""}` : c.cliente.nombre),
    carrocerias: carroceriasDeFicha(f, modelos),
    fotos: useTaller.getState().fotosFicha.length,
  };
}

/** La pestaña no cuenta: cambiar de Trabajo a Historial sigue siendo el mismo vehículo. */
const lugarActual = () => `${window.location.pathname}?${new URLSearchParams(window.location.search).get("id") ?? ""}`;
const ordenActual = () => ordenDePantalla(window.location.pathname, window.location.search);
/** Solo lo que cambia una orden se guarda también como dictado. */
const CAMBIAN = new Set<Accion["tipo"]>(["agregar_trabajos", "estado_trabajos", "cambiar_estado", "cobro", "valor", "tiempo", "corregir", "diagnostico"]);

export function Asistente({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  const ruta = usePathname();
  const router = useRouter();
  const guiaPedida = usePanel((s) => s.guiaPedida);
  const escuchaPedida = usePanel((s) => s.escuchaPedida);
  const frasePedida = usePanel((s) => s.frasePedida);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [parcial, setParcial] = useState("");
  const [conVoz, setConVoz] = useState(true);
  const [hayVozLista, setHayVozLista] = useState(true);
  const [nombreDeVoz, setNombreDeVoz] = useState("");
  const vozApp = useVozApp((s) => s.disponible);
  const [disponible, setDisponible] = useState(true);
  const [texto, setTexto] = useState("");
  const [fase, setFase] = useState<Fase>("");
  const [guiando, setGuiando] = useState(false);
  const [rapidas, setRapidas] = useState<string[]>([]);
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(new Set());
  const apoyo = useApoyo();
  const conIA = apoyo.disponible === true && apoyo.activa;

  /** Se cancela al cerrar el asistente: nada pendiente se aplica después. */
  const tarea = useRef<AbortController | null>(null);
  const detenerEscucha = useRef<(() => void) | null>(null);
  /** Entrega una respuesta escrita, tocada o con foto mientras se espera. «hablar» vuelve a abrir el micrófono. */
  const entregar = useRef<((e: Entrada | "hablar") => void) | null>(null);
  /** Lo que se respondió mientras todavía sonaba la pregunta. */
  const adelantada = useRef<Entrada | null>(null);
  const vozActiva = useRef(true);
  const avisoVoz = useRef(false);
  /** Para responder una pregunta de afuera en medio del ingreso. Se define más abajo. */
  const afuera = useRef<((pedida: string, dictado: string, contexto: Contexto, signal: AbortSignal) => Promise<void>) | null>(null);
  const marcadas = useRef<ReadonlySet<string>>(new Set());
  /** La conversación ya llegó a Nuevo ingreso. Si después se sale de ahí, se detiene. */
  const enFicha = useRef(false);
  const lista = useRef<HTMLDivElement>(null);
  const contador = useRef(0);
  vozActiva.current = conVoz;
  marcadas.current = elegidas;

  useEffect(() => void consultarApoyo(), []);
  useEffect(() => usePanel.setState({ conversando: guiando }), [guiando]);
  useEffect(() => usePanel.setState({ ocupado: abierto && (fase !== "" || guiando) }), [abierto, fase, guiando]);
  useEffect(() => setDisponible(puedeEscuchar(conIA)), [conIA]);
  // Pide las voces desde el inicio para que la primera respuesta ya use la natural.
  useEffect(
    () =>
      observarVoces((voces) => {
        const voz = elegirVoz(voces, vozPreferida(), vozApp === true);
        // Mientras se consulta la voz instalada, no se dice que no hay.
        setHayVozLista(voz !== null || vozApp === null);
        setNombreDeVoz(voz ? nombreEleccion(voz) : "");
      }),
    [abierto, vozApp],
  );
  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, [mensajes, parcial, fase, propuesta, rapidas]);

  const decir = useCallback((t: string, mio: boolean, ia = false, origen?: Origen, dato?: PropuestaDato) => {
    const id = ++contador.current;
    setMensajes((m) => [...m.slice(-40), { id, mio, texto: t, ia, origen, dato }]);
  }, []);

  /** Escribe la respuesta y la lee. Si se espera, termina cuando deja de sonar. */
  const responder = useCallback(
    async (t: string, signal: AbortSignal, { ia = false, esperar = false, origen, dato }: { ia?: boolean; esperar?: boolean; origen?: Origen; dato?: PropuestaDato } = {}) => {
      if (signal.aborted) return;
      adelantada.current = null;
      decir(t, false, ia, origen, dato);
      if (!vozActiva.current) return;
      const habla = hablar(t);
      const revisar = habla.fin.then((fin) => {
        if (fin !== "fallo" || avisoVoz.current || signal.aborted) return;
        avisoVoz.current = true;
        decir("La voz no respondió. Sigo por escrito y volveré a intentarlo. Para probar otra, entra en Ajustes.", false);
      });
      if (!esperar) return;
      setFase("hablando");
      await revisar;
      // Deja que el parlante termine, para que el micrófono no capte la última palabra.
      await new Promise((r) => setTimeout(r, 300));
    },
    [decir],
  );

  /** Entiende una frase con el modo básico y, si hace falta, con la IA. Devuelve null si ya no corresponde. */
  const entenderFrase = useCallback(
    async (dictado: string, contexto: Contexto, signal: AbortSignal): Promise<{ r: RespuestaAsistente; nota: string } | null> => {
      const lugar = lugarActual();
      const local = interpretar(dictado, contexto);
      if (!convieneIA(dictado, local) || !apoyoListo("ia")) return { r: local, nota: "" };
      setFase("entendiendo");
      let r = local;
      let nota = "";
      try {
        r = convertir(await entenderConIA(dictado, contexto, signal), dictado, contexto) ?? local;
      } catch (e) {
        nota = `${motivoSinApoyo(e)} Usé el modo básico.`;
      }
      if (signal.aborted) return null;
      // Si se cambió de pantalla durante la espera, el dictado ya no corresponde a lo que se ve.
      if (lugarActual() !== lugar) {
        decir("Cambiaste de pantalla, así que no hice cambios. Repítelo aquí.", false);
        return null;
      }
      return { r, nota };
    },
    [decir],
  );

  /** El pago se separa primero y nunca lo interpreta la IA: el monto debe ser el que se dijo. */
  const entender = useCallback(
    async (dictado: string, contexto: Contexto, signal: AbortSignal): Promise<{ r: RespuestaAsistente; nota: string } | null> => {
      // Lo que se pregunta sobre el taller se responde con sus datos, sin la IA.
      const consulta = leerConsulta(dictado, useTaller.getState());
      if (consulta) return { r: { respuesta: "", acciones: [{ tipo: "consulta", consulta }], directa: true }, nota: "" };
      const cobro = contexto.orden && !esPregunta(dictado) ? detectarCobro(dictado) : null;
      if (!cobro) return entenderFrase(dictado, contexto, signal);
      const accion: Accion = { tipo: "cobro", monto: cobro.monto, metodo: cobro.metodo };
      const frase = `Cobro de ${dinero(cobro.monto, useTaller.getState().perfil)}, ${NOMBRE_METODO[cobro.metodo].toLowerCase()}.`;
      // Una o dos palabras sueltas no son otro pedido.
      if (cobro.resto.split(/\s+/).length < 3) return { r: { respuesta: frase, acciones: [accion] }, nota: "" };
      const otra = await entenderFrase(cobro.resto, contexto, signal);
      if (!otra) return null;
      const sirve = otra.r.acciones.length > 0;
      return {
        r: { respuesta: `${frase} ${sirve ? otra.r.respuesta : `Guardé esto como nota: «${cobro.resto}».`}`, acciones: [accion, ...(sirve ? otra.r.acciones : [{ tipo: "nota" as const, texto: cobro.resto }])], ia: otra.r.ia },
        nota: otra.nota,
      };
    },
    [entenderFrase],
  );

  /** Separa lo que gastó el taller. No se usa al crear un ingreso: ahí se puede contar cuánto costó el auto. */
  const entenderConGasto = useCallback(
    async (dictado: string, contexto: Contexto, ordenId: string | null, signal: AbortSignal) => {
      const gasto = esPregunta(dictado) ? null : detectarGasto(dictado);
      if (!gasto) return entender(dictado, contexto, signal);
      if ("duda" in gasto) return { r: { respuesta: DUDA_GASTO[gasto.duda], acciones: [] } as RespuestaAsistente, nota: "" };
      const s = useTaller.getState();
      // Si se nombra un vehículo, es para ese. Si hay uno abierto, solo lo que se le pone al auto: el arriendo no.
      const nombrado = destinoDe(dictado, s);
      const abierta = contexto.orden && (gasto.categoria === "repuestos" || gasto.categoria === "insumos") ? ordenId : null;
      const orden = nombrado?.orden ?? s.ordenes.find((o) => o.id === abierta);
      const v = s.vehiculos.find((x) => x.id === orden?.vehiculo_id);
      const accion: Accion = { tipo: "gasto", monto: gasto.monto, detalle: gasto.detalle, categoria: gasto.categoria, fecha: gasto.fecha, orden_id: orden?.id ?? null };
      const frase = `Gasto de ${dinero(gasto.monto, s.perfil)}${gasto.fecha ? `, del ${fechaCorta(gasto.fecha)}` : ""}: ${gasto.detalle}.${v ? ` Quedó en el ${v.marca} ${v.modelo}.` : ""}`;
      if (gasto.resto.split(/\s+/).length < 3) return { r: { respuesta: frase, acciones: [accion] } as RespuestaAsistente, nota: "" };
      const otra = await entender(gasto.resto, contexto, signal);
      if (!otra) return null;
      return { r: { ...otra.r, respuesta: `${frase} ${otra.r.respuesta}`, acciones: [accion, ...otra.r.acciones] }, nota: otra.nota };
    },
    [entender],
  );

  const oir = useCallback(
    (signal: AbortSignal) =>
      escuchar({
        signal,
        alCambiar: (f) => !signal.aborted && setFase(f),
        alParcial: setParcial,
        alEmpezar: (detener) => {
          if (!signal.aborted) detenerEscucha.current = detener;
        },
      }),
    [],
  );

  /** Espera una respuesta hablada, escrita, tocada o con foto. Tras dos silencios deja de escuchar, pero sigue esperando. */
  const esperarRespuesta = useCallback(
    async (signal: AbortSignal, microfono = true): Promise<Entrada | null> => {
      const lista = adelantada.current;
      adelantada.current = null;
      if (lista) return lista;
      let conMicro = microfono && puedeEscuchar(useApoyo.getState().disponible === true && useApoyo.getState().activa);
      let silencios = 0;
      while (!signal.aborted) {
        const escucha = new AbortController();
        let alCancelar = () => {};
        const otra = new Promise<Entrada | "hablar" | null>((resolver) => {
          entregar.current = resolver;
          alCancelar = () => resolver(null);
          signal.addEventListener("abort", alCancelar);
        });
        const hablada = oirSiSePuede(conMicro, escucha.signal);
        if (!conMicro) setFase("esperando");
        const r = await (hablada ? Promise.race([otra, hablada]) : otra);
        entregar.current = null;
        detenerEscucha.current = null;
        signal.removeEventListener("abort", alCancelar);
        escucha.abort();
        setParcial("");
        if (signal.aborted || r === null) return null;
        if (r === "hablar") {
          conMicro = true;
          silencios = 0;
        } else if (r === "silencio") {
          if (++silencios >= 2) {
            conMicro = false;
            decir("No te escucho. Cuando quieras seguir, toca el micrófono o escribe.", false);
          }
        } else if (r === "falla") conMicro = false;
        else return r;
      }
      return null;

      function oirSiSePuede(si: boolean, s: AbortSignal): Promise<Entrada | "silencio" | "falla"> | null {
        if (!si) return null;
        return oir(s).then(
          (t) => (t ? { texto: t, hablado: true } : "silencio"),
          (e: unknown) => {
            if (!s.aborted) decir(e instanceof FallaEscucha ? e.message : "No pude escuchar. Inténtalo otra vez.", false);
            return "falla";
          },
        );
      }
    },
    [decir, oir],
  );

  /** Hace una pregunta y espera un texto. Devuelve null si se canceló. */
  const preguntarTexto = useCallback(
    async (texto: string, botones: string[], signal: AbortSignal, { ia = false, siFoto = "" }): Promise<string | null> => {
      for (let previo = ""; ; previo = siFoto) {
        setRapidas(botones);
        await responder(previo + texto, signal, { ia, esperar: true });
        const r = signal.aborted ? null : await esperarRespuesta(signal);
        setRapidas([]);
        if (!r) return null;
        if ("fotos" in r) continue;
        decir(r.texto, true);
        return r.texto;
      }
    },
    [decir, esperarRespuesta, responder],
  );
  const preguntarPorFoto = useCallback(
    (texto: string, botones: string[], signal: AbortSignal) => preguntarTexto(texto, botones, signal, { ia: true, siFoto: "Primero respóndeme sobre esta foto. " }),
    [preguntarTexto],
  );

  /** Pregunta lo que falta para la cita. Nada se guarda sin un sí. */
  const agendar = useCallback(
    async (dictado: string, signal: AbortSignal) => {
      const registrados = () => useTaller.getState();
      let cita = leerCita(dictado, registrados());
      let previo = cita.rara ? "La fecha o la hora no está clara. " : "";
      // Una fecha dudosa se pregunta completa.
      if (cita.rara) cita = { ...cita, dia: null, hora: null };
      let pideMotivo = !cita.motivo;
      for (let fallos = 0; fallos < MAX_FALLOS; ) {
        const fecha = aFecha(cita.dia, cita.hora);
        if (fecha !== null && fecha <= Date.now()) {
          previo = "Esa fecha y hora ya pasaron. ";
          cita = { ...cita, dia: null, hora: null };
          continue;
        }
        const falta = !cita.nombre ? "nombre" : fecha === null ? "cuando" : pideMotivo ? "motivo" : "confirmar";
        const [pregunta, botones] = {
          nombre: ["¿A nombre de quién es la cita?", []],
          cuando: [cita.dia ? `${capitalizar(textoCuando(`${cita.dia}T12:00:00`).replace(/ a las? .*$/, ""))}, ¿a qué hora?` : cita.hora ? `A las ${cita.hora}, ¿de qué día?` : "¿Qué día y a qué hora? Por ejemplo: «mañana a las 10».", []],
          motivo: ["¿Por qué viene? Si no sabes, di «omitir».", ["Omitir"]],
          confirmar: [`${resumenCita(cita)}. ¿La guardo?`, ["Sí, guardar", "No"]],
        }[falta] as [string, string[]];
        const dicho = await preguntarTexto(previo + pregunta, botones, signal, { siFoto: "Primero terminemos la cita. " });
        if (dicho === null) return;
        previo = "";
        if (termina(dicho)) return responder("Está bien, no guardé la cita.", signal);
        if (falta === "nombre") {
          const leida = leerCita(`cita con ${leerNombre(dicho)}`, registrados());
          if (leida.nombre) cita = { ...cita, nombre: leida.nombre, cliente_id: leida.cliente_id, telefono: cita.telefono || leida.telefono };
          else {
            fallos++;
            previo = "No entendí el nombre. ";
          }
        } else if (falta === "motivo") {
          pideMotivo = false;
          if (!omite(dicho) && !niega(dicho)) cita = { ...cita, motivo: capitalizar(dicho.trim().replace(/^por\s+/i, "").replace(/[.\s]+$/, "")).slice(0, 300) };
        } else {
          if (falta === "confirmar" && (afirma(dicho) || /^\W*si\b.*\bguard/.test(normalizar(dicho))) && fecha !== null) {
            const guardada = await guardarCita({
              cliente_id: cita.cliente_id, vehiculo_id: cita.vehiculo_id, nombre: cita.nombre.slice(0, 120), telefono: cita.telefono, vehiculo: cita.vehiculo.slice(0, 160),
              motivo: cita.motivo, aviso_min: AVISO_INICIAL, fecha: new Date(fecha).toISOString(),
            });
            if (signal.aborted) return;
            if (!guardada) return responder("No se pudo guardar la cita.", signal);
            router.push(`/citas?id=${guardada.id}`);
            return responder(
              `Listo, guardé la cita. El aviso quedó para ${textoAviso(AVISO_INICIAL)}. La app debe estar abierta.${leerPermiso() === "falta" ? " Para verlo fuera de la app, toca «Activar avisos» en Citas." : ""}`,
              signal,
            );
          }
          const c = leerCuando(dicho);
          if (!c.rara && (c.dia || c.hora)) {
            cita = { ...cita, dia: c.dia ?? cita.dia, hora: c.hora ?? cita.hora };
            if (falta === "confirmar") previo = "La cambié. ";
          } else if (!c.rara && falta === "confirmar" && (niega(dicho) || /^\W*no\b/.test(normalizar(dicho)))) return responder("Está bien, no guardé la cita.", signal);
          else {
            fallos++;
            previo = falta === "confirmar" && !c.rara ? "Dime sí o no. También puedes decir otra fecha u hora. " : "No entendí la fecha o la hora. ";
          }
        }
      }
      router.push("/citas?nueva=1");
      return responder("No pude completar la cita, así que no la guardé. Escríbela en Citas.", signal);
    },
    [preguntarTexto, responder, router],
  );

  /**
   * «Parece un Toyota Hilux, ¿es correcto?». Nada se anota sin un sí o sin que la persona diga cuál es.
   * Devuelve qué decir después, o null si se canceló. `seguir` es false si pidió parar o cambió de pantalla.
   */
  const confirmarVehiculo = useCallback(
    async (candidatos: Candidato[], inicio: string, lugar: string, signal: AbortSignal): Promise<{ texto: string; seguir: boolean } | null> => {
      const marcas = (await cargarIndice().catch(() => null))?.marcas.map(([m]) => m) ?? [];
      const { anio } = useTaller.getState().ficha;
      let [actual, ...otros] = candidatos;
      let previo = inicio;
      let otro = false;
      for (let fallos = 0; fallos < MAX_FALLOS; ) {
        const dicho = await preguntarPorFoto([previo, preguntaVehiculo(actual, otro)].filter(Boolean).join(" "), respuestasVehiculo(otros), signal);
        if (dicho === null) return null;
        const marca = marcaNombrada(dicho, marcas);
        const modelos = await cargarMarca(marca ?? actual.marca).catch(() => []);
        if (signal.aborted) return null;
        if (lugarActual() !== lugar) return { texto: "Cambiaste de pantalla, así que no usé lo que vi en la foto.", seguir: false };
        const r = leerVehiculo(dicho, actual, otros, marca, modelos, anio);
        if (r.tipo === "si" || r.tipo === "otro") {
          const v = r.tipo === "otro" ? r.vehiculo : actual;
          await ejecutar([{ tipo: "completar_ficha", datos: datosDeVehiculo(v), trabajos: [] }], null, () => {});
          return { texto: `Anoté ${descripcion(v)}.`, seguir: true };
        }
        if (r.tipo === "omitir" || r.tipo === "terminar") return { texto: "Está bien, no anoté la marca ni el modelo.", seguir: r.tipo === "omitir" };
        previo = "";
        if (r.tipo === "no") {
          if (!otros.length) break;
          [actual, ...otros] = otros;
          otro = true;
        } else {
          fallos++;
          previo = "No te entendí. Dime sí, no, o la marca y el modelo.";
        }
      }
      return { texto: "Está bien, no anoté la marca ni el modelo. Después me dices cuáles son.", seguir: true };
    },
    [preguntarPorFoto],
  );

  /** Lee las fotos con la IA y pide confirmar lo que se vio. Devuelve lo que hay que decir a continuación. */
  const revisarFotos = useCallback(
    async (archivos: File[], signal: AbortSignal): Promise<string> => {
      const ordenId = ordenActual();
      const lugar = lugarActual();
      const avisos: string[] = [];
      const fotos: Blob[] = [];
      setFase("mirando");
      if (archivos.length > MAX_FOTOS_VEZ) avisos.push(`Usé solo las primeras ${MAX_FOTOS_VEZ} fotos.`);
      for (const archivo of archivos.slice(0, MAX_FOTOS_VEZ)) {
        const jpg = await leerArchivo(archivo);
        if (signal.aborted) return "";
        if (jpg && (ordenId ? await guardarFoto(ordenId, jpg) : agregarFotoFicha(jpg))) fotos.push(jpg);
      }
      if (signal.aborted) return "";
      // Sin decirlo aquí, la pregunta se repetía sin explicar por qué.
      if (!fotos.length) return [...avisos, "No pude agregar esa foto. Prueba con otra en JPG o PNG, o toma una nueva."].join(" ");
      avisos.push(fotos.length === 1 ? "Agregué la foto." : `Agregué ${fotos.length} fotos.`);
      if (!apoyoListo("foto")) return [...avisos, "La IA no está disponible para leerla ahora."].join(" ");

      for (const jpg of fotos) {
        setFase("mirando");
        let lectura;
        try {
          lectura = await mirarFotoConIA(jpg, signal);
        } catch (e) {
          if (signal.aborted) return "";
          avisos.push(`${motivoSinApoyo(e)} La foto quedó guardada, pero no pude leerla.`);
          break;
        }
        if (signal.aborted) return "";
        if (lugarActual() !== lugar) return [...avisos, "Cambiaste de pantalla, así que no usé lo que vi en la foto."].join(" ");

        if (!ordenId) {
          const { ficha, vehiculos, clientes } = useTaller.getState();
          const placa = ficha.placa.trim() ? "" : patenteValida(lectura.placa);
          const vehiculo = placa ? vehiculos.find((v) => v.placa === placa) : undefined;
          const cliente = clientes.find((c) => c.id === vehiculo?.cliente_id);
          if (vehiculo && cliente) {
            // Ya vino antes: sus datos registrados son más seguros que reconocerlo por la forma.
            const texto = `Leí la patente ${placaBonita(placa)}. Ya vino antes: ${vehiculo.marca} ${vehiculo.modelo}, de ${cliente.nombre}. ¿Es el mismo?`;
            let mismo: boolean | null = null;
            let previo = avisos.splice(0).join(" ");
            while (mismo === null) {
              const dicho = await preguntarPorFoto([previo, texto].filter(Boolean).join(" "), ["Sí, usarlos", "No"], signal);
              if (dicho === null) return "";
              mismo = afirma(dicho) ? true : niega(dicho) || termina(dicho) || /^\W*no\b/.test(normalizar(dicho)) ? false : null;
              previo = "Dime sí o no.";
            }
            if (lugarActual() !== lugar) return "Cambiaste de pantalla, así que no usé lo que vi en la foto.";
            if (mismo) {
              usarVehiculo(vehiculo, cliente);
              avisos.push("Listo, usé sus datos.");
            } else {
              // No puede haber dos vehículos con la misma patente: se leyó mal.
              lectura = { ...lectura, placa: "" };
              avisos.push("Entonces no usé esa patente.");
            }
          }
          const candidatos = await reconocer(lectura, useTaller.getState().ficha);
          if (signal.aborted) return "";
          if (candidatos.length) {
            const hecho = await confirmarVehiculo(candidatos, avisos.splice(0).join(" "), lugar, signal);
            if (!hecho) return "";
            if (!hecho.seguir) return hecho.texto;
            avisos.push(hecho.texto);
            // Ya respondió cuál es: no se le advierte que la foto decía otra cosa.
            lectura = { ...lectura, marca: "", modelo: "" };
          }
        }

        const s = useTaller.getState();
        const orden = s.ordenes.find((o) => o.id === ordenId);
        const auto = s.vehiculos.find((v) => v.id === orden?.vehiculo_id);
        const conocidos: Conocidos = ordenId ? { placa: auto?.placa, vin: auto?.vin, marca: auto?.marca, modelo: auto?.modelo } : s.ficha;
        const trabajos = (ordenId ? s.trabajos.filter((t) => t.orden_id === ordenId) : s.ficha.trabajos).map((t) => t.titulo);
        let nueva = proponer(lectura, conocidos, trabajos, !ordenId);
        if (!nueva.sugerencias.length) {
          // Si ya se reconoció el vehículo, no hace falta decir que no se vio nada más.
          const algo = !ordenId && (useTaller.getState().ficha.marca || useTaller.getState().ficha.vehiculo_id);
          if (!algo || nueva.diferencias.length) avisos.push(describirPropuesta(nueva));
          continue;
        }
        const frase = [...avisos.splice(0), describirPropuesta(nueva)].join(" ");

        setPropuesta(nueva);
        setElegidas(new Set(nueva.sugerencias.map((x) => x.id)));
        await responder(frase, signal, { ia: true, esperar: true });
        let aceptada: boolean | null = null;
        while (aceptada === null) {
          const r = await esperarRespuesta(signal);
          if (!r) {
            setPropuesta(null);
            return "";
          }
          if ("fotos" in r) {
            await responder("Primero dime si agrego lo de esta foto: sí o no.", signal, { esperar: true });
            continue;
          }
          decir(r.texto, true);
          if (afirma(r.texto)) aceptada = true;
          else if (patenteCorregida(r.texto) && nueva.sugerencias.some((x) => x.campo === "placa")) {
            const corregida = patenteCorregida(r.texto)!;
            nueva = { ...nueva, sugerencias: nueva.sugerencias.map((x) => (x.campo === "placa" ? { ...x, valor: placaBonita(corregida) } : x)) };
            setPropuesta(nueva);
            setElegidas((antes) => new Set([...antes, "placa"]));
            await responder(`Cambié la patente a ${placaBonita(corregida)}. ¿Ahora está bien?`, signal, { esperar: true });
          } else if (niega(r.texto) || termina(r.texto)) aceptada = false;
          else await responder("Dime sí o no. También puedes decir la patente correcta o marcar en pantalla solo lo que esté bien.", signal, { esperar: true });
        }
        const usar = nueva.sugerencias.filter((x) => marcadas.current.has(x.id));
        setPropuesta(null);
        if (lugarActual() !== lugar) return "Cambiaste de pantalla, así que no usé lo que vi en la foto.";
        if (!aceptada || !usar.length) {
          avisos.push("Está bien, no agregué esos datos. La foto quedó guardada.");
          continue;
        }
        const { datos, trabajos: nuevos } = aplicarSugerencias(usar);
        if (ordenId) {
          if (nuevos.length) await agregarTrabajos(ordenId, nuevos);
        } else await ejecutar([{ tipo: "completar_ficha", datos, trabajos: nuevos }], null, () => {});
        avisos.push("Listo, lo agregué.");
      }
      return avisos.join(" ");
    },
    [confirmarVehiculo, decir, esperarRespuesta, preguntarPorFoto, responder],
  );

  /** Pregunta lo que falta para crear la orden, hasta confirmarla. */
  const conversar = useCallback(
    async (signal: AbortSignal, { inicio = "", fotos = [] as File[], preguntarBorrador = true, dictada = null as Accion | null, palabras = "" } = {}) => {
      /** Las palabras exactas con datos, para dejarlas en el historial de la orden. */
      const dichos = palabras ? [palabras] : [];
      const ficha = () => useTaller.getState().ficha;
      const preguntar = async (t: string, botones: string[]) => {
        setRapidas(botones);
        await responder(t, signal, { esperar: true });
        const r = signal.aborted ? null : await esperarRespuesta(signal, fallos < MAX_FALLOS);
        setRapidas([]);
        if (r && "texto" in r) decir(r.texto, true);
        return r;
      };
      setGuiando(true);
      enFicha.current = window.location.pathname.startsWith("/nueva");
      if (!enFicha.current) router.push("/nueva");
      let previo = inicio;
      let pendientes = fotos;
      const hechos = new Set<Hecho>();
      let fallos = 0;
      try {
        if (preguntarBorrador && (fichaIniciada(ficha()) || useTaller.getState().fotosFicha.length)) {
          for (;;) {
            const r = await preguntar("Hay una orden sin guardar. ¿Sigo con esos datos?", ["Sí, seguir", "No, borrar y empezar"]);
            if (!r) return;
            if ("fotos" in r) {
              pendientes = [...pendientes, ...r.fotos];
              continue;
            }
            const norma = normalizar(r.texto);
            if (termina(r.texto)) return void (await responder("Dejé las preguntas. Lo anotado sigue en Nuevo ingreso.", signal));
            if (/^no\b.*\b(?:borra|empeza|empieza|nueva)/.test(norma) || niega(r.texto)) {
              limpiarFicha();
              break;
            }
            if (afirma(r.texto) || /^\W*si\b.*\bsegui/.test(norma)) break;
          }
        }
        if (signal.aborted) return;
        if (dictada) await ejecutar([dictada], null, () => {});

        while (!signal.aborted) {
          if (pendientes.length) {
            // La pantalla debe haber cambiado antes de mirar la foto, o parecería que el usuario se fue.
            for (let i = 0; i < 50 && !window.location.pathname.startsWith("/nueva"); i++) await new Promise((r) => setTimeout(r, 100));
            const lote = pendientes;
            pendientes = [];
            previo = [previo, await revisarFotos(lote, signal)].filter(Boolean).join(" ");
            continue;
          }
          const f = ficha();
          const entorno = await entornoDe(f);
          if (signal.aborted) return;
          const paso: Paso = siguientePaso(f, hechos, entorno);
          const r = await preguntar([previo, pregunta(paso, f, hechos, entorno)].filter(Boolean).join(" "), respuestasRapidas(paso, f, entorno));
          previo = "";
          if (!r) return;
          if ("fotos" in r) {
            pendientes = r.fotos;
            continue;
          }

          // La ficha también se puede escribir a mano mientras se espera: se usa lo más reciente.
          const actual = ficha();
          const leida = leerRespuestaConRuido(paso, r.texto, actual, entorno);
          const noEntendi = () => {
            fallos++;
            previo = fallos >= MAX_FALLOS ? "No te entendí. Toca el micrófono cuando puedas responder, o escríbelo." : "No te entendí.";
          };
          if (leida.tipo !== "nada" && leida.tipo !== "libre") fallos = 0;

          if (leida.tipo === "terminar") return void (await responder("Dejé las preguntas. Lo anotado sigue en Nuevo ingreso.", signal));
          if (leida.tipo === "repetir") continue;
          if (r.hablado && (leida.tipo === "datos" || leida.tipo === "libre" || leida.tipo === "cliente" || (leida.tipo === "nada" && paso !== "registrado" && paso !== "conocido"))) dichos.push(r.texto.trim());
          if (leida.tipo === "cliente") {
            editarFicha({ cliente_tipo: leida.valor });
            if (leida.datos) await ejecutar([{ tipo: "completar_ficha", datos: leida.datos, trabajos: leida.trabajos }], null, () => {});
            previo = leida.datos ? eco(paso, actual, ficha()) : "";
            continue;
          }
          if (leida.tipo === "omitir") {
            const dato = omitible(paso, actual);
            if (dato) hechos.add(dato);
            else previo = "Ese dato hace falta para crear la orden.";
            continue;
          }
          if (paso === "registrado") {
            const previa = registradoDe(actual);
            if (leida.tipo === "si" && previa) {
              usarVehiculo(previa.vehiculo, previa.cliente);
              previo = "Listo, usé sus datos.";
            } else if (leida.tipo === "no") {
              // No puede haber dos vehículos con la misma patente.
              editarFicha({ placa: "" });
              hechos.delete("placa");
              previo = "Entonces revisemos la patente.";
            } else noEntendi();
            continue;
          }
          if (paso === "conocido") {
            const c = conocidoDe(actual);
            if (leida.tipo === "si" && c) {
              if (c.vehiculo) usarVehiculo(c.vehiculo, c.cliente);
              else usarCliente(c.cliente);
              previo = "Listo, usé sus datos.";
            } else if (leida.tipo === "no") {
              hechos.add("conocido");
              previo = "Entonces lo anoto como otro cliente.";
            } else noEntendi();
            continue;
          }
          if (leida.tipo === "si") {
            // Solo llega aquí al confirmar, con un sí claro. Se detiene antes de cambiar de pantalla.
            if (JSON.stringify(actual) !== JSON.stringify(f)) {
              previo = "Cambiaste algo en la ficha.";
              continue;
            }
            enFicha.current = false;
            const respuesta = await ejecutar([{ tipo: "guardar_ficha" }], null, (destino) => router.push(destino));
            if (useTaller.getState().ficha === actual) {
              enFicha.current = true;
              previo = respuesta ?? "No se pudo guardar.";
              // Sin este aviso, volvería a preguntar lo mismo sin parar.
              const otra = await preguntar(`${previo} Corrígelo en la ficha y di «listo» para intentarlo otra vez.`, ["Listo"]);
              previo = "";
              if (!otra || ("texto" in otra && termina(otra.texto))) return;
              if ("fotos" in otra) pendientes = otra.fotos;
              continue;
            }
            setGuiando(false);
            const creada = useTaller.getState().ordenes.reduce((a, b) => (b.numero > a.numero ? b : a));
            if (dichos.length) void anotar(creada.id, `Dictado del ingreso: ${dichos.join(" / ")}`, "voz");
            await responder(respuesta ?? "Orden creada.", signal);
            return;
          }
          if (leida.tipo === "no") {
            if (paso === "trabajos") {
              hechos.add("trabajos");
              continue;
            }
            const cambio = await preguntar("¿Qué corrijo? Por ejemplo: «el teléfono es 9 1234 5678». También puedes hacerlo en la ficha y decir «listo».", ["Listo"]);
            if (!cambio) return;
            if ("fotos" in cambio) {
              pendientes = cambio.fotos;
              continue;
            }
            if (termina(cambio.texto)) return void (await responder("Dejé las preguntas. Lo anotado sigue en Nuevo ingreso.", signal));
            if (cambio.hablado) dichos.push(cambio.texto.trim());
            if (normalizar(cambio.texto).replace(/[^a-z]/g, "") !== "listo") previo = await anotarLibre(cambio.texto, true);
            continue;
          }
          if (leida.tipo === "libre") {
            previo = await anotarLibre(r.texto, paso === "confirmar");
            continue;
          }
          if (leida.tipo === "datos") {
            const marca = leida.datos.marca ?? actual.marca;
            const datos = paso === "vehiculo" && marca ? afinarModelo({ ...leida.datos, marca }, await cargarMarca(marca).catch(() => []), r.texto) : leida.datos;
            if (signal.aborted) return;
            await ejecutar([{ tipo: "completar_ficha", datos, trabajos: leida.trabajos }], null, () => {});
            previo = eco(paso, actual, ficha());
            continue;
          }
          // Un dato del taller se responde con sus datos, y después se sigue con la pregunta.
          const consulta = leerConsulta(r.texto, useTaller.getState());
          if (consulta) {
            previo = (await ejecutar([{ tipo: "consulta", consulta }], null, () => {})) ?? "";
            fallos = 0;
            continue;
          }
          // No se entendió en el equipo: la IA lo intenta. Puede ser el dato dicho de otra forma, una pregunta o un comentario.
          if (apoyoListo("ia")) {
            // Un comentario como «uf, estoy apurado» no se presenta como el nombre del cliente.
            const comentario = paso === "cliente" && !actual.nombre.trim() && !pareceNombre(r.texto);
            const conAyuda = !esPregunta(r.texto) && !comentario && (paso === "cliente" || paso === "vehiculo" || paso === "placa" || paso === "km");
            const dictado = conAyuda ? conPregunta(paso, r.texto, actual) : r.texto;
            const contexto = contextoPara("/nueva", null);
            setFase("entendiendo");
            const salida = await entenderConIA(dictado, contexto, signal).catch(() => null);
            if (signal.aborted) return;
            const leidaIA = salida ? convertir(salida, dictado, contexto) : null;
            const encontrada = leidaIA?.acciones.find((a) => a.tipo === "completar_ficha");
            const accion = encontrada?.tipo === "completar_ficha" && encontrada.datos.nombre && !pareceNombre(encontrada.datos.nombre) ? { ...encontrada, datos: { ...encontrada.datos, nombre: null } } : encontrada;
            if (accion?.tipo === "completar_ficha" && responde(paso, accion.datos, actual)) {
              await ejecutar([accion], null, () => {});
              fallos = 0;
              previo = eco(paso, actual, ficha());
              continue;
            }
            const deTaller = leidaIA?.acciones.find((a) => a.tipo === "consulta");
            if (deTaller) {
              previo = (await ejecutar([deTaller], null, () => {})) ?? "";
              fallos = 0;
              continue;
            }
            if (leidaIA?.afuera && afuera.current) {
              // Responde y vuelve a la pregunta pendiente.
              await afuera.current(leidaIA.afuera, r.texto, contexto, signal);
              if (signal.aborted) return;
              fallos = 0;
              previo = "Sigamos con el ingreso.";
              continue;
            }
            if (leidaIA?.respuesta && !leidaIA.acciones.length) {
              fallos = 0;
              previo = leidaIA.respuesta;
              continue;
            }
          }
          noEntendi();
        }
      } finally {
        // Si se canceló, puede haber otra conversación en curso: no se toca.
        if (!signal.aborted) {
          enFicha.current = false;
          setGuiando(false);
          setRapidas([]);
        }
      }

      /** `soloSeguro`: al corregir, lo que no se entiende no se anota como motivo. */
      async function anotarLibre(dictado: string, soloSeguro: boolean): Promise<string> {
        const e = await entender(dictado, contextoPara("/nueva", null), signal);
        if (!e) return "";
        fallos = e.r.dudoso ? fallos + 1 : 0;
        // También se puede preguntar algo del taller sin salir del ingreso.
        const acciones = e.r.acciones.filter((a) => a.tipo === "completar_ficha" || a.tipo === "consulta");
        if (soloSeguro && (e.r.dudoso || !acciones.length)) return "No entendí la corrección. También puedes hacerla en la ficha.";
        const dicho = await ejecutar(acciones, null, () => {});
        return [dicho ?? e.r.respuesta, e.nota].filter(Boolean).join(" ");
      }
    },
    [decir, entender, esperarRespuesta, responder, revisarFotos, router],
  );

  /** Responde con información de afuera del taller. No cambia nada en la app. */
  const responderAfuera = useCallback(
    async (pedida: string, dictado: string, contexto: Contexto, signal: AbortSignal) => {
      const s = useTaller.getState();
      // Para responder por un vehículo registrado se envían sus datos técnicos, nunca su dueño ni su patente.
      const abierta = contexto.orden && /\b(?:est[ea]|el|la) (?:auto|carro|vehiculo|camioneta|camion|furgon)\b/.test(normalizar(pedida)) ? s.ordenes.find((o) => o.id === ordenActual()) : undefined;
      const v = vehiculoNombrado(dictado, s) ?? s.vehiculos.find((x) => x.id === abierta?.vehiculo_id);
      const deEste = v ? ` Vehículo: ${[[v.marca, v.modelo, v.anio].filter(Boolean).join(" "), v.motor && `motor ${v.motor}`, v.combustible?.toLowerCase()].filter(Boolean).join(", ")}.` : "";
      const pregunta = limpiarPregunta(pedida.slice(0, 280) + deEste, s);
      if (pregunta.replace(/[^\p{L}\d]/gu, "").length < 3) return responder("Haz la pregunta sin datos personales, por favor.", signal);
      if (!apoyoListo("pregunta")) return responder("La IA no está disponible ahora, así que no puedo responder eso. Inténtalo en unos minutos.", signal);
      setFase("buscando");
      try {
        const r = await preguntarConIA(pregunta, signal);
        if (signal.aborted) return;
        const texto = respuestaSegura(r.respuesta, dictado, r.fuentes.length > 0);
        // Un torque o una capacidad con su fuente se puede guardar en la ficha del vehículo, después de revisarlo.
        const tecnico = r.fuentes.length > 0 && !!texto && VALOR_TECNICO.test(normalizar(texto)) && !/\b(?:cuesta|cuestan|precio|precios|cobra|cobran|vale|valen)\b/.test(normalizar(pedida));
        const dato: PropuestaDato | undefined = tecnico
          ? { pregunta: pedida, nombre: nombreDeDato(pedida, v ?? null), valor: valorDeRespuesta(texto), marca: v?.marca ?? "", modelo: v?.modelo ?? "", anio: v?.anio ? String(v.anio) : "", fuentes: r.fuentes }
          : undefined;
        await responder(texto || "No encontré una respuesta clara. Prueba con más detalles.", signal, { ia: true, origen: r.fuentes, dato });
      } catch (e) {
        if (!signal.aborted) await responder(`${motivoSinApoyo(e)} No pude responder eso. Inténtalo en unos minutos.`, signal);
      }
    },
    [responder],
  );
  afuera.current = responderAfuera;

  const procesar = useCallback(
    async (dictado: string, signal: AbortSignal, hablado = false) => {
      const limpio = dictado.trim();
      if (!limpio || signal.aborted) return;
      decir(limpio, true);
      const deCitas = respondeCitas(limpio, useTaller.getState());
      if (deCitas) return responder(deCitas, signal, { origen: "taller" });
      if (pideCambiarCita(limpio)) {
        router.push("/citas");
        return responder("Todavía no cambié nada. Abrí Citas: busca la cita y toca «Cambiar» o «Cancelar cita».", signal);
      }
      if (pideCita(limpio)) return agendar(limpio, signal);
      let ordenId = ordenActual();
      // «¿Qué significa P0420?»: se responde con la lista de códigos, sin la IA.
      const codigos = codigosPedidos(limpio);
      if (codigos.length) {
        router.push(`/escaner?ver=codigos&c=${encodeURIComponent(codigos.join(" "))}`);
        return responder(codigos.map((c) => respuestaCodigo(explicarCodigo(c))).join(" "), signal);
      }
      // Las guías del taller van antes que la IA: son lo que el mecánico anotó.
      const estado = useTaller.getState();
      const abierta = estado.ordenes.find((o) => o.id === ordenId);
      const deGuia = responderConGuias(limpio, estado.guias, estado.vehiculos.find((v) => v.id === abierta?.vehiculo_id) ?? null);
      if (deGuia) {
        router.push(deGuia.ruta);
        return responder(deGuia.respuesta, signal, { origen: deGuia.fuente ? [{ titulo: "Dato guardado en tu ficha", url: deGuia.fuente }] : "taller" });
      }
      let contexto = contextoPara(window.location.pathname, ordenId);
      const comparar = leerComparacion(limpio);
      if (comparar === "") return responder("Puedo comparar el precio de un trabajo. Por ejemplo: «compara lo que cobré por cambiar pastillas con internet». Si es otra cosa, pregunta primero por tu taller y después por internet.", signal);
      if (comparar) {
        // Primero los datos propios, que no se envían. Después, solo el precio de afuera.
        const propio = await ejecutar([{ tipo: "precio", consulta: comparar }], ordenId, () => {});
        if (signal.aborted) return;
        await responder(propio ?? "No encontré ese precio en tu taller.", signal, { origen: "taller", esperar: true });
        return signal.aborted ? undefined : responderAfuera(`¿Cuánto cuesta ${comparar} en un taller en Chile?`, limpio, contexto, signal);
      }
      const deAfuera = pideInformacion(limpio) ?? (preguntaDeAfuera(limpio) ? limpio : null);
      if (deAfuera) return responderAfuera(deAfuera, limpio, contexto, signal);
      let pedido = limpio;
      let donde = "";
      // Sin un vehículo abierto, se busca de cuál se habla. Si no está claro, lo dicho no se pierde ni se guarda en otro.
      const gasto = esPregunta(limpio) ? null : detectarGasto(limpio);
      const soloGasto = gasto !== null && ("duda" in gasto || gasto.resto.split(/\s+/).length < 3);
      if (contexto.pantalla === "otra" && !soloGasto && !leerConsulta(limpio, useTaller.getState()) && hablaDeUnVehiculo(limpio, interpretar(limpio, contexto))) {
        const destino = destinoDe(limpio, useTaller.getState());
        if (destino) {
          ordenId = destino.orden.id;
          contexto = contextoPara("/orden", ordenId);
          pedido = destino.pedido;
          donde = `En el ${destino.vehiculo.marca} ${destino.vehiculo.modelo} de ${destino.cliente.nombre}: `;
        } else if (esReporte(limpio)) {
          dejarBorrador(limpio);
          router.push("/anotar");
          return responder("No sé de qué vehículo es, así que todavía no lo guardé. Lo dejé escrito aquí: elige el vehículo y toca «Guardar nota»." + (gasto ? " El gasto tampoco se registró: dilo aparte." : ""), signal);
        }
      }
      const e = await entenderConGasto(pedido, contexto, ordenId, signal);
      if (!e || signal.aborted) return;
      const { r, nota } = e;
      // «Nueva orden, cliente Ana…»: se anota lo dicho y se pregunta solo lo que falta.
      const ficha = r.acciones.find((a) => a.tipo === "completar_ficha");
      if (ficha && pideIngreso(normalizar(limpio))) {
        const conDatos = ficha.trabajos.length > 0 || Object.values(ficha.datos).some(Boolean);
        return conversar(signal, conDatos ? { inicio: [r.respuesta, nota].filter(Boolean).join(" "), dictada: ficha, palabras: hablado ? limpio : "" } : {});
      }
      if (r.afuera && !r.acciones.length) return responderAfuera(r.afuera, limpio, contexto, signal);
      const respuesta = (await ejecutar(r.acciones, ordenId, (destino) => router.push(destino))) ?? r.respuesta;
      // También si se cerró el asistente: el cambio ya se hizo.
      if (hablado && ordenId && r.acciones.some((a) => CAMBIAN.has(a.tipo))) void anotar(ordenId, limpio, "voz");
      if (signal.aborted) return;
      if (donde) router.push(`/orden?id=${ordenId}&ver=trabajo`);
      const delTaller = r.acciones.some((a) => a.tipo === "consulta" || a.tipo === "precio");
      await responder(donde + respuesta, signal, { ia: r.ia, ...(delTaller ? { origen: "taller" as const } : {}) });
      if (nota) decir(nota, false);
    },
    [responderAfuera, agendar, conversar, decir, entenderConGasto, responder, router],
  );

  /** Atiende un pedido a la vez. */
  const iniciar = useCallback(async (trabajo: (signal: AbortSignal) => Promise<unknown>) => {
    if (tarea.current) return;
    const control = new AbortController();
    tarea.current = control;
    callar();
    try {
      await trabajo(control.signal);
    } finally {
      if (tarea.current === control) {
        tarea.current = null;
        detenerEscucha.current = null;
        setFase("");
      }
    }
  }, []);

  const cancelarTodo = useCallback(() => {
    tarea.current?.abort();
    tarea.current = null;
    detenerEscucha.current = null;
    entregar.current = null;
    adelantada.current = null;
    enFicha.current = false;
    setFase("");
    setParcial("");
    setGuiando(false);
    setRapidas([]);
    setPropuesta(null);
    callar();
  }, []);

  const enWindows = typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent) && !/Edg\//.test(navigator.userAgent);

  const escucharUnaVez = () =>
    iniciar(async (signal) => {
      let dictado = "";
      try {
        dictado = await oir(signal);
      } catch (e) {
        if (!signal.aborted) decir(e instanceof FallaEscucha ? e.message : "No pude escuchar. Inténtalo otra vez.", false);
        return;
      }
      if (signal.aborted) return;
      if (dictado) await procesar(dictado, signal, true);
      else decir(SIN_VOZ, false);
    });

  /** Entrega la respuesta a lo que se está preguntando. Si la pregunta sigue sonando, la corta. */
  const entregarYa = (e: Entrada): boolean => {
    if (entregar.current) entregar.current(e);
    else if (fase === "hablando") {
      adelantada.current = e;
      callar();
    } else return false;
    return true;
  };

  const recibirFotos = (fotos: File[]) => {
    if (!fotos.length) return;
    if (entregarYa({ fotos })) return;
    void iniciar(async (signal) => {
      // Fuera de una orden, la foto empieza una nueva.
      if (ordenActual()) await responder(await revisarFotos(fotos, signal), signal);
      else await conversar(signal, { fotos, preguntarBorrador: !window.location.pathname.startsWith("/nueva") });
    });
  };

  const enviarTexto = (t: string) => {
    if (!t.trim()) return;
    if (!entregarYa({ texto: t.trim() })) void iniciar((signal) => procesar(t, signal));
  };

  const tocarMicrofono = () => {
    if (fase === "escuchando") detenerEscucha.current?.();
    else if (fase === "hablando") callar();
    else if (fase === "esperando") entregar.current?.("hablar");
    else void escucharUnaVez();
  };

  useEffect(() => {
    if (!abierto) cancelarTodo();
  }, [abierto, cancelarTodo]);
  useEffect(() => cancelarTodo, [cancelarTodo]);

  useEffect(() => {
    if (!abierto || !guiaPedida) return;
    tomarGuia();
    if (guiando) return;
    cancelarTodo();
    void iniciar((signal) => conversar(signal));
  }, [abierto, guiaPedida, guiando, cancelarTodo, conversar, iniciar]);

  const escucharPedido = useRef(escucharUnaVez);
  useEffect(() => {
    escucharPedido.current = escucharUnaVez;
  });
  useEffect(() => {
    if (!abierto || !escuchaPedida) return;
    tomarEscucha();
    cancelarTodo();
    void escucharPedido.current();
  }, [abierto, escuchaPedida, cancelarTodo]);

  // Lo pedido junto con «Oye taller» se atiende como si se hubiera dicho al micrófono.
  useEffect(() => {
    if (!abierto || !frasePedida) return;
    tomarFrase();
    cancelarTodo();
    void iniciar((signal) => procesar(frasePedida, signal, true));
  }, [abierto, frasePedida, cancelarTodo, iniciar, procesar]);

  useEffect(() => {
    if (!guiando) return;
    if (ruta.startsWith("/nueva")) enFicha.current = true;
    else if (enFicha.current) {
      cancelarTodo();
      decir("Dejé las preguntas porque cambiaste de pantalla. Si no guardaste, lo anotado sigue en Nuevo ingreso.", false);
    }
  }, [ruta, guiando, cancelarTodo, decir]);

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && alCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto, alCerrar]);

  if (!abierto) return null;
  const pantalla = ruta.startsWith("/nueva") ? "ficha" : ordenActual() ? "orden" : "otra";
  const ocupado = fase === "abriendo" || fase === "transcribiendo" || fase === "entendiendo" || fase === "buscando" || fase === "mirando";
  /** Se puede escribir o enviar una foto: no hay nada en curso o se espera una respuesta. */
  const puedeResponder = fase === "" || fase === "esperando" || fase === "hablando" || ((guiando || propuesta !== null) && fase === "escuchando");
  const alternar = (id: string) =>
    setElegidas((antes) => {
      const nuevas = new Set(antes);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });

  return (
    <aside className="asistente" aria-label="Hablar con la app">
      <header>
        <h2>{guiando ? "Nuevo ingreso" : "Hablar"}</h2>
        {hayVozLista && (
          <button type="button" className="boton texto" aria-pressed={conVoz} onClick={() => { if (conVoz) callar(); setConVoz(!conVoz); }}>
            {conVoz ? <Volume2 size={24} /> : <VolumeX size={24} />} {conVoz ? "Voz: sí" : "Voz: no"}
          </button>
        )}
        <button type="button" className="boton claro" onClick={alCerrar}><X size={22} /> Cerrar</button>
      </header>

      {guiando ? (
        <button type="button" className="boton claro" onClick={() => { cancelarTodo(); decir("Dejé las preguntas. Lo anotado sigue en Nuevo ingreso.", false); }}>
          <Square size={20} /> Detener las preguntas
        </button>
      ) : (
        <button type="button" className="boton claro grande" disabled={fase !== ""} onClick={() => void iniciar((signal) => conversar(signal))}>
          <Plus size={24} /> Crear un ingreso
        </button>
      )}

      <div className="charla" ref={lista} aria-live="polite">
        {conVoz && nombreDeVoz && <p className="aviso-ia">Voz: {nombreDeVoz}.</p>}
        {conIA && <p className="aviso-ia">El audio, el texto y las fotos pueden enviarse a Groq, que usa Exa para buscar en internet. La IA puede equivocarse: revisa los datos.</p>}
        {!hayVozLista && (
          <div className="nota sin-voz">
            <p><VolumeX size={20} aria-hidden="true" /> <strong>Aquí no hay voz: respondo por escrito.</strong></p>
            {enWindows ? <a className="boton" href={`microsoft-edge:${window.location.origin}/`}><Volume2 size={20} aria-hidden="true" /> Escuchar a Lorenzo en Edge</a> : <p>Para escuchar a Lorenzo, usa Microsoft Edge.</p>}
          </div>
        )}
        {!hayVozLista && enWindows && modoDemo && <p className="aviso-ia">Lo que guardaste en este navegador no aparecerá en Edge.</p>}
        {mensajes.length === 0 && !parcial && (
          <div className="ejemplos">
            <h3>{disponible ? "Toca el botón azul y di, por ejemplo:" : "Este navegador no permite dictar. Escribe, por ejemplo:"}</h3>
            <ul className="ejemplos">{EJEMPLOS[pantalla].map((e) => <li key={e}>«{e}»</li>)}</ul>
          </div>
        )}
        {mensajes.map((m, i) => (
          <Fragment key={m.id}>
          <p className={`burbuja ${m.mio ? "mia" : i === mensajes.length - 1 ? "ultima" : ""}`}>
            {m.ia && <strong className="sello-ia"><Sparkles size={14} aria-hidden="true" /> IA</strong>}{m.texto}
            {m.origen === "taller" && <span className="origen">Fuente: datos de tu taller</span>}
            {Array.isArray(m.origen) && m.origen.length === 0 && <span className="origen">Sin fuentes: no se buscó en internet</span>}
            {Array.isArray(m.origen) && m.origen.length > 0 && (
              <span className="origen">
                {m.origen.length === 1 ? "Fuente en internet:" : "Fuentes en internet:"}
                {m.origen.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer nofollow"><strong>{sitioDe(f.url)}</strong>{f.titulo !== sitioDe(f.url) && <> {f.titulo}</>}</a>)}
              </span>
            )}
          </p>
          {m.dato && <GuardarDato propuesta={m.dato} />}
          </Fragment>
        ))}
        {parcial && <p className="burbuja mia parcial">{parcial}</p>}
        {ocupado && <p className="burbuja parcial">{TEXTO_FASE[fase]}</p>}
        {propuesta && (
          <fieldset className="propuesta">
            <legend>Visto en la foto: revisa antes de agregar</legend>
            {propuesta.sugerencias.map((s) => (
              <label key={s.id}>
                <input type="checkbox" checked={elegidas.has(s.id)} onChange={() => alternar(s.id)} />
                <span><small>{s.etiqueta}</small>{s.valor}</span>
              </label>
            ))}
            <div className="rapidas">
              <button type="button" className="boton" disabled={!puedeResponder || !elegidas.size} onClick={() => enviarTexto("Sí")}><Check size={22} /> Agregar</button>
              <button type="button" className="boton claro" disabled={!puedeResponder} onClick={() => enviarTexto("No")}>Descartar</button>
            </div>
          </fieldset>
        )}
        {rapidas.length > 0 && !propuesta && (
          <div className="rapidas">{rapidas.map((r) => <button key={r} type="button" className="boton claro" disabled={!puedeResponder} onClick={() => enviarTexto(r)}>{r}</button>)}</div>
        )}
      </div>

      <NivelMicrofono fase={fase} />
      {disponible && (
        <button type="button" className={`microfono ${fase === "escuchando" ? "activo" : ""}`} disabled={ocupado} onClick={tocarMicrofono}>
          {fase === "escuchando" ? <Square size={28} fill="currentColor" /> : ocupado ? <LoaderCircle size={32} className="girando" /> : fase === "hablando" ? <Volume2 size={32} /> : <Mic size={34} />}
          {TEXTO_FASE[fase]}
        </button>
      )}
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!puedeResponder) return;
          enviarTexto(texto);
          setTexto("");
        }}
      >
        <div className="fotos-asistente">
          <BotonesFoto multiple disabled={!puedeResponder} clase="boton claro subir foto-asistente" textoCamara="Cámara" textoGaleria="Galería" tamano={22} alElegir={recibirFotos} />
        </div>
        <input value={texto} maxLength={2000} onChange={(e) => setTexto(e.target.value)} placeholder="O escribe" aria-label="Escribir" />
        <button type="submit" className="boton" disabled={!texto.trim() || !puedeResponder} aria-label="Enviar"><Send size={24} /></button>
      </form>
    </aside>
  );
}

/** Repite lo que quedó anotado, para notar un error al escucharlo. */
function eco(paso: Paso, antes: Ficha, ahora: Ficha): string {
  const nuevos: string[] = [];
  const agregar = (clave: keyof Ficha, texto = String(ahora[clave])) => {
    if (ahora[clave] && ahora[clave] !== antes[clave]) nuevos.push(texto);
  };
  agregar("placa", placaLimpia(ahora.placa));
  agregar("nombre");
  agregar("telefono");
  agregar("marca");
  agregar("modelo");
  agregar("anio");
  if (paso === "km") agregar("km", `${miles(Number(soloDigitos(ahora.km)))} km`);
  if (paso === "carroceria" && ahora.tipo) agregar("tipo", NOMBRE_TIPO[ahora.tipo]);
  const trabajos = ahora.trabajos.length - antes.trabajos.length;
  if (trabajos > 0) nuevos.push(trabajos === 1 ? "1 trabajo" : `${trabajos} trabajos`);
  return nuevos.length ? `Anoté ${nuevos.join(", ")}.` : "Anotado.";
}
