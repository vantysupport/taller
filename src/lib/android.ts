"use client";

import { useEffect, useState } from "react";

const CLAVE = "repar-en-app-android";
/** El paquete de la app de Android (ver public/.well-known/assetlinks.json). */
export const PAQUETE_ANDROID = "cl.reparmecanic.taller";
/** La versión actual de la app de Android: va en el nombre del archivo para saber cuál es. */
export const VERSION_APK = "1.4.0";
export const ARCHIVO_APK = `repar-mecanic-${VERSION_APK}.apk`;
export const ENLACE_APK = `/descargas/${ARCHIVO_APK}`;

/** ¿Se está usando dentro de la app de Android? La app abre la página con este «referrer». */
export function enAppAndroid(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (document.referrer.startsWith(`android-app://${PAQUETE_ANDROID}`)) sessionStorage.setItem(CLAVE, "1");
    return sessionStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

export const esAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

/** Dónde se está usando: en la app de Android, en Chrome de Android o en otro equipo (PC, iPhone). */
export function useDondeEstoy(): "app" | "android" | "otro" | null {
  const [donde, setDonde] = useState<"app" | "android" | "otro" | null>(null);
  useEffect(() => setDonde(enAppAndroid() ? "app" : esAndroid() ? "android" : "otro"), []);
  return donde;
}
