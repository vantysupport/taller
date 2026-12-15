/**
 * Zonas del vehículo para mostrar dónde está una pieza. Vista desde arriba, con el frente arriba.
 * En Chile el conductor va a la izquierda.
 */

export const ZONAS = [
  "motor_adelante", "motor_izquierda", "motor_centro", "motor_derecha", "motor_fondo",
  "tablero_conductor", "tablero_acompanante", "consola", "asiento_trasero", "maleta",
  "bajo_motor", "bajo_escape", "bajo_tanque", "ruedas_delanteras", "ruedas_traseras",
] as const;
export type Zona = (typeof ZONAS)[number];

export const NOMBRE_ZONA: Record<Zona, string> = {
  motor_adelante: "Vano del motor, adelante (radiador y frente)",
  motor_izquierda: "Vano del motor, lado izquierdo (conductor)",
  motor_centro: "Vano del motor, sobre el motor",
  motor_derecha: "Vano del motor, lado derecho (acompañante)",
  motor_fondo: "Vano del motor, al fondo, junto al parabrisas",
  tablero_conductor: "Bajo el tablero, lado del conductor",
  tablero_acompanante: "Bajo el tablero o guantera, lado del acompañante",
  consola: "Consola central o bajo los asientos delanteros",
  asiento_trasero: "Bajo el asiento trasero",
  maleta: "Maleta o parte trasera",
  bajo_motor: "Bajo el vehículo, debajo del motor y la caja",
  bajo_escape: "Bajo el vehículo, en la línea de escape",
  bajo_tanque: "Bajo el vehículo, en el estanque de combustible",
  ruedas_delanteras: "En las ruedas delanteras",
  ruedas_traseras: "En las ruedas traseras",
};

/** Las que se ven por debajo del vehículo: se dibujan con línea cortada. */
export const ZONAS_BAJO: readonly Zona[] = ["bajo_motor", "bajo_escape", "bajo_tanque"];

/** Acepta la clave («bajo_escape») o el nombre («Bajo el vehículo, en la línea de escape»), que es lo que elige la IA. */
export function leerZona(x: unknown): Zona | null {
  if ((ZONAS as readonly unknown[]).includes(x)) return x as Zona;
  return ZONAS.find((z) => NOMBRE_ZONA[z] === x) ?? null;
}

/** Los nombres que elige la IA: con palabras se equivoca menos que con claves. */
export const NOMBRES_ZONA_IA = ZONAS.map((z) => NOMBRE_ZONA[z]);

/** Rectángulos del dibujo, en un lienzo de 200 × 400. */
export const FORMA_ZONA: Record<Zona, { x: number; y: number; w: number; h: number }[]> = {
  motor_adelante: [{ x: 48, y: 22, w: 104, h: 26 }],
  motor_izquierda: [{ x: 40, y: 50, w: 38, h: 72 }],
  motor_centro: [{ x: 80, y: 50, w: 40, h: 72 }],
  motor_derecha: [{ x: 122, y: 50, w: 38, h: 72 }],
  motor_fondo: [{ x: 42, y: 124, w: 116, h: 20 }],
  tablero_conductor: [{ x: 42, y: 166, w: 56, h: 30 }],
  tablero_acompanante: [{ x: 102, y: 166, w: 56, h: 30 }],
  consola: [{ x: 86, y: 198, w: 28, h: 74 }],
  asiento_trasero: [{ x: 46, y: 276, w: 108, h: 36 }],
  maleta: [{ x: 48, y: 322, w: 104, h: 52 }],
  bajo_motor: [{ x: 58, y: 40, w: 84, h: 100 }],
  bajo_escape: [{ x: 92, y: 140, w: 16, h: 240 }],
  bajo_tanque: [{ x: 54, y: 276, w: 92, h: 40 }],
  ruedas_delanteras: [{ x: 14, y: 60, w: 22, h: 52 }, { x: 164, y: 60, w: 22, h: 52 }],
  ruedas_traseras: [{ x: 14, y: 290, w: 22, h: 52 }, { x: 164, y: 290, w: 22, h: 52 }],
};
