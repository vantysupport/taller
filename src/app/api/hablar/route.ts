import { autorizarVoz, leerCuerpo, responder, responderFalla, vozPermitida } from "@/lib/servidor/acceso";
import { FallaIA } from "@/lib/servidor/groq";
import { generarVoz, prepararVoz, vozInstalada } from "@/lib/servidor/vozInstalada";
import { leerPeticionVoz } from "@/lib/vozApp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export function GET(req: Request) {
  const disponible = vozPermitida(req) && vozInstalada();
  if (disponible) prepararVoz();
  return responder({ disponible });
}

/** Convierte una frase en sonido dentro de este servidor. No guarda el texto ni lo envía a otro servicio. */
export async function POST(req: Request) {
  try {
    await autorizarVoz(req);
    if (!vozInstalada()) throw new FallaIA("no_disponible", 503);
    const cuerpo = await leerCuerpo(req, 4 * 1024);
    let datos: unknown;
    try {
      datos = JSON.parse(new TextDecoder().decode(cuerpo));
    } catch {
      throw new FallaIA("entrada", 400);
    }
    const peticion = leerPeticionVoz(datos);
    if (!peticion) throw new FallaIA("entrada", 400);
    const sonido = await generarVoz(peticion.texto, peticion.voz, req.signal);
    if (!sonido) throw new FallaIA("servicio", 503);
    return new Response(sonido, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
  } catch (e) {
    return responderFalla(e);
  }
}
