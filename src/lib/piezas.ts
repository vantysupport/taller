import { escaparRegex, normalizar } from "./texto";

export const SISTEMAS = {
  motor: "Motor",
  transmision: "Transmisión",
  frenos: "Frenos",
  suspension: "Suspensión y dirección",
  electrico: "Eléctrico",
  refrigeracion: "Refrigeración y A/C",
  escape: "Escape",
  combustible: "Combustible",
  ruedas: "Ruedas",
  carroceria: "Carrocería",
  interior: "Cabina",
} as const;
export type Sistema = keyof typeof SISTEMAS;

type Posiciones = "unica" | "ruedas" | "delanteras" | "lados" | "ejes";

interface Concepto {
  clave: string;
  nombre: string;
  genero: "m" | "f" | "fp";
  sistema: Sistema;
  posiciones: Posiciones;
  alias: string[];
}

/** Los alias van separados por comas e incluyen términos de Chile y de otros países. */
const c = (
  clave: string,
  nombre: string,
  genero: Concepto["genero"],
  sistema: Sistema,
  posiciones: Posiciones,
  alias: string,
): Concepto => ({ clave, nombre, genero, sistema, posiciones, alias: alias.split(", ") });

const CONCEPTOS: Concepto[] = [
  c("motor", "Bloque de motor", "m", "motor", "unica", "bloque de motor, bloque del motor, motor, piston, pistones, biela, bielas, cigüeñal, anillos, metales"),
  c("culata", "Culata", "f", "motor", "unica", "culata, tapa de cilindros, empaquetadura de culata, empaque de culata, junta de culata, válvulas, árbol de levas, eje de levas, tapa de válvulas, taqués"),
  c("carter", "Cárter de aceite", "m", "motor", "unica", "cárter, cambio de aceite, aceite de motor, aceite del motor, tapón de aceite, bomba de aceite, aceite"),
  c("correa", "Correas del motor", "f", "motor", "unica", "correa de distribución, kit de distribución, cadena de distribución, faja de distribución, banda de distribución, correa de accesorios, correa de alternador, correa del alternador, correas, correa, faja, tensor, distribución"),
  c("filtro-aire", "Filtro de aire", "m", "motor", "unica", "filtro de aire, purificador, portafiltro"),
  c("filtro-aceite", "Filtro de aceite", "m", "motor", "unica", "filtro de aceite, filtro del aceite"),
  c("bujias", "Bujías e inyectores", "fp", "motor", "unica", "bujías, bujía, inyectores, inyector, bobinas, bobina de encendido, bobina, afinamiento, afinación"),
  c("admision", "Múltiple de admisión", "m", "motor", "unica", "múltiple de admisión, admisión, cuerpo de aceleración, cuerpo de mariposa"),
  c("turbo", "Turbo", "m", "motor", "unica", "turbocompresor, turbo, intercooler"),
  c("soporte-motor", "Soporte de motor", "m", "motor", "lados", "soporte de motor, soportes de motor, soporte del motor, soportes del motor, base de motor"),

  c("caja", "Caja de cambios", "f", "transmision", "unica", "caja de cambios, caja de cambio, caja de velocidades, caja automática, caja mecánica, caja manual, transmisión, caja"),
  c("embrague", "Embrague", "m", "transmision", "unica", "kit de embrague, disco de embrague, embrague, clutch, volante bimasa, volante motor"),
  c("cardan", "Eje cardán", "m", "transmision", "unica", "eje cardán, cardán, crucetas, cruceta"),
  c("diferencial", "Diferencial", "m", "transmision", "unica", "diferencial, piñón y corona, corona"),
  c("palier", "Homocinética", "f", "transmision", "delanteras", "homocinéticas, homocinética, junta homocinética, palieres, palier, semiejes, semieje, punta de eje, guardapolvo, fuelle"),

  c("pastillas", "Pastillas de freno", "fp", "frenos", "ruedas", "pastillas de frenos, pastillas de freno, pastillas, pastilla, balatas, balata, caliper, calipers, mordazas, mordaza, zapatas, frenos, freno"),
  c("disco", "Disco de freno", "m", "frenos", "ruedas", "discos de frenos, discos de freno, disco de freno, discos, disco, tambores, tambor, rotor"),
  c("bomba-freno", "Bomba de freno", "f", "frenos", "unica", "bomba de frenos, bomba de freno, cilindro maestro, líquido de frenos, líquido de freno, servofreno, abs"),
  c("freno-mano", "Freno de mano", "m", "frenos", "unica", "freno de mano, freno de estacionamiento, piola de freno"),

  c("amortiguador", "Amortiguador", "m", "suspension", "ruedas", "amortiguadores, amortiguador, resortes, resorte, espirales, espiral, paquete de resortes, ballestas, cazoletas, cazoleta, suspensión"),
  c("brazo", "Bandeja de suspensión", "f", "suspension", "delanteras", "bandeja de suspensión, bandejas de suspensión, bandejas, bandeja, brazo de suspensión, trapecio, rótulas, rótula, bujes, buje, tijera"),
  c("barra", "Barra estabilizadora", "f", "suspension", "unica", "barra estabilizadora, bieletas, bieleta, estabilizadora"),
  c("cremallera", "Cremallera de dirección", "f", "suspension", "unica", "cremallera de dirección, cremallera, caja de dirección, bomba de dirección, dirección hidráulica, dirección asistida, terminales de dirección, terminal de dirección, terminales, terminal, axiales, axial, alineamiento, alineación, dirección"),
  c("rodaje", "Rodamiento de rueda", "m", "suspension", "ruedas", "rodamientos, rodamiento, rodajes, rodaje, mazas, maza, balero, baleros"),

  c("bateria", "Batería", "f", "electrico", "unica", "batería, acumulador, bornes"),
  c("alternador", "Alternador", "m", "electrico", "unica", "alternador, generador"),
  c("arranque", "Motor de partida", "m", "electrico", "unica", "motor de partida, motor de arranque, partida, arrancador, burro de arranque"),
  c("fusibles", "Caja de fusibles", "f", "electrico", "unica", "caja de fusibles, fusibles, fusible, relés, relé, cableado"),
  c("computadora", "Computador (ECU)", "m", "electrico", "unica", "computador, computadora, ecu, escáner, módulo de control"),
  c("faro", "Foco delantero", "m", "electrico", "delanteras", "focos delanteros, foco delantero, luces delanteras, luz delantera, faros, faro, focos, foco, ópticos, óptico, neblineros, neblinero"),
  c("luz-trasera", "Foco trasero", "m", "electrico", "lados", "focos traseros, foco trasero, luces traseras, luz trasera, luces de freno, luz de freno, calavera"),

  c("radiador", "Radiador", "m", "refrigeracion", "unica", "manguera de radiador, manguera del radiador, radiador, refrigerante, anticongelante"),
  c("ventilador", "Electroventilador", "m", "refrigeracion", "unica", "electroventilador, ventilador del radiador, ventilador de radiador, ventilador"),
  c("bomba-agua", "Bomba de agua", "f", "refrigeracion", "unica", "bomba de agua, termostato"),
  c("compresor", "Compresor de A/C", "m", "refrigeracion", "unica", "compresor de aire acondicionado, compresor de aire, aire acondicionado, compresor"),

  c("multiple-escape", "Múltiple de escape", "m", "escape", "unica", "múltiple de escape, header, headers"),
  c("catalizador", "Catalizador", "m", "escape", "unica", "convertidor catalítico, catalítico, catalizador, sensor de oxígeno, sonda lambda, filtro de partículas, dpf"),
  c("silenciador", "Silenciador y tubo de escape", "m", "escape", "unica", "tubo de escape, silenciador, mofle, escape"),

  c("tanque", "Estanque de combustible", "m", "combustible", "unica", "estanque de combustible, estanque de bencina, estanque, tanque de combustible, tanque de bencina, tanque de gasolina, tanque de petróleo, tanque de diesel, tanque"),
  c("bomba-combustible", "Bomba de combustible", "f", "combustible", "unica", "bomba de combustible, bomba de bencina, bomba de gasolina, bomba de petróleo, bomba de diesel, bomba inyectora, filtro de combustible, filtro de bencina, filtro de gasolina, filtro de petróleo, filtro de diesel"),

  c("llanta", "Rueda y neumático", "f", "ruedas", "ruedas", "neumáticos, neumático, llantas, llanta, ruedas, rueda, aros, aro, balanceo, gomas"),

  c("chasis", "Base del vehículo", "f", "carroceria", "unica", "base del auto, base del vehículo, chasis, bastidor, monocasco, plataforma, largueros, larguero, piso del auto, subchasis"),
  c("capo", "Capó", "m", "carroceria", "unica", "capó, capot, cofre"),
  c("techo", "Techo", "m", "carroceria", "unica", "techo"),
  c("maletera", "Maleta o portalón", "f", "carroceria", "unica", "maleta, maletero, maletera, portalón, cajuela, baúl, compuerta"),
  c("tolva", "Caja de carga", "f", "carroceria", "unica", "pick up trasero, caja de carga, tolva, carrocería de carga, batea, cajón"),
  c("parachoques", "Parachoques", "m", "carroceria", "ejes", "parachoques, parachoque, paragolpes, defensa"),
  c("parrilla", "Parrilla", "f", "carroceria", "unica", "parrilla, máscara"),
  c("guardafango", "Tapabarro", "m", "carroceria", "ruedas", "tapabarros, tapabarro, guardafangos, guardafango, guardabarros, salpicadera"),
  c("puerta", "Puerta", "f", "carroceria", "ruedas", "puertas, puerta, chapa de puerta, alzavidrios, alzavidrio, elevador de vidrio"),
  c("parabrisas", "Parabrisas", "m", "carroceria", "unica", "parabrisas, plumillas, limpiaparabrisas"),
  c("luneta", "Luneta", "f", "carroceria", "unica", "luneta, vidrio trasero"),
  c("ventana", "Vidrio lateral", "m", "carroceria", "lados", "vidrios laterales, vidrio lateral, ventanas, ventana, vidrios, vidrio"),
  c("espejo", "Espejo", "m", "carroceria", "lados", "espejos, espejo, retrovisores, retrovisor"),

  c("volante", "Volante", "m", "interior", "unica", "volante, manubrio, bocina, claxon"),
  c("tablero", "Tablero", "m", "interior", "unica", "tablero, panel de instrumentos, velocímetro"),
  c("asiento", "Asiento", "m", "interior", "lados", "asientos, asiento, cinturones, cinturón"),
];

