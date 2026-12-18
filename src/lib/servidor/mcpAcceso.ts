import type { AnalisisEscaner } from "../escaner";
import type { GuardarAnalisis, LeerTabla } from "./mcp";

/*
 * Acceso del servidor MCP: ChatGPT entra con OAuth (el servidor OAuth de Supabase) y cada consulta
 * a la base va con el token del usuario, así que solo ve lo de su taller (RLS).
 */

export const TABLAS_MCP = ["vehiculos", "ordenes", "trabajos", "eventos", "escaneos", "guias"] as const;

/** Sitios a los que se puede autorizar desde la página de permiso. */
export const DESTINOS_PERMITIDOS = ["chatgpt.com", "chat.openai.com"] as const;

export function destinoPermitido(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (DESTINOS_PERMITIDOS as readonly string[]).includes(u.hostname);
  } catch {
    return false;
  }
}

export function baseSupabase(): { url: string; llave: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return url && llave ? { url: url.replace(/\/+$/, ""), llave } : null;
}

/** La dirección del servidor MCP: es lo que se pega en ChatGPT. */
export const direccionMcp = (origen: string) => `${origen}/api/mcp`;
export const direccionMetadatos = (origen: string) => `${origen}/.well-known/oauth-protected-resource/api/mcp`;

/** Documento que le dice a ChatGPT dónde iniciar sesión (RFC 9728). */
export function metadatosRecurso(origen: string, supabaseUrl: string) {
  return {
    resource: direccionMcp(origen),
    authorization_servers: [`${supabaseUrl}/auth/v1`],
    scopes_supported: ["email"],
    bearer_methods_supported: ["header"],
    resource_name: "repar.mecanic",
  };
}

/** El contenido del token (ya validado por Supabase). */
export function contenidoToken(token: string): Record<string, unknown> | null {
  const parte = token.split(".")[1];
  if (!parte) return null;
  try {
    const json = JSON.parse(Buffer.from(parte.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return typeof json === "object" && json !== null ? json : null;
  } catch {
    return null;
  }
}

/** Revisa el token con Supabase. Solo vale uno entregado por OAuth (lleva `client_id`), no la sesión normal de la app. */
export async function validarToken(token: string, base: { url: string; llave: string }): Promise<"ok" | "invalido" | "caido"> {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) || token.length > 4096) return "invalido";
  const datos = contenidoToken(token);
  if (typeof datos?.client_id !== "string" || !datos.client_id) return "invalido";
  let r: Response;
  try {
    r = await fetch(`${base.url}/auth/v1/user`, {
      headers: { apikey: base.llave, Authorization: `Bearer ${token}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    });
  } catch {
    return "caido";
  }
  if (r.status === 401 || r.status === 403) return "invalido";
  if (!r.ok) return "caido";
  const u = (await r.json().catch(() => null)) as { id?: unknown } | null;
  return typeof u?.id === "string" && u.id === datos.sub ? "ok" : "invalido";
}

/** Lectura de la base con el token del usuario. Solo las tablas técnicas, y solo GET. */
export function lectorConToken(token: string, base: { url: string; llave: string }): LeerTabla {
  return async (tabla, consulta) => {
    if (!(TABLAS_MCP as readonly string[]).includes(tabla)) throw new Error("tabla no permitida");
    const r = await fetch(`${base.url}/rest/v1/${tabla}?${consulta}`, {
      headers: { apikey: base.llave, Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(`base ${r.status}`);
    const filas = await r.json();
    return Array.isArray(filas) ? filas : [];
  };
}

/** Lo único que se escribe: la columna «analisis» de un escaneo del usuario. */
export function guardadorConToken(token: string, base: { url: string; llave: string }): GuardarAnalisis {
  return async (id: string, analisis: AnalisisEscaner) => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
    const r = await fetch(`${base.url}/rest/v1/escaneos?id=eq.${id}&select=id`, {
      method: "PATCH",
      headers: { apikey: base.llave, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ analisis }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return false;
    const filas = await r.json().catch(() => []);
    return Array.isArray(filas) && filas.length === 1;
  };
}
