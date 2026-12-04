"use client";

import { CircleHelp, LogOut } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AjusteIA } from "@/componentes/AjusteIA";
import { AjusteLetra } from "@/componentes/AjusteLetra";
import { AjustePalabra } from "@/componentes/AjustePalabra";
import { AjusteVoz } from "@/componentes/AjusteVoz";
import { Titulo } from "@/componentes/Piezas";
import { supabase } from "@/lib/repo";
import { cargarIndice, type IndiceSII } from "@/lib/sii";
import { avisar, guardarPerfil, useTaller } from "@/lib/store";
import { miles } from "@/lib/texto";
import type { Perfil } from "@/lib/tipos";

export default function Pagina() {
  const perfil = useTaller((s) => s.perfil);
  const correo = useTaller((s) => s.correo);
  const [datos, setDatos] = useState(perfil);
  const [indice, setIndice] = useState<IndiceSII | null>(null);

  useEffect(() => {
    cargarIndice().then(setIndice, () => {});
  }, []);

  const campo = (clave: Exclude<keyof Perfil, "moneda" | "decimales">) => ({
    value: datos[clave],
    onChange: (e: { target: { value: string } }) => setDatos({ ...datos, [clave]: e.target.value }),
  });

  async function guardar(e: FormEvent) {
    e.preventDefault();
    await guardarPerfil({ ...datos, nombre_taller: datos.nombre_taller.trim() });
  }

  return (
    <>
      <Titulo acciones={<Link href="/ayuda" className="boton claro"><CircleHelp size={18} /> Cómo se usa</Link>}>Ajustes</Titulo>
      <AjusteLetra />
      <AjusteVoz />
      <AjustePalabra />
      <form className="panel" onSubmit={guardar}>
        <h2>Datos del taller</h2>
        <p className="suave">Aparecen en la orden impresa y en los mensajes de WhatsApp. Los montos están en pesos chilenos.</p>
        <div className="rejilla">
          <label className="campo"><span>Nombre</span><input required maxLength={120} {...campo("nombre_taller")} /></label>
          <label className="campo"><span>Teléfono</span><input maxLength={40} inputMode="tel" {...campo("telefono")} /></label>
          <label className="campo"><span>Dirección</span><input maxLength={200} {...campo("direccion")} /></label>
          <label className="campo"><span>Prefijo del país</span><input required inputMode="numeric" pattern="[0-9]{1,4}" title="Solo números, por ejemplo 56" {...campo("prefijo_pais")} /></label>
        </div>
        <button type="submit" className="boton">Guardar</button>
      </form>

      <AjusteIA />

      <section className="panel">
        <h2>Catálogo y fotos</h2>
        {indice && (
          <p>
            {miles(indice.versiones)} versiones de {miles(indice.modelos)} modelos y {indice.marcas.length} marcas, según las nóminas de tasación del
            Servicio de Impuestos Internos. Llega hasta el año {indice.anioMaximo}. No incluye motos ni remolques, y no todas las versiones traen todos los datos.
          </p>
        )}
        <p className="suave">
          Las fotos referenciales vienen de Wikimedia Commons, con su autor y licencia. Para buscarlas se envían a Wikimedia la marca y el modelo, sin datos del
          cliente ni patente. Como toda web, Wikimedia recibe la dirección IP del equipo.
        </p>
        <p className="suave">Sin la IA, el dictado usa el reconocimiento de voz del navegador. Según el navegador, el audio puede procesarse en servidores de su fabricante.</p>
      </section>

      {supabase && (
        <section className="panel">
          <h2>Cuenta</h2>
          <p>{correo}</p>
          <button
            type="button" className="boton claro"
            onClick={async () => {
              const { error } = await supabase!.auth.signOut({ scope: "local" });
              if (error) avisar("No se pudo cerrar la sesión", { error: true });
            }}
          >
            <LogOut size={18} /> Cerrar sesión
          </button>
        </section>
      )}
    </>
  );
}
