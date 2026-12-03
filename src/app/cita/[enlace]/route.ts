import { calendarioCliente, esEnlace } from "@/lib/citaCliente";
import { pagina, paginaCita } from "@/lib/paginaCita";
import { buscarCita, llamarBase } from "@/lib/servidor/citaPublica";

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

const responder = (texto: string, estado = 200) => new Response(texto, { status: estado, headers: { ...SEGURIDAD, "Content-Type": "text/html; charset=utf-8" } });
const NO_HAY = () => responder(pagina("Cita", "<h1>No encontramos esta cita</h1><p>Revisa el enlace o escribe al taller.</p>"), 404);
const FALLA = () => responder(pagina("Cita", "<h1>No pudimos cargar tu cita</h1><p>Inténtalo de nuevo en unos minutos.</p>"), 503);

export async function GET(req: Request, { params }: { params: Promise<{ enlace: string }> }) {
  const { enlace } = await params;
  const cita = esEnlace(enlace) ? await buscarCita(enlace.toLowerCase()) : null;
  if (cita === "falla") return FALLA();
  if (!cita) return NO_HAY();

  const url = new URL(req.url);
  const vigente = cita.estado === "pendiente" && Date.parse(cita.fecha) > Date.now();
  if (url.searchParams.get("formato") === "ics" && vigente) {
    return new Response(calendarioCliente(cita), {
      headers: { ...SEGURIDAD, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="cita.ics"' },
    });
  }
  return responder(paginaCita(cita, Date.now(), url.origin));
}

/** El cliente tocó «Sí, voy» o «No podré ir». Se guarda y se vuelve a mostrar la cita con su respuesta. */
export async function POST(req: Request, { params }: { params: Promise<{ enlace: string }> }) {
  const { enlace } = await params;
  if (!esEnlace(enlace)) return NO_HAY();
  const datos = await req.formData().catch(() => null);
  const respuesta = datos?.get("respuesta");
  if (respuesta === "confirmada" || respuesta === "no_viene") {
    if ((await llamarBase("responder_cita", { p_enlace: enlace.toLowerCase(), p_respuesta: respuesta })) === "falla") return FALLA();
  }
  // Después de responder, recargar la página no vuelve a enviar el formulario.
  return new Response(null, { status: 303, headers: { ...SEGURIDAD, Location: `/cita/${enlace.toLowerCase()}` } });
}
