import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { Marco } from "@/componentes/Marco";
import "./globals.css";

// Hecha para personas con baja visión: distingue bien letras y números parecidos, como O y 0 en una patente.
const texto = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--texto", adjustFontFallback: false, fallback: ["Verdana", "system-ui", "sans-serif"] });
// Títulos, números y menú: una letra más moderna y redonda (los textos largos siguen con la de arriba).
const titulos = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--titulos", fallback: ["system-ui", "sans-serif"] });

export const metadata: Metadata = {
  title: "repar.mecanic",
  description: "Historial de vehículos, órdenes, tiempos y cobros del taller, con dictado por voz.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function Raiz({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CL" className={`${texto.variable} ${titulos.variable}`} suppressHydrationWarning>
      <body>
        <Marco>{children}</Marco>
      </body>
    </html>
  );
}
