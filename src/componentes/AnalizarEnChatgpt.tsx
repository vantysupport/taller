"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, MessageSquareShare } from "lucide-react";
import { leerAnalisis, type AnalisisEscaner } from "@/lib/escaner";
import { supabase } from "@/lib/repo";
import { avisar } from "@/lib/store";

/*
 * Analizar con ChatGPT, sin API de pago: el escaneo se guarda, se abre ChatGPT con el pedido escrito,
 * ChatGPT lee el escaneo por el conector repar.mecanic (MCP), lo analiza con la cuenta Plus del taller
 * y lo guarda de vuelta. Aquí se espera ese análisis y se muestra apenas llega.
 */

const ESPERA_MS = 20 * 60_000;
const CADA_MS = 5000;

export function pedidoParaChatgpt(id: string, vehiculo: string): string {
  return `Usa repar.mecanic: abre el escaneo ${id}${vehiculo ? ` (${vehiculo})` : ""} con ver_escaneo, analízalo a fondo siguiendo sus reglas y guarda el resultado con guardar_analisis para que aparezca en la app.`;
}

export function AnalizarEnChatgpt({ guardado, guardar, vehiculo, analisis, alLlegar, deshabilitado }: {
  /** Id del escaneo si ya está guardado. */
  guardado: string | null;
  /** Guarda el escaneo y devuelve su id. */
  guardar: () => Promise<string | null>;
  vehiculo: string;
  analisis: AnalisisEscaner | null;
  alLlegar: (a: AnalisisEscaner) => void;
  deshabilitado?: boolean;
}) {
  const [esperando, setEsperando] = useState<string | null>(null);
  const [pedido, setPedido] = useState("");
  const previo = useRef("");

  // Mientras ChatGPT trabaja, se revisa cada pocos segundos y al volver a la app.
  useEffect(() => {
    if (!esperando || !supabase) return;
    const db = supabase;
    const hasta = Date.now() + ESPERA_MS;
    let activo = true;
    const revisar = async () => {
      if (!activo) return;
      if (Date.now() > hasta) {
        setEsperando(null);
        return;
      }
      const { data } = await db.from("escaneos").select("analisis").eq("id", esperando).maybeSingle();
      const a = leerAnalisis(data?.analisis);
      if (activo && a && a.motor === "chatgpt" && JSON.stringify(a) !== previo.current) {
        activo = false;
        setEsperando(null);
        alLlegar(a);
        avisar("Llegó el análisis de ChatGPT.");
      }
    };
    const reloj = window.setInterval(() => void revisar(), CADA_MS);
    const alVolver = () => document.visibilityState === "visible" && void revisar();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      activo = false;
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [esperando, alLlegar]);

  if (!supabase) return null;

  async function abrir() {
    // La pestaña se abre ya, con el toque: si se abre después de guardar, el navegador la bloquea.
    const pestana = window.open("about:blank", "_blank");
    const id = guardado ?? (await guardar());
    if (!id) {
      pestana?.close();
      avisar("No se pudo guardar el escaneo para enviarlo a ChatGPT.", { error: true });
      return;
    }
    const texto = pedidoParaChatgpt(id, vehiculo);
    setPedido(texto);
    previo.current = analisis ? JSON.stringify(leerAnalisis(analisis)) : "";
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      // Sin permiso para copiar: el pedido queda escrito abajo y en el enlace.
    }
    const url = `https://chatgpt.com/?q=${encodeURIComponent(texto)}`;
    if (pestana) pestana.location.href = url;
    else window.open(url, "_blank");
    setEsperando(id);
  }

  return (
    <div className="chatgpt-envio solo-pantalla">
      {esperando ? (
        <>
          <p className="cargando"><LoaderCircle size={22} className="girando" aria-hidden="true" /> Esperando el análisis de ChatGPT… Aparece aquí solo cuando ChatGPT lo guarde.</p>
          <p className="suave">Si en ChatGPT el pedido no aparece escrito, pégalo (ya está copiado). En ChatGPT, repar.mecanic debe estar elegido en el botón «+».</p>
          {pedido && <p className="chatgpt-pedido">{pedido}</p>}
          <button type="button" className="boton claro" onClick={() => setEsperando(null)}>Dejar de esperar</button>
        </>
      ) : (
        <button type="button" className="boton claro" disabled={deshabilitado} onClick={() => void abrir()}>
          <MessageSquareShare size={22} /> {analisis ? "Analizar de nuevo con ChatGPT" : "Analizar con ChatGPT"}
        </button>
      )}
    </div>
  );
}
