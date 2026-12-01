import { leerPeticion } from "@/lib/protocolo";
import { autorizar, iaDisponible, leerCuerpo, responder, responderFalla } from "@/lib/servidor/acceso";
import { entender, FallaIA } from "@/lib/servidor/groq";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Solo informa si la IA se puede usar, sin datos de la clave. */
export function GET(req: Request) {
  return responder({ disponible: iaDisponible(req) });
}

export async function POST(req: Request) {
  try {
    await autorizar(req, "ia");
    const cuerpo = await leerCuerpo(req, 32 * 1024);
    let datos: unknown;
    try {
      datos = JSON.parse(new TextDecoder().decode(cuerpo));
    } catch {
      throw new FallaIA("entrada", 400);
    }
    const peticion = leerPeticion(datos);
    if (!peticion) throw new FallaIA("entrada", 400);
    return responder(await entender(peticion));
  } catch (e) {
    return responderFalla(e);
  }
}
