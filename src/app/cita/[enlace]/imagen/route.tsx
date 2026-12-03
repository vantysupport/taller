import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { esEnlace, fechaChile } from "@/lib/citaCliente";
import { buscarCita } from "@/lib/servidor/citaPublica";

/*
 * La imagen que WhatsApp muestra al recibir el enlace de la cita: el logo, el día y la hora.
 * No lleva el nombre ni el teléfono del cliente.
 */

export const dynamic = "force-dynamic";

const MARINO = "#00165c";
// El logo va dentro de la imagen: no se pide por internet.
const LOGO = readFile(join(process.cwd(), "public/logo.png")).then((b) => `data:image/png;base64,${b.toString("base64")}`);
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export async function GET(_req: Request, { params }: { params: Promise<{ enlace: string }> }) {
  const { enlace } = await params;
  const cita = esEnlace(enlace) ? await buscarCita(enlace.toLowerCase()) : null;
  const encontrada = cita && cita !== "falla" ? cita : null;
  const vigente = encontrada?.estado === "pendiente" && Date.parse(encontrada.fecha) > Date.now();
  // «viernes 4 de diciembre a las 12:55» → el día arriba y la hora grande abajo.
  const [dia, hora] = encontrada ? fechaChile(encontrada.fecha).split(/ a las? /) : ["", ""];
  const taller = encontrada?.nombre_taller ?? "repar.mecanic";
  const pie = !encontrada ? "Abre el enlace para ver tu cita" : encontrada.estado === "cancelada" ? "Esta cita fue cancelada" : !vigente ? "Esta cita ya pasó" : "Toca para confirmar si vienes";

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "linear-gradient(135deg, #ffffff 0%, #e9f0ff 100%)", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 430, background: "#ffffff", borderRight: "2px solid #dde4f0" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={await LOGO} width={370} height={214} alt="" />
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, padding: "0 60px", gap: 18 }}>
          <div style={{ display: "flex", color: "#0f4be0", fontSize: 30, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>Tu cita en {taller}</div>
          {encontrada ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", color: MARINO, fontSize: 56, fontWeight: 700, lineHeight: 1.1 }}>{mayuscula(dia)}</div>
              <div style={{ display: "flex", color: MARINO, fontSize: 110, fontWeight: 800, lineHeight: 1.05 }}>{hora}</div>
            </div>
          ) : (
            <div style={{ display: "flex", color: MARINO, fontSize: 64, fontWeight: 700 }}>{taller}</div>
          )}
          <div style={{ display: "flex", alignSelf: "flex-start", marginTop: 10, padding: "14px 30px", borderRadius: 999, background: vigente ? "#0f8a44" : "#414c66", color: "#ffffff", fontSize: 34, fontWeight: 700 }}>
            {pie}
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } },
  );
}
