/**
 * El subtipo de falla de un código: los dos caracteres después del guion («U2510-63»).
 * Es la norma SAE J2012 (Failure Type Byte): dice QUÉ tipo de falla vio el módulo.
 * El escáner suele mostrar el número sin explicarlo.
 */

const CATEGORIA: Record<string, string> = {
  "0": "Falla general",
  "1": "Falla eléctrica del circuito",
  "2": "Falla de la señal",
  "3": "Falla de señal con pulsos (frecuencia o PWM)",
  "4": "Falla interna del módulo",
  "5": "Falla de programación o configuración del módulo",
  "6": "Falla detectada por cálculo del módulo",
  "7": "Falla mecánica",
  "8": "Falla de mensajes en la red de comunicación",
  "9": "Falla del componente",
};

const SUBTIPO: Record<string, string> = {
  "00": "Sin subtipo",
  "01": "Falla eléctrica general",
  "02": "Falla general de la señal",
  "03": "Falla de la señal de frecuencia o PWM",
  "04": "Falla interna del sistema",
  "05": "Falla de programación del sistema",
  "06": "Falla detectada por el algoritmo del módulo",
  "07": "Falla mecánica",
  "08": "Falla de señal o mensaje en la red",
  "09": "Falla del componente",
  "11": "Circuito en corto a masa",
  "12": "Circuito en corto a positivo (batería)",
  "13": "Circuito abierto (cortado o desconectado)",
  "14": "Circuito en corto a masa o abierto",
  "15": "Circuito en corto a positivo o abierto",
  "16": "Voltaje del circuito bajo lo mínimo",
  "17": "Voltaje del circuito sobre lo máximo",
  "18": "Corriente del circuito bajo lo mínimo",
  "19": "Corriente del circuito sobre lo máximo",
  "1A": "Resistencia del circuito bajo lo mínimo",
  "1B": "Resistencia del circuito sobre lo máximo",
  "1C": "Voltaje del circuito fuera de rango",
  "1D": "Corriente del circuito fuera de rango",
  "1E": "Resistencia del circuito fuera de rango",
  "1F": "Circuito intermitente (falla que va y viene)",
  "21": "Señal más débil de lo mínimo",
  "22": "Señal más fuerte de lo máximo",
  "23": "Señal pegada abajo",
  "24": "Señal pegada arriba",
  "25": "Forma de la señal incorrecta",
  "26": "La señal cambia más lento de lo normal",
  "27": "La señal cambia más rápido de lo normal",
  "28": "Nivel base de la señal fuera de rango",
  "29": "Señal no válida",
  "2A": "Señal pegada en un valor",
  "2F": "Señal errática",
  "31": "No hay señal",
  "32": "Pulso bajo más corto de lo normal",
  "33": "Pulso bajo más largo de lo normal",
  "34": "Pulso alto más corto de lo normal",
  "35": "Pulso alto más largo de lo normal",
  "36": "Frecuencia muy baja",
  "37": "Frecuencia muy alta",
  "38": "Frecuencia incorrecta",
  "39": "Señal con pulsos de más o de menos",
  "41": "Error de suma de control (checksum) del módulo",
  "42": "Falla de memoria del módulo",
  "44": "Falla de memoria de datos del módulo",
  "45": "Falla de memoria de programa del módulo",
  "46": "Falla de memoria de calibración del módulo",
  "47": "Falla del procesador de vigilancia del módulo",
  "48": "Falla del software de supervisión",
  "49": "Falla electrónica interna del módulo",
  "4A": "Componente instalado no corresponde",
  "4B": "Módulo con temperatura excesiva",
  "51": "Módulo no programado",
  "52": "Módulo no activado",
  "53": "Módulo desactivado",
  "54": "Falta calibración",
  "55": "Módulo no configurado",
  "56": "Configuración no válida o incompatible",
  "57": "Software no válido o incompatible",
  "61": "Falla en el cálculo de la señal",
  "62": "Las señales comparadas no coinciden",
  "63": "Se agotó el tiempo de protección del circuito o componente",
  "64": "Señal no creíble (no cuadra con las otras)",
  "65": "Señal con muy pocos cambios",
  "66": "Señal con demasiados cambios",
  "67": "Señal incorrecta después de un evento",
  "68": "Información de evento",
  "71": "Actuador pegado",
  "72": "Actuador pegado abierto",
  "73": "Actuador pegado cerrado",
  "74": "Actuador patina",
  "75": "No llega a la posición de emergencia",
  "76": "Posición de montaje incorrecta",
  "77": "No llega a la posición ordenada",
  "78": "Alineación o ajuste incorrecto",
  "79": "Falla de la unión mecánica (varillaje)",
  "7A": "Fuga de fluido o sello dañado",
  "7B": "Nivel de fluido bajo",
  "81": "Llegan datos no válidos por la red",
  "82": "Contador de mensajes incorrecto",
  "83": "Firma o CRC del mensaje incorrecto",
  "84": "Dato de la red bajo el rango permitido",
  "85": "Dato de la red sobre el rango permitido",
  "86": "Dato de la red no válido",
  "87": "Falta un mensaje (un módulo no lo envía)",
  "88": "Red apagada (bus off)",
  "8F": "Mensajes erráticos en la red",
  "91": "Falla de parámetro",
  "92": "Funcionamiento incorrecto o bajo rendimiento",
  "93": "No funciona",
  "94": "Funciona cuando no debe",
  "95": "Armado incorrecto",
  "96": "Falla interna del componente",
  "97": "Componente o sistema bloqueado u obstruido",
  "98": "Componente o sistema con temperatura excesiva",
};