export interface Pieza {
  id: string;
  nombre: string;
  sistema: Sistema;
  clave: string;
  eje: "del" | "tras" | null;
  lado: "izq" | "der" | null;
}

const EJE = { del: "delanter", tras: "traser" } as const;
const LADO = { izq: "izquierd", der: "derech" } as const;
const FIN = { m: "o", f: "a", fp: "as" } as const;

const VARIANTES: Record<Posiciones, [sufijo: string, eje: Pieza["eje"], lado: Pieza["lado"]][]> = {
  unica: [["", null, null]],
  lados: [["-izq", null, "izq"], ["-der", null, "der"]],
  ejes: [["-del", "del", null], ["-tras", "tras", null]],
  delanteras: [["-di", "del", "izq"], ["-dd", "del", "der"]],
  ruedas: [["-di", "del", "izq"], ["-dd", "del", "der"], ["-ti", "tras", "izq"], ["-td", "tras", "der"]],
};

export const PIEZAS: Pieza[] = CONCEPTOS.flatMap((con) =>
  VARIANTES[con.posiciones].map(([sufijo, eje, lado]) => {
    const fin = FIN[con.genero];
    // "Foco delantero" y "Foco trasero" ya traen su eje en el nombre.
    const conEje = eje && !con.nombre.includes(EJE[eje]);
    return {
      id: con.clave + sufijo,
      nombre: [con.nombre, conEje && EJE[eje] + fin, lado && LADO[lado] + fin].filter(Boolean).join(" "),
      sistema: con.sistema,
      clave: con.clave,
      eje,
      lado,
    };
  }),
);

