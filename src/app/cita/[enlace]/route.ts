import { calendarioCliente, esEnlace, type CitaPublica } from "@/lib/citaCliente";
import { pagina, paginaCita } from "@/lib/paginaCita";

/*
 * Página que abre el cliente desde el WhatsApp, sin iniciar sesión: ve su cita, confirma si viene y la agrega a su calendario.
 * Solo muestra la cita y los datos del taller. Va aparte de la app para no cargar el inicio de sesión.
 */

export const dynamic = "force-dynamic";

const SEGURIDAD = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

/** Llama a una función pública de la base. null si no hay base configurada; "falla" si no respondió. */
async function llamar(funcion: string, cuerpo: object): Promise<unknown> {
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

async function buscar(enlace: string): Promise<CitaPublica | null | "falla"> {
  const filas = await llamar("cita_publica", { p_enlace: enlace });
  if (filas === "falla") return "falla";
  const [fila] = Array.isArray(filas) ? (filas as Omit<CitaPublica, "enlace">[]) : [];
  return fila ? { ...fila, enlace } : null;
}

const responder = (texto: string, estado = 200) => new Response(texto, { status: estado, headers: { ...SEGURIDAD, "Content-Type": "text/html; charset=utf-8" } });
const NO_HAY = () => responder(pagina("Cita", "<h1>No encontramos esta cita</h1><p>Revisa el enlace o escribe al taller.</p>"), 404);
const FALLA = () => responder(pagina("Cita", "<h1>No pudimos cargar tu cita</h1><p>Inténtalo de nuevo en unos minutos.</p>"), 503);

export async function GET(req: Request, { params }: { params: Promise<{ enlace: string }> }) {
  const { enlace } = await params;
  const cita = esEnlace(enlace) ? await buscar(enlace.toLowerCase()) : null;
  if (cita === "falla") return FALLA();
  if (!cita) return NO_HAY();

  const vigente = cita.estado === "pendiente" && Date.parse(cita.fecha) > Date.now();
  if (new URL(req.url).searchParams.get("formato") === "ics" && vigente) {
    return new Response(calendarioCliente(cita), {
      headers: { ...SEGURIDAD, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="cita.ics"' },
    });
  }
  return responder(paginaCita(cita));
}

/** El cliente tocó «Sí, voy» o «No podré ir». Se guarda y se vuelve a mostrar la cita con su respuesta. */
export async function POST(req: Request, { params }: { params: Promise<{ enlace: string }> }) {
  const { enlace } = await params;
  if (!esEnlace(enlace)) return NO_HAY();
  const datos = await req.formData().catch(() => null);
  const respuesta = datos?.get("respuesta");
  if (respuesta === "confirmada" || respuesta === "no_viene") {
    if ((await llamar("responder_cita", { p_enlace: enlace.toLowerCase(), p_respuesta: respuesta })) === "falla") return FALLA();
  }
  // Después de responder, recargar la página no vuelve a enviar el formulario.
  return new Response(null, { status: 303, headers: { ...SEGURIDAD, Location: `/cita/${enlace.toLowerCase()}` } });
}
