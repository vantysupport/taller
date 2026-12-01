/** Tamaño de letra. Se guarda en cada equipo, porque depende de la pantalla y de quién la usa. */
export const LETRAS = ["normal", "grande", "muy-grande"] as const;
export type Letra = (typeof LETRAS)[number];
export const NOMBRE_LETRA: Record<Letra, string> = { normal: "Normal", grande: "Grande", "muy-grande": "Muy grande" };

const CLAVE = "repar-mecanic-letra";

export function letraGuardada(): Letra {
  try {
    const guardada = localStorage.getItem(CLAVE);
    return LETRAS.find((l) => l === guardada) ?? "normal";
  } catch {
    return "normal";
  }
}

export function aplicarLetra(letra: Letra) {
  document.documentElement.dataset.letra = letra;
}

export function guardarLetra(letra: Letra) {
  aplicarLetra(letra);
  try {
    localStorage.setItem(CLAVE, letra);
  } catch {
    // Sin almacenamiento, dura hasta cerrar la página.
  }
}
