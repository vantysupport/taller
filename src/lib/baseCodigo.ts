import { explicarCodigo } from "./codigos";
import { codigoBase } from "./escaner";
import { textoSubtipo } from "./subtipos";

/** Lo que dice la base de códigos de la app sobre un código: se le pasa a la IA para que lo analice. */
export function baseDe(codigo: string): string {
  const info = explicarCodigo(codigoBase(codigo));
  const subtipo = textoSubtipo(codigo);
  const marca = info.generico ? "" : "Código propio del fabricante: su significado es el que da el escáner para esta marca.";
  const base = info.familia
    ? `${info.titulo ?? info.sistema}. Causas comunes: ${info.familia.causas.join("; ")}. Revisar: ${info.familia.revisar.join("; ")}.`
    : info.titulo ?? "";
  // El subtipo va primero: si no, se cortaría al final.
  return [subtipo, marca, base].filter(Boolean).join(" ").slice(0, 600);
}
