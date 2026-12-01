"use client";

import { Globe, Info, Sparkles } from "lucide-react";
import { useEffect } from "react";
import { activarApoyo, consultarApoyo, permitirInternet, useApoyo } from "@/lib/apoyo";
import { modoDemo } from "@/lib/store";

export function AjusteIA() {
  const { disponible, activa, internet } = useApoyo();
  useEffect(() => void consultarApoyo(), []);

  return (
    <section className="panel">
      <h2>IA de apoyo</h2>
      <p>Usa Groq para transcribir lo que dictas, entender frases largas, leer fotos, resumir el historial de cada vehículo y responder preguntas generales. Puede buscar en internet y mostrar las páginas que usó. Si no está disponible, el asistente sigue en modo básico.</p>
      {disponible ? (
        <>
          <button type="button" className={`boton ${activa ? "" : "claro"}`} aria-pressed={activa} onClick={() => activarApoyo(!activa)}>
            <Sparkles size={18} /> {activa ? "IA activada" : "IA desactivada"}
          </button>
          {activa && (
            <button type="button" className={`boton ${internet ? "" : "claro"}`} aria-pressed={internet} onClick={() => permitirInternet(!internet)}>
              <Globe size={18} /> {internet ? "Búsqueda en internet activada" : "Búsqueda en internet desactivada"}
            </button>
          )}
          <p className="suave">Toca el primer botón para {activa ? "desactivarla" : "activarla"}. Se guarda solo en este equipo.</p>
        </>
      ) : (
        <p className="sello">
          <Info size={16} />{" "}
          {disponible === null
            ? "Consultando…"
            : modoDemo
              ? "No disponible. Falta la clave de Groq. En modo demo, la IA solo funciona con npm run dev en este equipo."
              : "No disponible. Falta la clave de Groq en el servidor."}
        </p>
      )}
      <p className="suave">
        Cuando está activada, se envía a Groq el audio que dictas. Si hace falta entender una frase, también se envían su texto y, dentro de una orden, el
        vehículo, el estado, el motivo y los trabajos. Pueden incluir nombres o teléfonos si los dices o los escribiste ahí. La lista de clientes no se envía.
        Para el resumen, se envían las fechas, los diagnósticos, los trabajos terminados y las notas. No se envía lo pendiente. No se envían los datos del
        cliente ni la patente, salvo que los escribas en esos textos. Se pide uno nuevo después de los cambios o al abrir un vehículo que no lo tiene al día.
        Para responder preguntas generales, se envía a Groq la pregunta. No se envían los montos ni la lista de clientes. Si preguntas por un vehículo registrado, también se envían su marca, modelo, año, motor y combustible. Para buscar en internet, Groq usa Exa. Antes de buscar, la app quita las patentes,
        los VIN, los teléfonos, los correos y los RUT que reconoce, y los nombres completos de tus clientes registrados. Algunas preguntas se envían completas a Groq para entenderlas. El filtro puede no detectar todo: evita decir datos personales.
        Las fotos solo se envían si las agregas desde el asistente o con «Llenar con una foto». Se reducen y se les quitan los datos ocultos, como la ubicación, pero pueden mostrar patentes o personas.
      </p>
      <p className="suave">
        Groq procesa los datos en Estados Unidos. Normalmente no los guarda, pero puede conservarlos hasta 30 días para investigar fallas o abusos. Puedes
        cambiarlo en{" "}
        <a href="https://console.groq.com/settings/data-controls" target="_blank" rel="noopener noreferrer">los controles de datos de Groq</a>.
      </p>
      <p className="suave">La IA puede equivocarse. No puede guardar, borrar ni cancelar órdenes: la orden se crea solo cuando tú lo confirmas. Lo que ve en una foto también se confirma antes de agregarlo, y no reemplaza el diagnóstico ni el manual.</p>
    </section>
  );
}
