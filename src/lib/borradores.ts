import { create } from "zustand";
import { MAX_EVENTO } from "./historial";
import type { Adjunto } from "./tipos";

/* Lo que se escribe y todavía no se guarda. Se conserva al cambiar de pantalla, hasta recargar la página. */

export interface Borrador {
  texto: string;
  /** Tal como se escribió. */
  precio: string;
  adjuntos: Adjunto[];
  /** Fecha y hora elegidas. null: las del momento de guardar. Vacío: se está escribiendo. */
  fecha: string | null;
  /** Solo para un trabajo nuevo. */
  titulo: string;
  hecho: boolean;
}

const VACIO: Borrador = { texto: "", precio: "", adjuntos: [], fecha: null, titulo: "", hecho: false };

const useBorradores = create<Record<string, Borrador>>(() => ({}));
export const useBorrador = (clave: string) => useBorradores((s) => s[clave]) ?? VACIO;

/** Siempre parte de lo último que se escribió, aunque un archivo termine de prepararse después. */
export function cambiarBorrador(clave: string, cambio: (b: Borrador) => Partial<Borrador>) {
  useBorradores.setState((s) => {
    const previo = s[clave] ?? VACIO;
    const nuevo = { ...previo, ...cambio(previo) };
    return { [clave]: { ...nuevo, texto: nuevo.texto.slice(0, MAX_EVENTO) } };
  });
}

export function limpiarBorrador(clave: string) {
  for (const a of useBorradores.getState()[clave]?.adjuntos ?? []) URL.revokeObjectURL(a.url);
  useBorradores.setState({ [clave]: VACIO });
}

export const agregarTexto = (previo: string, texto: string) => {
  const antes = previo.trim();
  return antes ? `${antes}${/[.!?]$/.test(antes) ? " " : ". "}${texto}` : texto;
};

export const claveNota = (ordenId?: string) => `nota|${ordenId ?? "taller"}`;

/** Deja un texto listo para revisar en «Anotar lo que hice», sin borrar lo que ya había. Falta elegir el vehículo y guardarlo. */
export function dejarBorrador(texto: string) {
  cambiarBorrador(claveNota(), (b) => ({ texto: agregarTexto(b.texto, texto) }));
}