export const PIEZA_POR_ID = new Map(PIEZAS.map((p) => [p.id, p]));

export function nombrePieza(id: string): string {
  return PIEZA_POR_ID.get(id)?.nombre ?? id;
}

/** Nombran un sistema completo: sirven para orientar, pero no identifican una pieza. */
const GENERALES = new Set(["frenos", "freno", "suspension", "direccion", "transmision", "motor", "partida"]);

const ALIAS = CONCEPTOS.flatMap((con) => con.alias.map((alias) => ({ clave: con.clave, alias: normalizar(alias) })))
  .sort((a, b) => b.alias.length - a.alias.length)
  .map(({ clave, alias }) => ({ clave, general: GENERALES.has(alias), regex: new RegExp(`(?<![a-z0-9])${escaparRegex(alias)}(?![a-z0-9])`) }));

/** El líquido que se pierde no es la pieza mala; tampoco el testigo que avisa la falla. */
const NO_ES_PIEZA =
  /\b(?:(?:fugas?|pierde|perdida|gotea|bota|quema|consume|gasta|mancha)(?:\s+(?:de|el|la|un|poco|mucho|mucha))*\s+(?:aceite|refrigerante|anticongelante|agua|liquido de frenos?)|(?:luz|testigo)\s+(?:de |del |de la )?(?:motor|bateria|aceite|frenos?))\b/g;

