import { mensajesDelBot, type TrabajoBot } from "@/lib/servidor/bot";
import { llamarBase } from "@/lib/servidor/citaPublica";

/*
 * El servidor del taller (carpeta «bot») pregunta aquí qué WhatsApp enviar.
 * Se identifica con la clave que el taller creó en la app; sin ella no recibe nada.
 */

export const dynamic = "force-dynamic";

// Las horas del mensaje van en la hora de Chile, aunque el servidor esté en otro país.
process.env.TZ = "America/Santiago";

const CLAVE = /^[0-9a-f]{48}$/;
const SIN_CACHE = { "Cache-Control": "no-store" };

/** Dónde está la base. Es la misma dirección y llave pública que usa la app en el navegador. */
export function GET() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "") ?? "";
  const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  return Response.json({ base, llave }, { headers: SIN_CACHE });
}

export async function POST(req: Request) {
  const datos = (await req.json().catch(() => null)) as { clave?: unknown } | null;
  const clave = typeof datos?.clave === "string" && CLAVE.test(datos.clave) ? datos.clave : null;
  if (!clave) return Response.json({ error: "Falta la clave" }, { status: 401, headers: SIN_CACHE });
  const trabajo = await llamarBase("bot_trabajo", { p_clave: clave });
  if (trabajo === "falla") return Response.json({ error: "La base no respondió" }, { status: 503, headers: SIN_CACHE });
  // Sin trabajo: la clave no vale o el WhatsApp aún no está conectado.
  const mensajes = trabajo ? mensajesDelBot(trabajo as TrabajoBot, new URL(req.url).origin, Date.now()) : [];
  return Response.json({ mensajes }, { headers: SIN_CACHE });
}
