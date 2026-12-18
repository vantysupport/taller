import { responderMcp, type MensajeMcp } from "@/lib/servidor/mcp";
import { baseSupabase, direccionMetadatos, guardadorConToken, lectorConToken, validarToken } from "@/lib/servidor/mcpAcceso";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * Servidor MCP (HTTP, sin sesiones) para conectar ChatGPT con el taller: lee y solo puede guardar el análisis de un escaneo.
 * En ChatGPT: Plugins → + → «Add custom MCP server», con esta dirección y autenticación OAuth.
 */

const MAX_CUERPO = 200_000;
const ORIGENES_OK = /^https:\/\/(?:chatgpt\.com|chat\.openai\.com)$/;

const json = (cuerpo: unknown, estado = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });

function sinPermiso(req: Request, error?: "invalid_token") {
  const origen = new URL(req.url).origin;
  const desafio = `Bearer resource_metadata="${direccionMetadatos(origen)}"${error ? `, error="${error}", error_description="Inicia sesión de nuevo"` : ""}`;
  return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Falta iniciar sesión en repar.mecanic" } }, 401, { "WWW-Authenticate": desafio });
}

export async function POST(req: Request) {
  const origenPedido = req.headers.get("origin");
  if (origenPedido && origenPedido !== new URL(req.url).origin && !ORIGENES_OK.test(origenPedido)) return json({ error: "origen" }, 403);

  const base = baseSupabase();
  if (!base) return json({ jsonrpc: "2.0", id: null, error: { code: -32002, message: "Este servidor no tiene cuentas configuradas" } }, 503);

  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return sinPermiso(req);
  const estado = await validarToken(token, base);
  if (estado === "invalido") return sinPermiso(req, "invalid_token");
  if (estado === "caido") return json({ jsonrpc: "2.0", id: null, error: { code: -32003, message: "No se pudo revisar la sesión. Intenta de nuevo." } }, 503);

  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Mensaje muy grande" } }, 413);
  let mensaje: unknown;
  try {
    mensaje = JSON.parse(texto);
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON no válido" } }, 400);
  }

  const leer = lectorConToken(token, base);
  const guardar = guardadorConToken(token, base);
  if (Array.isArray(mensaje)) {
    if (mensaje.length === 0 || mensaje.length > 20) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Solicitud no válida" } }, 400);
    const respuestas = (await Promise.all(mensaje.map((m) => responderMcp(m as MensajeMcp, leer, guardar)))).filter((r) => r !== null);
    return respuestas.length ? json(respuestas) : new Response(null, { status: 202 });
  }
  const respuesta = await responderMcp(mensaje as MensajeMcp, leer, guardar);
  return respuesta ? json(respuesta) : new Response(null, { status: 202 });
}

/** Sin flujo de avisos (SSE): todo va en la respuesta de cada POST. */
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