/** En el modelo se dibujan solo en la parte delantera, aunque su nombre no lo diga. */
const SOLO_ADELANTE = new Set(["barra", "cremallera", "brazo", "palier"]);

/**
 * Piezas de cada concepto según la posición que diga el texto. "disco-delantero" limita el concepto a un eje
 * cuando el texto no menciona ninguno. Con `estricta` se descartan las piezas que no existen en esa posición.
 */
export function piezasDeClaves(claves: string[], texto: string, { estricta = false }: { estricta?: boolean } = {}): string[] {
  const norma = normalizar(texto);
  const del = /\b(delanter|adelante|frontal)/.test(norma);
  const tras = /\b(traser|atras|posterior)/.test(norma);
  const izq = /\b(izquierd|piloto|conductor|chofer)/.test(norma);
  const der = /\b(derech|copiloto|pasajero)/.test(norma);
  return claves.flatMap((completa) => {
    const clave = completa.replace(/-delantero$/, "");
    if (estricta && tras && !del && SOLO_ADELANTE.has(clave)) return [];
    const soloDelante = clave !== completa && del === tras;
    const todas = PIEZAS.filter((p) => p.clave === clave);
    const filtradas = todas.filter(
      (p) =>
        (soloDelante ? p.eje !== "tras" : del === tras || p.eje === null || p.eje === (del ? "del" : "tras")) &&
        (izq === der || p.lado === null || p.lado === (izq ? "izq" : "der")),
    );
    return (filtradas.length || estricta ? filtradas : todas).map((p) => p.id);
  });
}

/** Identifica las piezas nombradas en una frase, incluida su posición ("pastillas delanteras", "foco izquierdo"). */
export function piezasEnTexto(texto: string, { generales = true }: { generales?: boolean } = {}): string[] {
  let resto = normalizar(texto).replace(NO_ES_PIEZA, (tramo) => "#".repeat(tramo.length));
  const halladas: { clave: string; en: number }[] = [];
  for (const { clave, general, regex } of ALIAS) {
    const m = regex.exec(resto);
    if (!m) continue;
    if ((generales || !general) && !halladas.some((h) => h.clave === clave)) halladas.push({ clave, en: m.index });
    // Se tacha lo reconocido: "bomba de freno" no debe contar además como "freno".
    resto = resto.slice(0, m.index) + "#".repeat(m[0].length) + resto.slice(m.index + m[0].length);
  }
  return piezasDeClaves(halladas.sort((a, b) => a.en - b.en).map((h) => h.clave), texto);
}

/** Agrupa variantes: "Pastillas de freno (adelante, ×2)" en lugar de enumerarlas. */
export function resumenPiezas(ids: string[]): string {
  const grupos = new Map<string, Pieza[]>();
  for (const id of ids) {
    const pieza = PIEZA_POR_ID.get(id);
    if (pieza) grupos.set(pieza.clave, [...(grupos.get(pieza.clave) ?? []), pieza]);
  }
  return [...grupos.entries()]
    .map(([clave, piezas]) => {
      if (piezas.length === 1) return piezas[0].nombre;
      const nombre = CONCEPTOS.find((con) => con.clave === clave)!.nombre;
      const eje = piezas.every((p) => p.eje === piezas[0].eje) ? piezas[0].eje : null;
      const conEje = eje && !nombre.includes(EJE[eje]);
      return `${nombre} (${conEje ? `${eje === "del" ? "adelante" : "atrás"}, ` : ""}×${piezas.length})`;
    })
    .join(", ");
}
