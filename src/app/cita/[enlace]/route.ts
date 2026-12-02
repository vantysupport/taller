import { calendarioCliente, enlaceGoogle, esEnlace, fechaChile, type CitaPublica } from "@/lib/citaCliente";

/*
 * Página que abre el cliente desde el WhatsApp, sin iniciar sesión, para agregar su cita al calendario.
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

async function buscar(enlace: string): Promise<CitaPublica | null | "falla"> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !llave) return null;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/cita_publica`, {
      method: "POST",
      headers: { apikey: llave, "Content-Type": "application/json" },
      body: JSON.stringify({ p_enlace: enlace }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return "falla";
    const [fila] = (await r.json()) as Omit<CitaPublica, "enlace">[];
    return fila ? { ...fila, enlace } : null;
  } catch {
    return "falla";
  }
}

const html = (t: string) => t.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);

function pagina(titulo: string, cuerpo: string, estado = 200): Response {
  const texto = `<!doctype html>
<html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>${html(titulo)}</title>
<style>
:root{color-scheme:light;--azul:#00165c;--claro:#e8eeff;--linea:#c9d3ee}
*{box-sizing:border-box}
body{margin:0;background:#f4f6fb;color:#111;font:1.15rem/1.5 Verdana,system-ui,sans-serif}
main{max-width:34rem;margin:0 auto;padding:1.25rem 1rem 2.5rem}
h1{margin:.2rem 0 1rem;color:var(--azul);font-size:1.5rem;line-height:1.25}
.cita{padding:1rem;border:3px solid var(--azul);border-radius:14px;background:#fff}
.cita p{margin:.3rem 0}
.cuando{font-size:1.35rem;font-weight:700}
.botones{display:grid;gap:.7rem;margin-top:1.2rem}
a.boton{display:flex;align-items:center;justify-content:center;min-height:3.4rem;padding:.6rem 1rem;border-radius:12px;background:var(--azul);color:#fff;font-weight:700;text-align:center;text-decoration:none}
a.boton.claro{background:#fff;color:var(--azul);border:2px solid var(--azul)}
.suave{color:#444;font-size:1rem}
</style></head><body><main>${cuerpo}</main></body></html>`;
  return new Response(texto, { status: estado, headers: { ...SEGURIDAD, "Content-Type": "text/html; charset=utf-8" } });
}

const telefono = (t: string) => t.replace(/[^\d+]/g, "");

export async function GET(req: Request, { params }: { params: Promise<{ enlace: string }> }) {
  const { enlace } = await params;
  const cita = esEnlace(enlace) ? await buscar(enlace.toLowerCase()) : null;
  if (cita === "falla") return pagina("Cita", "<h1>No pudimos cargar tu cita</h1><p>Inténtalo de nuevo en unos minutos.</p>", 503);
  if (!cita) return pagina("Cita", "<h1>No encontramos esta cita</h1><p>Revisa el enlace o escribe al taller.</p>", 404);

  const formato = new URL(req.url).searchParams.get("formato");
  const vigente = cita.estado === "pendiente" && Date.parse(cita.fecha) > Date.now();
  if (formato === "ics" && vigente) {
    return new Response(calendarioCliente(cita), {
      headers: { ...SEGURIDAD, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="cita.ics"' },
    });
  }

  const taller = html(cita.nombre_taller);
  const datos = [
    `<p class="cuando">${html(fechaChile(cita.fecha))}</p>`,
    cita.motivo && `<p>Motivo: ${html(cita.motivo)}</p>`,
    cita.direccion && `<p>Dirección: ${html(cita.direccion)}</p>`,
  ].filter(Boolean).join("");
  const llamar = cita.telefono_taller && telefono(cita.telefono_taller).length >= 7 ? `<a class="boton claro" href="tel:${html(telefono(cita.telefono_taller))}">Llamar al taller</a>` : "";

  if (cita.estado === "cancelada") return pagina(`Cita en ${cita.nombre_taller}`, `<h1>Tu cita en ${taller} fue cancelada</h1><div class="cita">${datos}</div><div class="botones">${llamar}</div>`);
  if (!vigente) return pagina(`Cita en ${cita.nombre_taller}`, `<h1>Esta cita en ${taller} ya pasó</h1><div class="cita">${datos}</div><div class="botones">${llamar}</div>`);

  return pagina(`Cita en ${cita.nombre_taller}`, `
<h1>Tu cita en ${taller}</h1>
<div class="cita">${datos}</div>
<div class="botones">
  <a class="boton" href="?formato=ics">Agregar a mi calendario</a>
  <a class="boton claro" href="${html(enlaceGoogle(cita))}" target="_blank" rel="noopener noreferrer">Agregar a Google Calendar</a>
  ${llamar}
</div>
<p class="suave">Con «Agregar a mi calendario», tu celular te avisará 1 día antes y 1 hora antes. Si usas Google Calendar, revisa que el evento tenga un aviso.</p>
<p class="suave">Si la cita cambia, te enviaremos un enlace nuevo.</p>`);
}
