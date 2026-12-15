/*
 * Destino de «Compartir → repar.mecanic». Normalmente el service worker lo recibe antes de llegar aquí.
 * Si llega, es porque la app todavía no lo tenía instalado: el archivo no se guarda y se avisa.
 */
export const dynamic = "force-dynamic";

const volver = (req: Request, estado: string) => Response.redirect(new URL(`/escaner?compartido=${estado}`, req.url), 303);

export function POST(req: Request) {
  return volver(req, "fallo");
}

export function GET(req: Request) {
  return Response.redirect(new URL("/escaner", req.url), 303);
}
