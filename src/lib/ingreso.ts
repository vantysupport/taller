import { soloDigitos } from "./texto";
import type { Ficha } from "./tipos";

/** Los pasos del ingreso escrito. */
export const PASOS = ["cliente", "vehiculo", "trabajo", "revisar"] as const;
export type PasoIngreso = (typeof PASOS)[number];
export const NOMBRE_PASO: Record<PasoIngreso, string> = { cliente: "Cliente", vehiculo: "Vehículo", trabajo: "Trabajo", revisar: "Revisar y guardar" };

type DatosPaso = Pick<Ficha, "nombre" | "telefono" | "marca" | "modelo" | "tipo">;

/** Lo obligatorio que falta en un paso. Se avisa ahí mismo, no al final. */
export function faltanEn(paso: PasoIngreso, f: DatosPaso): string[] {
  const reglas: Record<PasoIngreso, [boolean, string][]> = {
    cliente: [[Boolean(f.nombre.trim()), "nombre del cliente"], [soloDigitos(f.telefono).length >= 7, "teléfono"]],
    vehiculo: [[Boolean(f.marca.trim()), "marca"], [Boolean(f.modelo.trim()), "modelo"], [Boolean(f.tipo), "carrocería"]],
    trabajo: [],
    revisar: [],
  };
  return reglas[paso].filter(([listo]) => !listo).map(([, nombre]) => nombre);
}

/** Dónde seguir si ya hay datos: en lo primero que falte. */
export function pasoInicial(f: DatosPaso & Pick<Ficha, "motivo" | "trabajos">): PasoIngreso {
  return PASOS.find((p) => faltanEn(p, f).length > 0) ?? (f.motivo.trim() || f.trabajos.length ? "revisar" : "trabajo");
}
