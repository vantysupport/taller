import { normalizar } from "./texto";
import type { Datos, Evento, MetodoPago, Orden, Pago, Trabajo } from "./tipos";

/* Cuánto vale cada orden, cuánto se pagó y cuánto falta. */

export const MAX_MONTO = 999_999_999;

export interface Cuenta {
  /** Incluye los precios adicionales. */
  total: number;
  /** Los precios que se pusieron en el historial. */
  adicional: number;
  pagado: number;
  /** Negativo si se pagó de más. */
  saldo: number;
  estado: "sin_valor" | "pendiente" | "abonado" | "pagado";
}

export const NOMBRE_CUENTA: Record<Cuenta["estado"], string> = {
  sin_valor: "Sin valor", pendiente: "Pendiente de pago", abonado: "Pago parcial", pagado: "Pagado",
};

/** Supabase puede entregar los montos como texto. */
const suma = (montos: (number | string | null)[]) => Math.round(montos.reduce<number>((n, m) => n + Number(m ?? 0), 0) * 100) / 100;

export const sumaTrabajos = (trabajos: Pick<Trabajo, "mano_obra" | "repuestos">[]) => suma(trabajos.flatMap((t) => [t.mano_obra, t.repuestos]));
export const sumaPagos = (pagos: Pick<Pago, "monto">[]) => suma(pagos.map((p) => p.monto));

export const sumaAdicionales = (eventos: Pick<Evento, "precio">[]) => suma(eventos.map((e) => e.precio ?? 0));

/** Usa el valor acordado o, si no hay, la suma de los trabajos. Los adicionales siempre se suman aparte. */
export function cuentaDe(orden: Pick<Orden, "valor">, trabajos: Pick<Trabajo, "mano_obra" | "repuestos">[], pagos: Pick<Pago, "monto">[], eventos: Pick<Evento, "precio">[] = []): Cuenta {
  const adicional = sumaAdicionales(eventos);
  const total = suma([orden.valor !== null && orden.valor !== undefined ? Number(orden.valor) : sumaTrabajos(trabajos), adicional]);
  const pagado = sumaPagos(pagos);
  const estado = total <= 0 ? "sin_valor" : pagado <= 0 ? "pendiente" : pagado < total ? "abonado" : "pagado";
  return { total, adicional, pagado, saldo: Math.round((total - pagado) * 100) / 100, estado };
}

/** La cuenta de una orden con todos sus datos. Las pantallas usan esta, para que siempre muestren el mismo total. */
export function cuentaDeOrden(orden: Pick<Orden, "id" | "valor">, d: Pick<Datos, "trabajos" | "pagos" | "eventos">): Cuenta {
  const suyos = <T extends { orden_id: string }>(lista: T[]) => lista.filter((x) => x.orden_id === orden.id);
  return cuentaDe(orden, suyos(d.trabajos), suyos(d.pagos), suyos(d.eventos));
}

