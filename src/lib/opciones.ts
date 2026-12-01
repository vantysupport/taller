import { normalizar } from "./texto";

export interface Opcion {
  valor: string;
  texto: string;
}

const compacto = (t: string) => normalizar(t).replace(/[^a-z0-9]/g, "");

/** La opción que el usuario escribió completa, sin importar mayúsculas, tildes ni guiones. */
export function opcionExacta(opciones: Opcion[], escrito: string): Opcion | undefined {
  const clave = compacto(escrito);
  return clave ? opciones.find((o) => compacto(o.texto) === clave) : undefined;
}

/**
 * Ordena por parecido: coincidencia completa, inicio del texto, inicio de una palabra y, al final, cualquier parte.
 * "cx5" encuentra "CX-5", y con varias palabras deben aparecer todas.
 */
export function filtrarOpciones(opciones: Opcion[], busqueda: string): Opcion[] {
  const limpia = normalizar(busqueda).trim();
  if (!limpia) return opciones;
  const junta = compacto(limpia);
  const palabras = limpia.split(/\s+/);
  return opciones
    .flatMap((opcion, orden) => {
      const texto = normalizar(opcion.texto);
      const pegado = compacto(opcion.texto);
      const puntos =
        junta && pegado === junta
          ? 0
          : texto.startsWith(limpia) || (junta && pegado.startsWith(junta))
            ? 1
            : palabras.every((p) => texto.split(/[^a-z0-9.]+/).some((x) => x.startsWith(p)))
              ? 2
              : palabras.every((p) => texto.includes(p)) || (junta.length > 1 && pegado.includes(junta))
                ? 3
                : null;
      return puntos === null ? [] : [{ opcion, puntos, orden }];
    })
    .sort((a, b) => a.puntos - b.puntos || a.orden - b.orden)
    .map((x) => x.opcion);
}
