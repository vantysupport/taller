import type { EstadoOrden, Orden, Trabajo } from "./tipos";

/*
 * El tiempo se cuenta solo en días del calendario, con el primero y el último. No usa horas ni minutos.
 * Parte solo, el día en que se crea el ingreso, y se detiene al marcar la orden como Terminado.
 */

/** Del lunes al miércoles son 3 días. El mismo día es 1. */
export function diasEntre(desde: string | number, hasta: string | number): number {
  // Se comparan los días y no las horas: con el cambio de hora, un día puede tener 23 o 25.
  const dia = (x: string | number) => {
    const d = new Date(x);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.max(1, Math.round((dia(hasta) - dia(desde)) / 86_400_000) + 1);
}

export const textoDias = (dias: number) => (dias === 1 ? "1 día" : `${dias} días`);

/**
 * Pasa a otro día y conserva la hora que ya tenía, que no se muestra.
 * Si en ese día queda fuera de los límites, se ajusta: solo importa el día elegido.
 */
export function momentoDelDia(dia: string, previa: string | null, desde: string | null, hasta: string | number): string {
  const hora = previa ? new Date(previa) : new Date(`${dia}T12:00`);
  const d = new Date(`${dia}T00:00`);
  d.setHours(hora.getHours(), hora.getMinutes(), hora.getSeconds(), hora.getMilliseconds());
  const mismoDia = (x: string | number) => new Date(x).toDateString() === d.toDateString();
  let momento = d.getTime();
  if (mismoDia(hasta)) momento = Math.min(momento, new Date(hasta).getTime());
  if (desde && mismoDia(desde)) momento = Math.max(momento, Date.parse(desde));
  return new Date(momento).toISOString();
}

export interface Tiempo {
  desde: string;
  /** null si todavía corre. */
  hasta: string | null;
  dias: number;
}

function entre(desde: string | null | undefined, hasta: string | null | undefined, ahora: number): Tiempo | null {
  if (!desde) return null;
  return { desde, hasta: hasta ?? null, dias: diasEntre(desde, hasta ?? ahora) };
}

type TiemposOrden = Pick<Orden, "estado" | "creado_en" | "terminado_en" | "entregado_en">;

/** Desde el ingreso hasta que se termina. null si se canceló, o si se terminó y no se sabe cuándo. */
export function tiempoEnTaller(o: TiemposOrden, ahora: number): Tiempo | null {
  if (o.estado === "recibido") return entre(o.creado_en, null, ahora);
  // Las órdenes antiguas pueden tener solo la fecha de entrega. Sin ninguna, no se inventa.
  const fin = o.terminado_en ?? o.entregado_en;
  return o.estado === "terminado" && fin ? entre(o.creado_en, fin, ahora) : null;
}

/** Solo si se sabe cuándo empezó. */
export const tiempoDeTarea = (t: Pick<Trabajo, "iniciado_en" | "hecho_en" | "estado">, ahora: number) =>
  t.estado === "pendiente" || (t.estado === "hecho" && !t.hecho_en) ? null : entre(t.iniciado_en, t.hecho_en, ahora);

/** Al terminar se guarda la fecha. Si vuelve a Recibido, los días siguen desde el ingreso. */
export function tiemposAlCambiar(o: Pick<Orden, "terminado_en">, estado: EstadoOrden, ahora: string): Partial<Pick<Orden, "terminado_en">> {
  if (estado === "terminado") return o.terminado_en ? {} : { terminado_en: ahora };
  return estado === "recibido" && o.terminado_en ? { terminado_en: null } : {};
}
