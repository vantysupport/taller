"use client";

import { Bell, BookOpenText, CalendarClock, CarFront, CircleHelp, ClipboardList, History, House, LogOut, Maximize2, Menu, Mic, Minimize2, ScanLine, Settings, Smartphone, Tag, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { enAppAndroid } from "@/lib/android";
import { aplicarLetra, letraGuardada } from "@/lib/letra";
import { abrirAsistente, cerrarAsistente, usePanel } from "@/lib/panel";
import { supabase } from "@/lib/repo";
import { vigilarResumenes } from "@/lib/resumidor";
import { consultarVozApp } from "@/lib/voz";
import { prepararSonido } from "@/lib/vozApp";
import { cargarDatos, cerrarAviso, modoDemo, olvidarSesion, useTaller } from "@/lib/store";
import { Acceso } from "./Acceso";
import { Asistente } from "./Asistente";
import { AvisosCitas } from "./AvisosCitas";
import { CABECERAS } from "./Piezas";
import { AvisoLlamada, LlamarConVoz } from "./LlamarConVoz";

interface Seccion {
  ruta: string;
  nombre: string;
  ayuda: string;
  Icono: LucideIcon;
  /** Otras pantallas que pertenecen a esta sección. */
  incluye?: string[];
  /** Color del ícono en «Más». */
  tono?: "verde" | "ambar" | "violeta" | "gris";
}

const INICIO: Seccion = { ruta: "/", nombre: "Inicio", ayuda: "", Icono: House, incluye: ["/nueva", "/anotar"] };
const VEHICULOS: Seccion = { ruta: "/vehiculos", nombre: "Vehículos", ayuda: "", Icono: CarFront, incluye: ["/orden", "/vehiculo"] };
const HISTORIAL: Seccion = { ruta: "/historial", nombre: "Historial", ayuda: "", Icono: History };

/** En el computador también están en el menú. En el celular, dentro de «Más». */
const FRECUENTES: Seccion[] = [
  { ruta: "/citas", nombre: "Citas", ayuda: "Agenda visitas y recibe avisos", Icono: CalendarClock, tono: "violeta" },
  { ruta: "/cobros", nombre: "Cobros y gastos", ayuda: "Lo que entra, lo que sale, lo que te queda y lo que te deben", Icono: Wallet, tono: "verde" },
  { ruta: "/precios", nombre: "Precios", ayuda: "Cuánto has cobrado por cada trabajo", Icono: Tag, tono: "ambar" },
  { ruta: "/clientes", nombre: "Clientes", ayuda: "Nombres, teléfonos y sus vehículos", Icono: Users },
  { ruta: "/guias", nombre: "Guías", ayuda: "Tus apuntes de cómo hacer cada reparación", Icono: BookOpenText, tono: "violeta" },
  { ruta: "/escaner", nombre: "Escáner y códigos", ayuda: "Analiza el informe del escáner y busca qué significa cada código", Icono: ScanLine, tono: "violeta", incluye: ["/codigos"] },
];
/** Siempre dentro de «Más». */
const RESTO: Seccion[] = [
  { ruta: "/android", nombre: "App de Android", ayuda: "Instálala en la tablet para mandar informes con «Compartir»", Icono: Smartphone, tono: "verde" },
  { ruta: "/ordenes", nombre: "Todas las órdenes", ayuda: "Busca por etapa o por número", Icono: ClipboardList },
  { ruta: "/ayuda", nombre: "Cómo se usa", ayuda: "Instrucciones paso a paso", Icono: CircleHelp, tono: "gris" },
  { ruta: "/ajustes", nombre: "Ajustes", ayuda: "Letra, voz y datos del taller", Icono: Settings, tono: "gris" },
];
export const OTRAS = [...FRECUENTES, ...RESTO];
const MAS: Seccion = { ruta: "/mas", nombre: "Más", ayuda: "", Icono: Menu };
const rutas = (s: Seccion[]) => s.map((x) => x.ruta);

/** El título de cada pantalla para la barra de arriba. */
const TITULOS: Record<string, string> = {
  "/": "Panel principal", "/orden": "Ficha del vehículo", "/vehiculo": "Ficha del vehículo", "/nueva": "Nuevo ingreso", "/anotar": "Anotar trabajo",
  "/cita": "Cita", "/codigos": "Escáner y códigos",
  ...Object.fromEntries([VEHICULOS, HISTORIAL, ...OTRAS, MAS].map((s) => [s.ruta, s.nombre])),
};

/** Barra de arriba (en el computador): dónde estoy, los avisos y pantalla completa. */
function BarraPagina({ ruta, avisos, abiertos, alAvisos }: { ruta: string; avisos: number; abiertos: boolean; alAvisos: () => void }) {
  const taller = useTaller((s) => s.perfil.nombre_taller);
  const [completa, setCompleta] = useState(false);
  useEffect(() => {
    const cambio = () => setCompleta(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", cambio);
    return () => document.removeEventListener("fullscreenchange", cambio);
  }, []);
  const titulo = TITULOS[ruta] ?? "repar.mecanic";
  return (
    <header className="barra-pagina">
      <div className="barra-pagina-texto">
        <p className="barra-pagina-titulo">{titulo}</p>
        <p className="barra-pagina-sub">{taller || "repar.mecanic"} · {CABECERAS[ruta]?.detalle ?? "Gestión del taller"}</p>
      </div>
      <div className="barra-pagina-acciones">
        <button
          type="button" className="barra-boton" aria-label={completa ? "Salir de pantalla completa" : "Pantalla completa"} title={completa ? "Salir de pantalla completa" : "Pantalla completa"}
          onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.().catch(() => undefined))}
        >
          {completa ? <Minimize2 size={20} aria-hidden="true" /> : <Maximize2 size={20} aria-hidden="true" />}
        </button>
        {ruta !== "/" && (
          <button type="button" className={`barra-boton campana${avisos ? " con-avisos" : ""}`} aria-expanded={abiertos} aria-label={avisos ? `Avisos: ${avisos}` : "Sin avisos"} title="Avisos" onClick={alAvisos}>
            <Bell size={20} aria-hidden="true" />
            {avisos > 0 && <span className="campana-numero">{avisos}</span>}
          </button>
        )}
      </div>
    </header>
  );
}

