import { create } from "zustand";

/*
 * Notificaciones del equipo. Las muestra el navegador y no usan ningún servicio externo ni pagado,
 * así que solo llegan mientras la app está abierta, aunque esté en otra pestaña.
 */

export type Permiso = "si" | "falta" | "bloqueado" | "no_hay";

export function leerPermiso(): Permiso {
  if (typeof window === "undefined" || !("Notification" in window) || !window.isSecureContext) return "no_hay";
  return Notification.permission === "granted" ? "si" : Notification.permission === "denied" ? "bloqueado" : "falta";
}

/** Empieza en «no_hay» y se lee al abrir la pantalla, para que el servidor y el navegador muestren lo mismo. */
export const usePermiso = create<{ permiso: Permiso | null }>(() => ({ permiso: null }));
export const revisarPermiso = () => usePermiso.setState({ permiso: leerPermiso() });

/** Solo se pide cuando la persona toca el botón. */
export async function pedirPermiso(): Promise<Permiso> {
  if (leerPermiso() === "falta") await Notification.requestPermission().catch(() => {});
  revisarPermiso();
  return leerPermiso();
}

const esperar = <T,>(promesa: Promise<T>, ms: number) => Promise.race([promesa, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

/** Devuelve si se pudo mostrar. Con la misma etiqueta, varias pestañas muestran un solo aviso. */
export async function notificar(titulo: string, texto: string, etiqueta: string, ruta: string): Promise<boolean> {
  if (leerPermiso() !== "si") return false;
  const opciones: NotificationOptions = { body: texto, tag: etiqueta, icon: "/icono-192.png", lang: "es-CL", requireInteraction: true, data: { ruta } };
  try {
    // En los celulares Android solo se puede así.
    if ("serviceWorker" in navigator) {
      await navigator.serviceWorker.register("/avisos.js");
      const registro = await esperar(navigator.serviceWorker.ready, 4000);
      if (registro) {
        await registro.showNotification(titulo, opciones);
        return true;
      }
    }
  } catch {
    // Se intenta de la forma simple.
  }
  try {
    const aviso = new Notification(titulo, opciones);
    aviso.onclick = () => {
      window.focus();
      aviso.close();
    };
    return true;
  } catch {
    return false;
  }
}

// --- Lo que ya se avisó en este equipo ---

const CLAVE = "repar-mecanic-citas-avisadas";
const MAXIMO = 300;
export interface Avisadas {
  /** Ya se mostró la notificación del equipo. */
  notificadas: string[];
  /** Se tocó «Entendido». */
  vistas: string[];
}
let enMemoria: Avisadas = { notificadas: [], vistas: [] };

export function leerAvisadas(): Avisadas {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Partial<Avisadas> | null;
    const lista = (v: unknown) => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : []);
    if (x) enMemoria = { notificadas: lista(x.notificadas), vistas: lista(x.vistas) };
  } catch {
    // Sin almacenamiento, se recuerda hasta cerrar la página.
  }
  return enMemoria;
}

export function marcarAvisada(tipo: keyof Avisadas, clave: string) {
  const previas = leerAvisadas();
  enMemoria = { ...previas, [tipo]: [...previas[tipo].filter((c) => c !== clave), clave].slice(-MAXIMO) };
  try {
    localStorage.setItem(CLAVE, JSON.stringify(enMemoria));
  } catch {
    // Sin almacenamiento, se recuerda hasta cerrar la página.
  }
}
