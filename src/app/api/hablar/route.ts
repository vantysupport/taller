import { after } from "next/server";
import { autorizarVoz, leerCuerpo, responder, responderFalla, vozPermitida } from "@/lib/servidor/acceso";
import { FallaIA } from "@/lib/servidor/groq";
import { generarVoz, prepararVoz, revisarVoz, vozInstalada } from "@/lib/servidor/vozInstalada";
import { leerPeticionVoz } from "@/lib/vozApp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// La primera vez debe cargar el modelo.
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!vozPermitida(req)) return responder({ disponible: false });
  const estado = await revisarVoz();
  // En Vercel, lo que sigue después de responder se detiene si no se avisa así.
  if (estado === "lista") after(prepararVoz);
  return responder({ disponible: estado === "lista", ...(estado === "lista" ? {} : { motivo: estado }) });
}

/** Convierte una frase en sonido dentro de este servidor. No guarda el texto ni lo envía a otro servicio. */
export async function POST(req: Request) {
  try {
    await autorizarVoz(req);
    if (!vozInstalada()) throw new FallaIA("no_disponible", 503);
    const cuerpo = await leerCuerpo(req, 8 * 1024);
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
    // Sonido de 16 bits y un canal. Se envía a medida que se genera.
    return new Response(sonido.flujo, {
      headers: { "Content-Type": "application/octet-stream", "X-Frecuencia": String(sonido.frecuencia), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return responderFalla(e);
  }
}