export function Marco({ children }: { children: ReactNode }) {
  const ruta = usePathname();
  const sesion = useTaller((s) => s.sesion);
  const errorCarga = useTaller((s) => s.errorCarga);
  const avisos = useTaller((s) => s.avisos);
  const [recuperando, setRecuperando] = useState(false);
  const asistente = usePanel((s) => s.abierto);
  const correo = useTaller((s) => s.correo);
  const taller = useTaller((s) => s.perfil.nombre_taller);
  const [nAvisos, setNAvisos] = useState(0);
  const [verAvisos, setVerAvisos] = useState(false);
  // Al cambiar de pantalla, el panel de avisos se cierra.
  useEffect(() => setVerAvisos(false), [ruta]);

  useEffect(() => aplicarLetra(letraGuardada()), []);
  useEffect(() => vigilarResumenes(), []);
  // Para recibir los informes con «Compartir → repar.mecanic» y mostrar los avisos de las citas.
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/avisos.js").catch(() => undefined);
    // Recuerda si se abrió desde la app de Android (solo se sabe al entrar).
    enAppAndroid();
  }, []);
  useEffect(() => {
    void consultarVozApp();
    return prepararSonido();
  }, []);

  useEffect(() => {
    if (!supabase) {
      void cargarDatos(null);
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      if (evento === "PASSWORD_RECOVERY") setRecuperando(true);
      // Supabase pide no consultar la base dentro de este aviso.
      setTimeout(() => {
        if (s) void cargarDatos(s.user.id, s.user.email ?? null);
        else olvidarSesion();
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (recuperando || sesion === "sin_sesion") {
    return <Acceso recuperando={recuperando} alTerminar={() => setRecuperando(false)} />;
  }

  const enlace = ({ ruta: r, nombre, Icono, incluye = [] }: Seccion) => (
    <Link key={r} href={r} aria-current={ruta === r || incluye.includes(ruta) ? "page" : undefined}>
      <Icono size={26} aria-hidden="true" /><span>{nombre}</span>
    </Link>
  );
  const listo = sesion === "lista";

  return (
    <div className={`marco ${asistente ? "con-asistente" : ""}`}>
      <a className="saltar" href="#contenido">Ir al contenido</a>

      <div className="barra-superior">
        <Link href="/" aria-label="Ir al inicio">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="repar.mecanic" width={960} height={556} />
        </Link>
        <AvisoLlamada />
        <Link href="/ayuda" aria-current={ruta === "/ayuda" ? "page" : undefined}><CircleHelp size={22} aria-hidden="true" /> Ayuda</Link>
      </div>

      <nav className="menu" aria-label="Principal">
        <Link href="/" className="menu-taller">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icono-192.png" alt="" width={192} height={192} />
          <span>
            <strong>{taller || "repar.mecanic"}</strong>
            <span className="menu-rol"><Wrench size={12} aria-hidden="true" /> Taller mecánico</span>
          </span>
        </Link>
        {listo && (
          <button type="button" className="menu-hablar" onClick={abrirAsistente}><span><Mic size={26} aria-hidden="true" /></span><span>Hablar</span></button>
        )}
        <AvisoLlamada />
        <div className="menu-enlaces">
          <p className="menu-grupo">Taller</p>
          {[INICIO, VEHICULOS, HISTORIAL, ...FRECUENTES.filter((s) => ["/citas", "/clientes"].includes(s.ruta))].map(enlace)}
          <p className="menu-grupo">Dinero</p>
          {FRECUENTES.filter((s) => ["/cobros", "/precios"].includes(s.ruta)).map(enlace)}
          <p className="menu-grupo">Diagnóstico</p>
          {FRECUENTES.filter((s) => ["/escaner", "/guias"].includes(s.ruta)).map(enlace)}
          <p className="menu-grupo">Otros</p>
          {[{ ...MAS, incluye: rutas(RESTO) }].map(enlace)}
        </div>
        {modoDemo && <p className="menu-demo"><strong>Modo demo</strong>Los datos son de ejemplo y quedan solo en este navegador.</p>}
        <div className="menu-usuario">
          <Link href="/ajustes" className="menu-persona" aria-label="Ajustes de la cuenta">
            <span className="menu-avatar" aria-hidden="true">{(taller || correo || "R").trim().charAt(0).toUpperCase()}</span>
            <span><strong>{taller || "repar.mecanic"}</strong><small>{correo ?? (modoDemo ? "Modo demo" : "")}</small></span>
            <Settings size={18} aria-hidden="true" />
          </Link>
          {supabase && (
            <button type="button" className="menu-salir" onClick={() => void supabase!.auth.signOut({ scope: "local" })}><LogOut size={18} aria-hidden="true" /> Cerrar sesión</button>
          )}
        </div>
      </nav>

      <main id="contenido" className="contenido">
        {listo && <BarraPagina ruta={ruta} avisos={nAvisos} abiertos={verAvisos} alAvisos={() => setVerAvisos((v) => !v)} />}
        {sesion === "cargando" && <p className="cargando" role="status">Cargando el taller…</p>}
        {sesion === "error" && (
          <div className="vacio">
            <h1>No se pudieron cargar los datos</h1>
            <p>{errorCarga}</p>
            <button type="button" className="boton" onClick={() => window.location.reload()}>Reintentar</button>
          </div>
        )}
        {listo && (
          <div className={`avisos-zona${ruta === "/" ? " en-inicio" : verAvisos ? " flotante abierto" : " flotante"}`}>
            <AvisosCitas alContar={setNAvisos} />
          </div>
        )}
        {listo && children}
      </main>

      <nav className="barra-inferior" aria-label="Menú">
        {enlace(INICIO)}
        {enlace(VEHICULOS)}
        <button type="button" disabled={!listo} onClick={abrirAsistente}><span><Mic size={32} aria-hidden="true" /></span><span>Hablar</span></button>
        {enlace(HISTORIAL)}
        {enlace({ ...MAS, incluye: rutas(OTRAS) })}
      </nav>

      <Asistente abierto={asistente} alCerrar={cerrarAsistente} />
      {listo && <LlamarConVoz />}

      <div className="avisos" aria-live="assertive">
        {avisos.map((a) => (
          <div key={a.id} className={a.error ? "aviso aviso-error" : "aviso"} role={a.error ? "alert" : "status"}>
            <span>{a.texto}</span>
            {a.deshacer && <button type="button" onClick={() => { a.deshacer?.(); cerrarAviso(a.id); }}>Deshacer</button>}
            <button type="button" onClick={() => cerrarAviso(a.id)}>Cerrar</button>
          </div>
        ))}
      </div>
    </div>
  );
}
