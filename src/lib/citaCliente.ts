import { enUTC, escapar, plegar } from "./citas";

/* Lo que ve el cliente en el enlace de su cita. No incluye su nombre ni su teléfono. */

export interface CitaPublica {
  enlace: string;
  fecha: string;
  motivo: string;
  estado: "pendiente" | "atendida" | "cancelada";
  /** Lo que ya respondió el cliente. */
  respuesta?: "confirmada" | "no_viene" | null;
  nombre_taller: string;
  telefono_taller: string;
  direccion: string;
}

export const ZONA = "America/Santiago";
const HORA = 3_600_000;
export const esEnlace = (t: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t);

/** «miércoles 2 de diciembre a las 10:00», en la hora de Chile aunque el servidor esté en otro lugar. */
export function fechaChile(fecha: string): string {
  const f = new Date(fecha);
  const dia = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long" }).format(f).replace(",", "");
  const hora = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(f);
  return `${dia} ${hora.startsWith("01:") ? "a la" : "a las"} ${hora}`;
}

const detalle = (c: CitaPublica) => [c.motivo && `Motivo: ${c.motivo}`, c.telefono_taller && `Teléfono del taller: ${c.telefono_taller}`].filter(Boolean).join("\n");

/** Archivo para el calendario del celular, con avisos 1 día antes y 1 hora antes. */
export function calendarioCliente(c: CitaPublica, ahora = Date.now()): string {
  const inicio = Date.parse(c.fecha);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//repar.mecanic//Cita del cliente//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${c.enlace}@repar.mecanic`, `DTSTAMP:${enUTC(ahora)}`, `DTSTART:${enUTC(inicio)}`, `DTEND:${enUTC(inicio + HORA)}`,
    // Si la cita cambia, el archivo nuevo reemplaza al anterior en el calendario.
    `SEQUENCE:${Math.floor(ahora / 1000) - 1_700_000_000}`,
    `SUMMARY:${escapar(`Cita en ${c.nombre_taller}`)}`,
    ...(detalle(c) ? [`DESCRIPTION:${escapar(detalle(c))}`] : []),
    ...(c.direccion ? [`LOCATION:${escapar(c.direccion)}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapar(`Mañana: cita en ${c.nombre_taller}`)}`, "TRIGGER:-P1D", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapar(`En 1 hora: cita en ${c.nombre_taller}`)}`, "TRIGGER:-PT1H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(plegar).join("\r\n");
}

/** Para quien usa Google Calendar. Google pone su propio aviso: no permite elegirlo desde el enlace. */
export function enlaceGoogle(c: CitaPublica): string {
  const inicio = Date.parse(c.fecha);
  const p = new URLSearchParams({ action: "TEMPLATE", text: `Cita en ${c.nombre_taller}`, dates: `${enUTC(inicio)}/${enUTC(inicio + HORA)}`, ctz: ZONA });
  if (detalle(c)) p.set("details", detalle(c));
  if (c.direccion) p.set("location", c.direccion);
  return `https://calendar.google.com/calendar/render?${p}`;
}
