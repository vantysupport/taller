import type { CitaPublica } from "../citaCliente";

/* Lo que el servidor consulta y guarda de la cita que abre el cliente, sin iniciar sesión. */

/** Llama a una función pública de la base. null si no hay base configurada; "falla" si no respondió. */
export async function llamarBase(funcion: string, cuerpo: object): Promise<unknown> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !llave) return null;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/${funcion}`, {
      method: "POST",
      headers: { apikey: llave, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    });
    return r.ok ? await r.json() : "falla";
  } catch {
    return "falla";
  }
}

export async function buscarCita(enlace: string): Promise<CitaPublica | null | "falla"> {
  const filas = await llamarBase("cita_publica", { p_enlace: enlace });
  if (filas === "falla") return "falla";
  const [fila] = Array.isArray(filas) ? (filas as Omit<CitaPublica, "enlace">[]) : [];
  return fila ? { ...fila, enlace } : null;
}
