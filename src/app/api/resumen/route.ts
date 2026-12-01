import { leerPeticionResumen } from "@/lib/protocolo";
import { autorizar, leerCuerpo, responder, responderFalla } from "@/lib/servidor/acceso";
import { FallaIA, resumir } from "@/lib/servidor/groq";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Redacta un resumen con los datos recibidos. No se guardan en el servidor. */
export async function POST(req: Request) {
  try {
    await autorizar(req, "resumen");
    const cuerpo = await leerCuerpo(req, 128 * 1024);
    let datos: unknown;
    try {
      datos = JSON.parse(new TextDecoder().decode(cuerpo));
    } catch {
      throw new FallaIA("entrada", 400);
    }
    const peticion = leerPeticionResumen(datos);
    if (!peticion) throw new FallaIA("entrada", 400);
    return responder(await resumir(peticion));
  } catch (e) {
    return responderFalla(e);
  }
}
