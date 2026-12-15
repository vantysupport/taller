/*
 * Prueba de conexión directa con el escáner por Bluetooth (BLE), desde Chrome.
 * El ThinkDiag usa el «puerto serie transparente» de Microchip: un canal para escribir y otro para recibir.
 * Solo se envían preguntas que no cambian nada en el vehículo.
 */

/** Puerto serie transparente de Microchip (ISSC). */
export const SERVICIO_SERIE = "49535343-fe7d-4ae5-8fa9-9fafd205e455";
export const CANAL_RESPUESTA = "49535343-1e4d-4bd9-ba61-23c647249616";
export const CANAL_ESCRITURA = "49535343-8841-43f4-a8d4-ecbe34729bb3";

export const INFO_EQUIPO: [nombre: string, uuid: number][] = [
  ["Fabricante", 0x2a29],
  ["Modelo", 0x2a24],
  ["Número de serie", 0x2a25],
  ["Hardware", 0x2a27],
  ["Software", 0x2a28],
];

/** Solo preguntas: quién es y qué datos de motor tiene. */
export const PREGUNTAS: { texto: string; para: string }[] = [
  { texto: "ATI", para: "¿Quién eres? (un ELM327 responde su nombre y versión)" },
  { texto: "0100", para: "¿Qué datos de motor tienes? (pregunta estándar OBD2, solo lectura)" },
];

export const aBytes = (texto: string) => new TextEncoder().encode(`${texto}\r`);

export const aHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(" ");

/** Los caracteres que se pueden leer; el resto como «·». */
export const aTexto = (bytes: Uint8Array) =>
  [...bytes].map((b) => (b === 0x0d || b === 0x0a ? "⏎" : b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : "·")).join("");

export function juntar(partes: Uint8Array[]): Uint8Array {
  const total = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) {
    total.set(p, i);
    i += p.length;
  }
  return total;
}

export type Veredicto = "estandar" | "propio" | "mudo";

/**
 * Qué idioma habla el escáner según lo que respondió.
 * - estandar: responde como un ELM327 (texto «ELM327», «OK», o la respuesta OBD2 «41 00»).
 * - propio: responde, pero no en texto estándar.
 * - mudo: no respondió nada.
 */
export function veredicto(respuestas: Uint8Array[]): Veredicto {
  const todo = juntar(respuestas);
  if (!todo.length) return "mudo";
  const texto = new TextDecoder("latin1").decode(todo).toUpperCase();
  if (/ELM|STN|OBDII|OBD2|\bOK\b|41\s?00|SEARCHING|NO DATA|UNABLE TO CONNECT|\?\s*>/.test(texto)) return "estandar";
  return "propio";
}

/** Lo que se copia para enviarlo. */
export function textoResultado(info: [string, string][], registros: { pregunta: string; bytes: Uint8Array }[]): string {
  return [
    "Prueba ThinkDiag",
    ...info.map(([n, v]) => `${n}: ${v}`),
    ...registros.map((r) => `${r.pregunta} → ${r.bytes.length ? `${aHex(r.bytes)} | ${aTexto(r.bytes)}` : "(sin respuesta)"}`),
    `Resultado: ${veredicto(registros.map((r) => r.bytes))}`,
  ].join("\n");
}