/** Qué conviene revisar según el tipo de falla. */
const PISTA: Record<string, string> = {
  "1": "Revisar el cableado y los conectores de ese circuito con multímetro: alimentación, masa y continuidad.",
  "2": "Revisar la señal con el escáner en datos en vivo o con osciloscopio, y el conector del sensor.",
  "3": "Revisar la señal con osciloscopio y el conector.",
  "4": "Revisar primero alimentación y masas del módulo; si están bien, el módulo puede estar dañado.",
  "5": "El módulo necesita programación o configuración con un equipo que lo permita.",
  "6": "El módulo lo dedujo comparando datos: revisar el componente y los sensores relacionados.",
  "7": "Revisar el componente en forma mecánica: que se mueva, que no esté trabado, sin fugas.",
  "8": "Revisar la red: alimentación y masa de los módulos que se comunican, conectores y cableado de la red.",
  "9": "Revisar el componente: su funcionamiento y su conexión.",
};

const limpio = (s: string) => s.trim().toUpperCase();

/** «U2510-63» → «63». "" si no trae subtipo. */
export function subtipoDe(codigo: string): string {
  return /^[PBCU][0-3][0-9A-F]{3}[-:]?([0-9A-F]{2})$/.exec(limpio(codigo).replace(/\s+/g, ""))?.[1] ?? "";
}

export interface InfoSubtipo {
  subtipo: string;
  categoria: string;
  /** El significado exacto, si está en la lista. */
  significado: string;
  pista: string;
}

/** Qué significa el subtipo. null si el código no lo trae o es «00». */
export function explicarSubtipo(codigo: string): InfoSubtipo | null {
  const s = subtipoDe(codigo);
  if (!s || s === "00") return null;
  const categoria = CATEGORIA[s[0]];
  if (!categoria) return null;
  return { subtipo: s, categoria, significado: SUBTIPO[s] ?? "", pista: PISTA[s[0]] ?? "" };
}

/** Una línea para la pantalla y para la IA: «-63: Se agotó el tiempo… (falla detectada por cálculo del módulo)». */
export function textoSubtipo(codigo: string): string {
  const i = explicarSubtipo(codigo);
  if (!i) return "";
  return `Subtipo -${i.subtipo}: ${i.significado || i.categoria}${i.significado ? ` (${i.categoria.toLowerCase()})` : ""}. ${i.pista}`.trim();
}
