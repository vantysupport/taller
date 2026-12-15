import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "repar.mecanic",
    short_name: "repar.mecanic",
    description: "Gestión del taller mecánico",
    start_url: "/",
    display: "standalone",
    background_color: "#00165c",
    theme_color: "#ffffff",
    lang: "es-CL",
    // En Android, «Compartir → repar.mecanic» envía el informe del escáner al Escáner.
    share_target: {
      action: "/escaner/compartir",
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: "archivos", accept: ["application/pdf", ".pdf", "image/*", ".jpg", ".jpeg", ".png", ".webp"] }] },
    },
    icons: [
      { src: "/icono-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icono-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
