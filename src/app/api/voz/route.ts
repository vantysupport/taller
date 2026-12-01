import { AUDIOS, MAX_AUDIO } from "@/lib/protocolo";
import { autorizar, leerCuerpo, responder, responderFalla } from "@/lib/servidor/acceso";
import { FallaIA, transcribir } from "@/lib/servidor/groq";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Recibe el audio y devuelve el texto. El audio no se guarda en el servidor. */
export async function POST(req: Request) {
  try {
    await autorizar(req, "voz");
    const tipo = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!Object.hasOwn(AUDIOS, tipo)) throw new FallaIA("entrada", 415);
    const audio = await leerCuerpo(req, MAX_AUDIO);
    return responder({ texto: await transcribir(audio, tipo, AUDIOS[tipo]) });
  } catch (e) {
    return responderFalla(e);
  }
}
