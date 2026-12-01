import { MAX_FOTO } from "@/lib/protocolo";
import { autorizar, leerCuerpo, responder, responderFalla } from "@/lib/servidor/acceso";
import { FallaIA, mirarFoto } from "@/lib/servidor/groq";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Recibe una foto JPG y devuelve lo que se ve. La foto no se guarda en el servidor. */
export async function POST(req: Request) {
  try {
    await autorizar(req, "foto");
    if ((req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() !== "image/jpeg") throw new FallaIA("entrada", 415);
    const foto = await leerCuerpo(req, MAX_FOTO);
    // Se revisa el contenido: el tipo declarado puede ser falso.
    if (foto[0] !== 0xff || foto[1] !== 0xd8 || foto[2] !== 0xff) throw new FallaIA("entrada", 415);
    return responder(await mirarFoto(foto));
  } catch (e) {
    return responderFalla(e);
  }
}
