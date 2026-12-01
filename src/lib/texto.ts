/** Minúsculas y sin tildes, conservando la longitud para poder usar los índices sobre el texto original. */
export function normalizar(texto: string): string {
  let salida = "";
  for (const unidad of texto.normalize("NFC").split("")) {
    const minuscula = (unidad.normalize("NFD")[0] ?? unidad).toLowerCase();
    salida += minuscula.length === 1 ? minuscula : unidad;
  }
  return salida;
}

export function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function capitalizar(texto: string): string {
  return texto ? texto[0].toUpperCase() + texto.slice(1) : texto;
}

export function nombrePropio(texto: string): string {
  return texto
    .trim()
    .split(/\s+/)
    .map((p) => (/^(de|del|la|los|las)$/i.test(p) ? p.toLowerCase() : capitalizar(p.toLowerCase())))
    .join(" ");
}

export function soloDigitos(texto: string): string {
  return texto.replace(/\D/g, "");
}

export function placaLimpia(texto: string): string {
  return texto.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Separa letras y números para leerla mejor: "BBCL45" → "BBCL·45". */
export function placaBonita(placa: string): string {
  return placa.replace(/([A-Z])(?=\d)/, "$1·");
}

export function fechaCorta(iso: string): string {
  // Las fechas sin hora se leen como locales para que no se corran un día.
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return fecha.toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });
}

export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

export function soloHora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

/** Para los campos de fecha y hora, que usan la hora de este equipo. */
export function paraCampoFecha(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function deCampoFecha(valor: string): string | null {
  const d = new Date(valor);
  return valor && !Number.isNaN(d.getTime()) && d.getFullYear() >= 1990 ? d.toISOString() : null;
}

export function hoyISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dinero(valor: number, perfil: { moneda: string; decimales: number }): string {
  const opciones = { minimumFractionDigits: perfil.decimales, maximumFractionDigits: perfil.decimales };
  return `${perfil.moneda}${valor.toLocaleString("es-CL", opciones)}`;
}

export function miles(valor: number): string {
  return valor.toLocaleString("es-CL");
}
