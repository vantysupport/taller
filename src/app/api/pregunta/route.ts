import { leerPeticionPregunta } from "@/lib/protocolo";
import { autorizar, leerCuerpo, responder, responderFalla } from "@/lib/servidor/acceso";
import { FallaIA, responderPregunta } from "@/lib/servidor/groq";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

/** Responde preguntas generales, con internet si se puede. No recibe los datos del taller. */
export async function POST(req: Request) {
  try {
    await autorizar(req, "pregunta");
    const cuerpo = await leerCuerpo(req, 4 * 1024);
    let datos: unknown;
    try {
      datos = JSON.parse(new TextDecoder().decode(cuerpo));
    } catch {
      throw new FallaIA("entrada", 400);
    }
    const peticion = leerPeticionPregunta(datos);
    if (!peticion) throw new FallaIA("entrada", 400);
    return responder(await responderPregunta(peticion));
  } catch (e) {
    return responderFalla(e);
  }
}
