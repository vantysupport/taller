"use client";

import { useEffect, useState } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { Titulo } from "@/componentes/Piezas";
import { supabase } from "@/lib/repo";

/*
 * Página de permiso: cuando ChatGPT pide conectarse con el taller, Supabase trae al usuario aquí
 * (con ?authorization_id=…) para que diga si lo permite.
 */

const DESTINOS = ["chatgpt.com", "chat.openai.com"];

function destinoDe(url: string): { host: string; conocido: boolean } {
  try {
    const u = new URL(url);
    return { host: u.hostname, conocido: u.protocol === "https:" && DESTINOS.includes(u.hostname) };
  } catch {
    return { host: "desconocido", conocido: false };
  }
}

type Estado =
  | { tipo: "cargando" }
  | { tipo: "error"; texto: string }
  | { tipo: "pedir"; id: string; cliente: string; destino: { host: string; conocido: boolean }; correo: string }
  | { tipo: "enviando" };

export default function Pagina() {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!supabase) return setEstado({ tipo: "error", texto: "Esto funciona solo con la cuenta del taller, no en el modo de prueba." });
      const id = new URLSearchParams(window.location.search).get("authorization_id") ?? "";
      if (!/^[\w-]{8,200}$/.test(id)) return setEstado({ tipo: "error", texto: "Este enlace no es válido. Vuelve a conectar desde ChatGPT." });
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return;
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
      if (!vivo) return;
      if (error || !data) return setEstado({ tipo: "error", texto: "El permiso ya venció o no existe. Vuelve a conectar desde ChatGPT." });
      if (!("authorization_id" in data)) {
        window.location.assign(data.redirect_url);
        return;
      }
      setEstado({ tipo: "pedir", id: data.authorization_id, cliente: data.client?.name || "Una aplicación", destino: destinoDe(data.redirect_uri), correo: data.user?.email ?? "" });
    })();
    return () => {
      vivo = false;
    };
  }, []);

  async function decidir(id: string, permitir: boolean) {
    if (!supabase) return;
    setEstado({ tipo: "enviando" });
    const r = permitir
      ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (r.error || !r.data) return setEstado({ tipo: "error", texto: "No se pudo guardar tu respuesta. Vuelve a conectar desde ChatGPT." });
    window.location.assign(r.data.redirect_url);
  }

  return (
    <>
      <Titulo>Conectar con ChatGPT</Titulo>
      <section className="panel permiso-oauth">
        {estado.tipo === "cargando" && <p>Revisando el pedido…</p>}
        {estado.tipo === "enviando" && <p>Volviendo a ChatGPT…</p>}
        {estado.tipo === "error" && <p className="error">{estado.texto}</p>}
        {estado.tipo === "pedir" && (
          <>
            <p className="permiso-titulo"><ShieldCheck size={28} aria-hidden="true" /> <strong>{estado.cliente}</strong> quiere conectarse con tu taller</p>
            {estado.correo && <p>Cuenta: {estado.correo}</p>}
            <p>Volverá a: <strong>{estado.destino.host}</strong></p>
            <div className="permiso-columnas">
              <div>
                <h2>Podrá</h2>
                <ul>
                  <li>Ver los vehículos: patente, marca, modelo, motor y kilometraje</li>
                  <li>Ver las visitas, los trabajos y las notas del mecánico</li>
                  <li>Ver los escaneos: códigos de falla, datos en vivo, módulos y análisis</li>
                  <li>Ver tus guías y las ubicaciones de piezas que confirmaste</li>
                  <li>Guardar en la app el análisis que haga de un escaneo</li>
                </ul>
              </div>
              <div>
                <h2>No podrá</h2>
                <ul>
                  <li>Ver nombres, teléfonos ni correos de clientes</li>
                  <li>Ver cobros, pagos ni gastos</li>
                  <li>Cambiar ni borrar ningún otro dato</li>
                </ul>
              </div>
            </div>
            {!estado.destino.conocido && (
              <p className="error">Este pedido no viene de ChatGPT. Por seguridad, solo se puede rechazar.</p>
            )}
            <div className="permiso-acciones">
              {estado.destino.conocido && (
                <button type="button" className="boton" onClick={() => void decidir(estado.id, true)}><Check size={22} /> Permitir</button>
              )}
              <button type="button" className="boton claro" onClick={() => void decidir(estado.id, false)}><X size={22} /> No permitir</button>
            </div>
            <p className="nota">Puedes quitar el permiso cuando quieras en ChatGPT, en Plugins.</p>
          </>
        )}
      </section>
    </>
  );
}
