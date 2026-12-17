import { createHash } from "node:crypto";
import { claveGroq, FallaIA } from "./groq";

/*
 * Decide quién puede usar la IA, para que nadie más gaste la cuota de la clave:
 * - Con Supabase: solo quien inició sesión.
 * - Sin Supabase (modo demo): solo en este equipo y en desarrollo.
 */

const POR_MINUTO = 15;
const usos = new Map<string, number[]>();

const supabase = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return url && llave ? { url: url.replace(/\/+$/, ""), llave } : null;
};

const esLocal = (host: string) => /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);

export function iaDisponible(req: Request): boolean {
  if (!claveGroq()) return false;
  return supabase() !== null || (process.env.NODE_ENV === "development" && esLocal(req.headers.get("host") ?? ""));
}

function mismoOrigen(req: Request): boolean {
  const sitio = req.headers.get("sec-fetch-site");
  if (sitio && sitio !== "same-origin") return false;
  try {
    return new URL(req.headers.get("origin") ?? "").host === req.headers.get("host");
  } catch {
    return false;
  }
}

/** Sesiones ya comprobadas, solo para la voz. Se guarda la huella del token y no el token. */
const comprobadas = new Map<string, { id: string; hasta: number }>();
const RECORDAR_MS = 60_000;

async function usuarioReciente(req: Request): Promise<string> {
  const token = req.headers.get("authorization");
  if (!supabase() || !token) return usuario(req);
  const huella = createHash("sha256").update(token).digest("hex");
  const ahora = Date.now();
  const previa = comprobadas.get(huella);
  if (previa && previa.hasta > ahora) return previa.id;
  const id = await usuario(req);
  for (const [k, v] of comprobadas) if (v.hasta <= ahora || comprobadas.size >= 500) comprobadas.delete(k);
  comprobadas.set(huella, { id, hasta: ahora + RECORDAR_MS });
  return id;
}

async function usuario(req: Request): Promise<string> {
  const base = supabase();
  if (!base) return "local";
  const token = /^Bearer ([\w.-]{20,4096})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new FallaIA("sesion", 401);
  let r: Response;
  try {
    r = await fetch(`${base.url}/auth/v1/user`, {
      headers: { apikey: base.llave, Authorization: `Bearer ${token}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new FallaIA("servicio", 502);
  }
  if (!r.ok) throw new FallaIA("sesion", 401);
  const datos = (await r.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof datos?.id !== "string" || !datos.id) throw new FallaIA("sesion", 401);
  return datos.id;
}

/** El conteo vive en la memoria de cada servidor: frena el abuso, pero no reemplaza los límites de Groq. */
function contar(clave: string, maximo = POR_MINUTO) {
  const ahora = Date.now();
  if (usos.size > 500) for (const [k, v] of usos) if (ahora - (v.at(-1) ?? 0) > 60_000) usos.delete(k);
  const recientes = (usos.get(clave) ?? []).filter((t) => ahora - t < 60_000);
  if (recientes.length >= maximo) throw new FallaIA("limite", 429, Math.max(1, Math.ceil((recientes[0] + 60_000 - ahora) / 1000)));
  usos.set(clave, [...recientes, ahora]);
}

export async function autorizar(req: Request, servicio: "ia" | "voz" | "foto" | "resumen" | "pregunta" | "escaner") {
  if (!mismoOrigen(req)) throw new FallaIA("origen", 403);
  if (!claveGroq()) throw new FallaIA("sin_clave", 503);
  if (!iaDisponible(req)) throw new FallaIA("no_disponible", 403);
  contar(`${servicio}:${await usuario(req)}`);
}

/** La voz instalada no usa la clave de Groq. Sin Supabase, solo se puede usar en este equipo. */
/** Consultas que no usan la IA (por ejemplo, el modelo por el VIN): mismo sitio, usuario con sesión y un tope por minuto. */
export async function autorizarConsulta(req: Request, servicio: "vin") {
  if (!mismoOrigen(req)) throw new FallaIA("origen", 403);
  contar(`${servicio}:${await usuario(req)}`, 10);
}

export const vozPermitida = (req: Request) => supabase() !== null || esLocal(req.headers.get("host") ?? "");

export async function autorizarVoz(req: Request) {
  if (!mismoOrigen(req)) throw new FallaIA("origen", 403);
  if (!vozPermitida(req)) throw new FallaIA("no_disponible", 403);
  // Cada respuesta se pide por frases, así que necesita más solicitudes.
  contar(`hablar:${await usuarioReciente(req)}`, 90);
}

/** Lee el contenido sin pasar el máximo, aunque la solicitud no declare bien su tamaño. */
export async function leerCuerpo(req: Request, max: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(req.headers.get("content-length") ?? 0) > max) throw new FallaIA("tamano", 413);
  const lector = req.body?.getReader();
  if (!lector) throw new FallaIA("entrada", 400);
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await lector.cancel().catch(() => {});
      throw new FallaIA("tamano", 413);
    }
    partes.push(value);
  }
  if (!total) throw new FallaIA("entrada", 400);
  const cuerpo = new Uint8Array(total);
  let posicion = 0;
  for (const p of partes) {
    cuerpo.set(p, posicion);
    posicion += p.byteLength;
  }
  return cuerpo;
}

export const responder = (datos: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(datos, { status, headers: { "Cache-Control": "no-store", ...extra } });

/** Responde solo con un código: nunca con detalles internos ni contenido dictado. */
export function responderFalla(e: unknown): Response {
  const falla = e instanceof FallaIA ? e : new FallaIA("servicio", 500);
  return responder({ error: falla.codigo }, falla.estado, falla.espera ? { "Retry-After": String(falla.espera) } : {});
}
