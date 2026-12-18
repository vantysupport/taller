"use client";

import { useEffect, useState, type ReactNode } from "react";
import { deCampoFecha, dinero, paraCampoFecha, placaBonita } from "@/lib/texto";
import { avisar } from "@/lib/store";
import { BookOpenText, CalendarClock, CarFront, CircleHelp, ClipboardList, ClipboardPen, FilePlus2, History, LayoutGrid, Settings, Smartphone, Tag, Users, Wallet, Frown, Meh, Smile, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import type { Cuenta } from "@/lib/cuentas";
import { CALIFICACIONES, NOMBRE_CALIFICACION, NOMBRE_ESTADO, NOMBRE_TIPO_CLIENTE, type Calificacion, type EstadoOrden, type Perfil, type TipoCliente } from "@/lib/tipos";

export function Placa({ placa }: { placa: string | null }) {
  return <span className={placa ? "placa" : "placa placa-vacia"}>{placa ? placaBonita(placa) : "Sin patente"}</span>;
}

export function Estado({ estado }: { estado: EstadoOrden }) {
  return <span className={`insignia estado estado-${estado}`}>{NOMBRE_ESTADO[estado]}</span>;
}

/** Pestañas con nombre. `actual` es la que se está viendo. */
export function Pestanas<T extends string>({ nombre, opciones, actual, alElegir }: {
  nombre: string;
  opciones: readonly { valor: T; texto: string; Icono?: LucideIcon }[];
  actual: T;
  alElegir: (valor: T) => void;
}) {
  return (
    <div className="pestanas" role="group" aria-label={nombre}>
      {opciones.map(({ valor, texto, Icono }) => (
        <button key={valor} type="button" aria-pressed={valor === actual} onClick={() => alElegir(valor)}>
          {Icono && <Icono size={23} aria-hidden="true" />}<span>{texto}</span>
        </button>
      ))}
    </div>
  );
}

export function InsigniaCliente({ tipo }: { tipo: TipoCliente }) {
  return <span className={`insignia cliente-${tipo}`}>{NOMBRE_TIPO_CLIENTE[tipo]}</span>;
}

const CARITAS: Record<Calificacion, LucideIcon> = { bueno: Smile, regular: Meh, malo: Frown };

/** La carita y el color de la calificación. Nada si el cliente no está calificado. */
export function CaritaCliente({ calificacion }: { calificacion?: Calificacion | null }) {
  if (!calificacion) return null;
  const Icono = CARITAS[calificacion];
  return <span className={`insignia calificacion ${calificacion}`}><Icono aria-hidden="true" />{NOMBRE_CALIFICACION[calificacion]}</span>;
}

/** Tres botones grandes con carita. Tocar la elegida la quita. */
export function ElegirCalificacion({ valor, alCambiar }: { valor?: Calificacion | null; alCambiar: (c: Calificacion | null) => void }) {
  return (
    <fieldset className="elegir-calificacion">
      <legend>Calificación del cliente</legend>
      <div>
        {CALIFICACIONES.map(([c]) => {
          const Icono = CARITAS[c];
          const elegida = valor === c;
          return (
            <button key={c} type="button" className={`calificacion ${c}`} aria-pressed={elegida} onClick={() => alCambiar(elegida ? null : c)}>
              <Icono aria-hidden="true" />
              {c === "bueno" ? "Bueno" : c === "regular" ? "Regular" : "Malo"}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** El pago se entiende por el texto, no solo por el color. */
export function textoPago(cuenta: Cuenta, perfil: Perfil): string {
  if (cuenta.estado === "sin_valor") return cuenta.pagado > 0 ? `Pagó ${dinero(cuenta.pagado, perfil)}` : "Sin precio";
  if (cuenta.estado === "pagado") return cuenta.saldo < 0 ? `Pagado, ${dinero(-cuenta.saldo, perfil)} a favor` : "Pagado";
  return `Falta ${dinero(cuenta.saldo, perfil)}`;
}

export function EstadoPago({ cuenta, perfil }: { cuenta: Cuenta; perfil: Perfil }) {
  return <span className={`insignia pago-${cuenta.estado}`}>{textoPago(cuenta, perfil)}</span>;
}

/** Guarda al salir del campo, para no escribir en la base con cada letra. */
export function CampoTexto({ etiqueta, valor, alGuardar, multilinea = false, ...resto }: {
  etiqueta: string;
  valor: string;
  alGuardar: (v: string) => void;
  multilinea?: boolean;
  inputMode?: "numeric" | "tel" | "email";
  placeholder?: string;
}) {
  const [local, setLocal] = useState(valor);
  useEffect(() => setLocal(valor), [valor]);
  const comunes = {
    ...resto,
    value: local,
    onChange: (e: { target: { value: string } }) => setLocal(e.target.value),
    onBlur: () => local !== valor && alGuardar(local),
  };
  return (
    <label className="campo">
      <span>{etiqueta}</span>
      {multilinea ? <textarea rows={3} {...comunes} /> : <input {...comunes} />}
    </label>
  );
}

/** Fecha, con o sin hora. Guarda al salir del campo, porque al escribirla pasa por fechas a medias. */
export function CampoFecha({ etiqueta, valor, conHora = false, alGuardar }: {
  etiqueta: string;
  valor: string | null;
  conHora?: boolean;
  /** Recibe null si se dejó vacía. */
  alGuardar: (v: string | null) => void;
}) {
  const inicial = !valor ? "" : conHora ? paraCampoFecha(valor) : valor;
  const [local, setLocal] = useState(inicial);
  useEffect(() => setLocal(inicial), [inicial]);
  return (
    <label className="campo">
      <span>{etiqueta}</span>
      <input
        type={conHora ? "datetime-local" : "date"} value={local} onChange={(e) => setLocal(e.target.value)}
        onBlur={(e) => {
          if (local === inicial) return;
          // Una fecha escrita a medias se lee como vacía: no debe borrar la anterior.
          if (e.target.validity.badInput) return setLocal(inicial);
          const nueva = conHora ? deCampoFecha(local) : local || null;
          if (local && !nueva) {
            setLocal(inicial);
            return avisar("Escribe una fecha y una hora válidas", { error: true });
          }
          // Si no se acepta, vuelve la anterior. Si se guarda, el campo se actualiza solo.
          setLocal(inicial);
          alGuardar(nueva);
        }}
      />
    </label>
  );
}

/** El ícono y la línea que explica cada sección, para la cabecera de su página. */
export const CABECERAS: Record<string, { Icono: LucideIcon; detalle: string }> = {
  "/vehiculos": { Icono: CarFront, detalle: "Los vehículos que están en el taller y los que ya se entregaron." },
  "/historial": { Icono: History, detalle: "Todo lo que se ha hecho en el taller, por fecha." },
  "/citas": { Icono: CalendarClock, detalle: "Agenda de visitas, confirmaciones y recordatorios por WhatsApp." },
  "/cobros": { Icono: Wallet, detalle: "Lo que entra, lo que sale, lo que te queda y lo que te deben." },
  "/precios": { Icono: Tag, detalle: "Cuánto has cobrado por cada trabajo, para cotizar igual." },
  "/clientes": { Icono: Users, detalle: "Nombres, teléfonos y los vehículos de cada cliente." },
  "/guias": { Icono: BookOpenText, detalle: "Tus apuntes de cómo hacer cada reparación, con fotos y pasos." },
  "/ordenes": { Icono: ClipboardList, detalle: "Todas las órdenes de trabajo, por etapa o por número." },
  "/android": { Icono: Smartphone, detalle: "La app para leer el auto con el ELM327 y compartir informes." },
  "/ajustes": { Icono: Settings, detalle: "Letra, voz, datos del taller y del WhatsApp." },
  "/ayuda": { Icono: CircleHelp, detalle: "Instrucciones paso a paso de cada parte de la app." },
  "/mas": { Icono: LayoutGrid, detalle: "Todas las secciones del taller." },
  "/nueva": { Icono: FilePlus2, detalle: "Recibe un vehículo: cliente, vehículo y lo que hay que hacer." },
  "/anotar": { Icono: ClipboardPen, detalle: "Anota el trabajo que hiciste en un vehículo." },
};

export function Titulo({ children, acciones, detalle }: { children: ReactNode; acciones?: ReactNode; detalle?: ReactNode }) {
  const ruta = usePathname();
  const cabecera = CABECERAS[ruta];
  const Icono = cabecera?.Icono;
  return (
    <header className="titulo pagina-cabecera">
      {Icono && <span className="pagina-icono" aria-hidden="true"><Icono size={26} /></span>}
      <div className="pagina-texto">
        <h1>{children}</h1>
        {(detalle ?? cabecera?.detalle) && <p>{detalle ?? cabecera?.detalle}</p>}
      </div>
      {acciones && <div className="pagina-acciones">{acciones}</div>}
    </header>
  );
}