/** Lee «50.000», «50000,50» o «$ 50.000». Devuelve null si no es un monto válido. */
export function leerMonto(texto: string): number | null {
  const limpio = texto.replace(/[$\s]/g, "");
  if (!/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$|^\d+(?:[.,]\d{1,2})?$/.test(limpio)) return null;
  const n = Number(/\.\d{3}/.test(limpio) ? limpio.replace(/\./g, "").replace(",", ".") : limpio.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= MAX_MONTO ? n : null;
}

export const CANTIDAD = String.raw`\$?\s*(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?![.,]?\d)\s*(mil\b|lucas?\b|millon(?:es)?\b)?`;
const PAGO = new RegExp(
  String.raw`(?:\b(?:ya|y|e|tambien|ademas|el cliente|la clienta|cliente|me|nos|se|registra(?:r)?|anota(?:r)?|agrega(?:r)?|un|una)\s+)*` +
    String.raw`\b(?:pago|pagaron|pagando|abono|abonaron|cobre|cobramos|cobro|cobraron|cancelo|cancelaron|transfirio|transfirieron|deposito|depositaron)\b` +
    // Lo que puede ir entre el verbo y el monto. No incluye otras frases: el número debe ser del pago.
    String.raw`(?:\s+(?:de|por|la|suma|total|un|una|abono|pago|con|en|efectivo|transferencia|tarjeta|debito|credito|el|cliente|hoy|ya|me))*\s*[:,]?\s*` +
    CANTIDAD +
    String.raw`(?:\s*(?:pesos|clp))?(?:\s*,?\s*(?:(?:en|con|por|de|a)\s+)?(?:efectivo|(?:una\s+)?transferencia|(?:la\s+)?tarjeta(?:\s+de\s+(?:debito|credito))?|debito|credito))?`,
);

export function montoDicho(numero: string, unidad = ""): number {
  return Number(numero.replace(/[.,\s]/g, "")) * (/^mil$|^luca/.test(unidad) ? 1000 : /^millon/.test(unidad) ? 1_000_000 : 1);
}

function metodoDe(norma: string): MetodoPago {
  if (/\befectivo\b/.test(norma)) return "efectivo";
  if (/\b(?:transferencia|transfir\w+|deposit\w+)\b/.test(norma)) return "transferencia";
  if (/\b(?:tarjeta|debito|credito)\b/.test(norma)) return "tarjeta";
  return "otro";
}

export interface CobroDicho {
  monto: number;
  metodo: MetodoPago;
  /** El resto de lo dictado, sin el pago. */
  resto: string;
}

/** Encuentra un pago ya recibido, como «me pagó 50 mil en efectivo». Los pagos futuros o pendientes no cuentan. */
export function detectarCobro(texto: string): CobroDicho | null {
  const original = texto.normalize("NFC");
  const norma = normalizar(original);
  const m = PAGO.exec(norma);
  if (!m) return null;
  // Solo importa la parte de la frase que habla del pago: «me pagó 50 mil y quedan 30 mil por cobrar» sí es un pago.
  const verbo = m.index + m[0].search(/\b(?:pag|abon|cobr|cancel|transfir|deposit)/);
  const antes = norma.slice(0, verbo).split(/[.,;]|\b(?:y|pero)\b/).at(-1) ?? "";
  if (/\b(?:no|nunca|sin|debe|deben|va|van|falta|faltan|quedo|tiene|por|para|si|cuando|manana)\b/.test(antes)) return null;
  if (/^[^.;]{0,20}\b(?:manana|proxim[oa])\b/.test(norma.slice(m.index + m[0].length))) return null;
  const valor = montoDicho(m[1], m[2]);
  // Un número muy chico suele ser otra cosa, como «pagó 2 cuotas».
  if (valor < 500 || valor > MAX_MONTO || /^\s*(?:cuotas?|veces|dias?|meses|km|kilometros)\b/.test(norma.slice(m.index + m[0].length))) return null;
  const resto = `${original.slice(0, m.index)} ${original.slice(m.index + m[0].length)}`
    .replace(/\s+/g, " ").replace(/^[\s,.;:]+|[\s,;:]+$/g, "").replace(/[\s,;:]+(?:y|e)?[\s,;:]*(?=[.]|$)/i, "").replace(/^(?:y|e)\s+/i, "").replace(/^[.\s]+$/, "").trim();
  return { monto: valor, metodo: metodoDe(m[0]), resto };
}

/** «El valor total es 150 mil». */
export function detectarValor(texto: string): number | null {
  const m = new RegExp(String.raw`^(?:el\s+)?(?:valor|precio|total|presupuesto)(?:\s+(?:total|acordado|final|de la orden|del trabajo))*\s*(?:es|son|de|en|seria|queda en|:)+\s*(?:de\s+)?` + CANTIDAD + String.raw`(?:\s*pesos)?[.\s]*$`).exec(normalizar(texto).trim());
  if (!m) return null;
  const valor = montoDicho(m[1], m[2]);
  return valor >= 500 && valor <= MAX_MONTO ? valor : null;
}
