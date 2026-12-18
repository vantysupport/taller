import { leerPeticionAnalisis, MAX_TEXTO_INFORME } from "@/lib/escaner";
import { MAX_FOTO } from "@/lib/protocolo";
import { autorizar, leerCuerpo, responder, responderFalla } from "@/lib/servidor/acceso";
import { leerPeticionChat } from "@/lib/asistenteVivo";
import { analizarEscaneo, conversarVivo, explicarFuncion, FallaIA, leerCapturaEscaner, leerTextoEscaner } from "@/lib/servidor/groq";
import { leerPeticionFuncion } from "@/lib/funciones";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/*
 * Escáner automotriz. Recibe una de tres cosas:
 * - una captura JPG de la pantalla del escáner: devuelve los códigos y datos que se leen;
 * - { texto }: el texto de un informe en PDF, con el mismo resultado;
 * - { analizar }: los códigos y datos ya revisados, para analizarlos;
 * - { funcion }: cómo hacer una función especial (reset, aprendizaje) en un vehículo;
 * - { conversar }: una pregunta al asistente, con los datos en vivo del momento.
 * Nada se guarda en el servidor.
 */
export async function POST(req: Request) {
  try {
    await autorizar(req, "escaner");
    const tipo = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (tipo === "image/jpeg") {
      const foto = await leerCuerpo(req, MAX_FOTO);
      // Se revisa el contenido: el tipo declarado puede ser falso.
      if (foto[0] !== 0xff || foto[1] !== 0xd8 || foto[2] !== 0xff) throw new FallaIA("entrada", 415);
      return responder(await leerCapturaEscaner(foto));
    }
    if (tipo !== "application/json") throw new FallaIA("entrada", 415);
    let datos: unknown;
    try {
      datos = JSON.parse(new TextDecoder().decode(await leerCuerpo(req, 256 * 1024)));
    } catch (e) {
      throw e instanceof FallaIA ? e : new FallaIA("entrada", 400);
    }
    const d = (typeof datos === "object" && datos !== null ? datos : {}) as Record<string, unknown>;
    if (typeof d.texto === "string") {
      const texto = d.texto.replace(/[^\S\n]+/g, " ").trim();
      if (texto.length < 5 || texto.length > MAX_TEXTO_INFORME) throw new FallaIA(texto.length < 5 ? "entrada" : "tamano", texto.length < 5 ? 400 : 413);
      return responder(await leerTextoEscaner(texto));
    }
    if (d.conversar !== undefined) {
      const pc = leerPeticionChat(d.conversar);
      if (!pc) throw new FallaIA("entrada", 400);
      return responder(await conversarVivo(pc));
    }
    if (d.funcion !== undefined) {
      const pf = leerPeticionFuncion(d.funcion);
      if (!pf) throw new FallaIA("entrada", 400);
      return responder(await explicarFuncion(pf));
    }
    const peticion = leerPeticionAnalisis(d.analizar);
    if (!peticion) throw new FallaIA("entrada", 400);
    return responder(await analizarEscaneo(peticion));
  } catch (e) {
    return responderFalla(e);
  }
}
