import type { NextConfig } from "next";

const config: NextConfig = {
  images: { unoptimized: true },
  poweredByHeader: false,
  // La voz instalada usa un programa propio del sistema, que no se puede empaquetar con el resto.
  serverExternalPackages: ["sherpa-onnx-node"],
  outputFileTracingIncludes: { "/api/hablar": ["./modelos/voz/**/*", "./node_modules/sherpa-onnx-*/**/*"] },
  // Su botón flotante tapaba el menú en el celular. Los errores se siguen mostrando.
  devIndicators: false,
  // Los gastos ahora se ven junto a los cobros, y los códigos de falla en el Escáner (?c=P0420 se mantiene).
  async redirects() {
    return [
      { source: "/gastos", destination: "/cobros?ver=gastos", permanent: false },
      { source: "/codigos", destination: "/escaner?ver=codigos", permanent: false },
      // El enlace antiguo de la app de Android lleva siempre a la versión actual (el archivo lleva su versión en el nombre).
      { source: "/descargas/repar-mecanic.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.9.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.8.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.7.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.6.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.5.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.4.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.3.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.2.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.1.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
      { source: "/descargas/repar-mecanic-1.3.0.apk", destination: "/descargas/repar-mecanic-1.4.0.apk", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=(self), geolocation=()" },
        ],
      },
      {
        // La app de Android se descarga como archivo, no se abre en el navegador.
        source: "/descargas/:archivo*",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: "attachment" },
        ],
      },
      {
        source: "/.well-known/assetlinks.json",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
      {
        // El service worker se actualiza apenas cambia.
        source: "/avisos.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default config;
