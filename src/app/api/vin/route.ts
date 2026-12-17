import { autorizarConsulta, leerCuerpo, responder, responderFalla } from "@/lib/servidor/acceso";
import { FallaIA } from "@/lib/servidor/groq";
import { infoDeVpic } from "@/lib/vin";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/*
 * El modelo por el VIN, en la base gratuita del gobierno de EE. UU. (NHTSA vPIC).
 * Solo se envía el VIN: nada del cliente ni del taller. Sirve mejor con autos vendidos en América;
 * con algunos modelos asiáticos o europeos devuelve solo la marca.
 */
export async function POST(req: Request) {
  try {
    await autorizarConsulta(req, "vin");
    let vin = "";
    try {
      const d = JSON.parse(new TextDecoder().decode(await leerCuerpo(req, 1024))) as { vin?: unknown };
      vin = typeof d.vin === "string" ? d.vin.toUpperCase() : "";
    } catch {
      throw new FallaIA("entrada", 400);
    }
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) throw new FallaIA("entrada", 400);
    let r: Response;
    try {
      r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`, {
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(9000), headers: { Accept: "application/json" },
      });
    } catch {
      throw new FallaIA("servicio", 502);
    }
    if (!r.ok) throw new FallaIA("servicio", 502);
    const datos = (await r.json().catch(() => null)) as { Results?: unknown[] } | null;
    return responder(infoDeVpic(datos?.Results?.[0]));
  } catch (e) {
    return responderFalla(e);
  }
}
