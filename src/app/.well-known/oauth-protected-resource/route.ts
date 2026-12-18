import { baseSupabase, metadatosRecurso } from "@/lib/servidor/mcpAcceso";

export const dynamic = "force-dynamic";

/** Le dice a ChatGPT dónde iniciar sesión para usar el servidor MCP (RFC 9728). */
export function GET(req: Request) {
  const base = baseSupabase();
  if (!base) return new Response(JSON.stringify({ error: "sin cuentas" }), { status: 404, headers: { "Content-Type": "application/json" } });
  return new Response(JSON.stringify(metadatosRecurso(new URL(req.url).origin, base.url)), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
  });
}
