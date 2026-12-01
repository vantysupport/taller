"use client";

import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/repo";

type Modo = "entrar" | "crear" | "recuperar" | "nueva";

const TITULOS: Record<Modo, [titulo: string, boton: string]> = {
  entrar: ["Entra a tu taller", "Entrar"],
  crear: ["Crea la cuenta de tu taller", "Crear cuenta"],
  recuperar: ["Recupera tu contraseña", "Enviar enlace"],
  nueva: ["Elige una contraseña nueva", "Guardar contraseña"],
};

function traducir(m: string): string {
  if (/invalid login/i.test(m)) return "El correo o la contraseña no coinciden.";
  if (/not confirmed/i.test(m)) return "Falta confirmar tu correo. Revisa tu bandeja de entrada.";
  if (/signups? (?:are )?(?:not allowed|disabled)/i.test(m)) return "La creación de cuentas está cerrada. Entra con la cuenta del taller.";
  if (/already registered/i.test(m)) return "Ese correo ya tiene una cuenta.";
  if (/rate limit|too many|security purposes/i.test(m)) return "Demasiados intentos. Espera unos minutos.";
  if (/password/i.test(m)) return "La contraseña no es válida: usa 8 caracteres o más y que sea distinta de la anterior.";
  if (/fetch|network/i.test(m)) return "No hay conexión a internet.";
  return "No se pudo completar. Inténtalo otra vez.";
}

export function Acceso({ recuperando, alTerminar }: { recuperando: boolean; alTerminar: () => void }) {
  const [elegido, setModo] = useState<Modo>("entrar");
  const modo = recuperando ? "nueva" : elegido;
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cambiar = (m: Modo) => {
    setModo(m);
    setError("");
    setAviso("");
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setOcupado(true);
    setError("");
    setAviso("");
    const volver = window.location.origin;
    try {
      if (modo === "entrar") {
        const r = await supabase.auth.signInWithPassword({ email: correo, password: clave });
        if (r.error) setError(traducir(r.error.message));
      } else if (modo === "crear") {
        const r = await supabase.auth.signUp({ email: correo, password: clave, options: { emailRedirectTo: volver } });
        if (r.error) setError(traducir(r.error.message));
        else if (!r.data.session) setAviso("Te enviamos un correo. Ábrelo para confirmar tu cuenta y luego entra.");
      } else if (modo === "recuperar") {
        const r = await supabase.auth.resetPasswordForEmail(correo, { redirectTo: volver });
        if (r.error) setError(traducir(r.error.message));
        else setAviso("Si ese correo tiene una cuenta, te llegará un enlace para cambiar la contraseña.");
      } else {
        const r = await supabase.auth.updateUser({ password: clave });
        if (r.error) setError(traducir(r.error.message));
        else alTerminar();
      }
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="acceso">
      <div className="acceso-marca">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="repar.mecanic" width={960} height={556} />
      </div>
      <form className="acceso-formulario" onSubmit={enviar}>
        <h1>{TITULOS[modo][0]}</h1>
        {modo === "entrar" && <p className="suave">Entra una vez en cada celular o computador. Este navegador te recordará, salvo que cierres la sesión o borres sus datos. Usa siempre la misma cuenta para ver los mismos datos.</p>}
        {modo !== "nueva" && (
          <label className="campo">
            <span>Correo</span>
            <input type="email" autoComplete="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
          </label>
        )}
        {modo !== "recuperar" && (
          <label className="campo">
            <span>Contraseña</span>
            <input
              type="password" required minLength={modo === "entrar" ? undefined : 8} value={clave} onChange={(e) => setClave(e.target.value)}
              autoComplete={modo === "entrar" ? "current-password" : "new-password"}
            />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {aviso && <p className="nota" role="status">{aviso}</p>}
        <button type="submit" className="boton grande" disabled={ocupado}>{ocupado ? "Un momento…" : TITULOS[modo][1]}</button>
        <div className="fila-botones">
          {modo === "entrar" && <button type="button" className="boton texto" onClick={() => cambiar("crear")}>Crear cuenta</button>}
          {modo === "entrar" && <button type="button" className="boton texto" onClick={() => cambiar("recuperar")}>Olvidé mi contraseña</button>}
          {(modo === "crear" || modo === "recuperar") && <button type="button" className="boton texto" onClick={() => cambiar("entrar")}>Ya tengo cuenta</button>}
        </div>
      </form>
    </main>
  );
}
