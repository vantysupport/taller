"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { filtrarOpciones, opcionExacta, type Opcion } from "@/lib/opciones";

/** Más opciones que estas no se recorren a mano: conviene escribir para buscar. */
const MAXIMO = 250;

interface Props {
  etiqueta: string;
  ocultarEtiqueta?: boolean;
  valor: string;
  opciones: (string | Opcion)[];
  /** Valores que se muestran primero cuando no se está buscando. */
  destacadas?: string[];
  tituloDestacadas?: string;
  alCambiar: (valor: string) => void;
  /** Se llama al elegir una opción o salir del campo. */
  alTerminar?: (valor: string) => void;
  /** Solo permite valores de la lista. */
  estricto?: boolean;
  placeholder?: string;
  mensajeVacio?: string;
  inputMode?: "text" | "numeric";
  maxLength?: number;
}

/**
 * Lista desplegable con búsqueda. Se dibuja dentro de la página y siempre queda pegada al campo.
 * Reemplaza a <datalist> y <select>, cuyas ventanas dibuja el navegador y pueden aparecer desplazadas.
 */
export function Combo({
  etiqueta, ocultarEtiqueta = false, valor, opciones, destacadas, tituloDestacadas = "Frecuentes", alCambiar, alTerminar,
  estricto = false, placeholder, mensajeVacio = "No hay coincidencias", inputMode, maxLength,
}: Props) {
  const id = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [haciaArriba, setHaciaArriba] = useState(false);
  const [activa, setActiva] = useState(-1);
  // null: todavía no se escribió nada desde que se abrió, así que se muestran todas.
  const [busqueda, setBusqueda] = useState<string | null>(null);

  const todas = useMemo<Opcion[]>(() => opciones.map((o) => (typeof o === "string" ? { valor: o, texto: o } : o)), [opciones]);
  const elegida = todas.find((o) => o.valor === valor);

  const { visibles, cuantasDestacadas, recortadas } = useMemo(() => {
    let ordenadas = filtrarOpciones(todas, busqueda ?? "");
    let cuantas = 0;
    if (!busqueda?.trim() && destacadas?.length) {
      const primero = destacadas.flatMap((d) => ordenadas.find((o) => o.valor === d) ?? []);
      // Si son todas, separarlas en dos grupos no aporta nada.
      if (primero.length < ordenadas.length) {
        cuantas = primero.length;
        ordenadas = [...primero, ...ordenadas.filter((o) => !primero.includes(o))];
      }
    }
    return { visibles: ordenadas.slice(0, MAXIMO), cuantasDestacadas: cuantas, recortadas: ordenadas.length > MAXIMO };
  }, [todas, busqueda, destacadas]);

  useEffect(() => {
    if (abierto && activa >= 0) document.getElementById(`${id}-${activa}`)?.scrollIntoView({ block: "nearest" });
  }, [abierto, activa, id]);

  const abrir = (inicial = visibles.findIndex((o) => o.valor === valor)) => {
    const r = entrada.current?.getBoundingClientRect();
    if (r) {
      const abajo = window.innerHeight - r.bottom;
      setHaciaArriba(abajo < 320 && r.top > abajo);
    }
    setActiva(inicial);
    setAbierto(true);
  };
  const cerrar = () => {
    setAbierto(false);
    setBusqueda(null);
    setActiva(-1);
  };
  const elegir = (o: Opcion) => {
    alCambiar(o.valor);
    alTerminar?.(o.valor);
    cerrar();
  };

  const alSalir = () => {
    cerrar();
    if (estricto) return;
    // "toyota" queda como "Toyota" para que coincida con el catálogo.
    const final = opcionExacta(todas, valor)?.valor ?? valor;
    if (final !== valor) alCambiar(final);
    alTerminar?.(final);
  };

  const alTeclear = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!abierto) return abrir();
      const paso = e.key === "ArrowDown" ? 1 : -1;
      setActiva((a) => Math.max(0, Math.min(visibles.length - 1, a + paso)));
    } else if (e.key === "Enter" && abierto) {
      // Con la lista abierta, Enter elige y no envía el formulario.
      e.preventDefault();
      if (visibles[activa]) elegir(visibles[activa]);
      else cerrar();
    } else if (e.key === "Escape" && abierto) {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    }
  };

  return (
    <div className="campo">
      <label htmlFor={id} className={ocultarEtiqueta ? "solo-lector" : "combo-etiqueta"}>{etiqueta}</label>
      <div className="combo">
        <input
          ref={entrada} id={id} role="combobox" type="text" autoComplete="off" spellCheck={false} inputMode={inputMode} maxLength={maxLength}
          aria-expanded={abierto} aria-controls={`${id}-lista`} aria-autocomplete="list" aria-activedescendant={abierto && activa >= 0 ? `${id}-${activa}` : undefined}
          placeholder={placeholder}
          value={estricto ? (busqueda ?? elegida?.texto ?? "") : valor}
          onChange={(e) => {
            const escrito = e.target.value;
            setBusqueda(escrito);
            if (!estricto) alCambiar(escrito);
            abrir(escrito.trim() ? 0 : -1);
          }}
          onClick={() => {
            if (abierto) return;
            abrir();
            // En las listas cerradas, lo siguiente que se escriba reemplaza el texto y busca.
            if (estricto) entrada.current?.select();
          }}
          onKeyDown={alTeclear}
          onBlur={alSalir}
        />
        <button
          type="button" className="combo-flecha" tabIndex={-1} aria-label={abierto ? "Cerrar la lista" : "Abrir la lista"}
          // Evita que el campo pierda el foco al tocar la flecha.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            entrada.current?.focus();
            if (abierto) cerrar();
            else abrir();
          }}
        >
          <ChevronDown size={18} aria-hidden="true" />
        </button>

        {abierto && (
          <div className={haciaArriba ? "combo-panel arriba" : "combo-panel"} onPointerDown={(e) => e.preventDefault()}>
            <div ref={lista} id={`${id}-lista`} role="listbox" aria-label={etiqueta} className="combo-lista">
              {visibles.map((o, i) => (
                <div key={o.valor} role="presentation">
                  {cuantasDestacadas > 0 && (i === 0 || i === cuantasDestacadas) && (
                    <p className="combo-grupo" role="presentation">{i === 0 ? tituloDestacadas : "Todas"}</p>
                  )}
                  <div
                    id={`${id}-${i}`} role="option" aria-selected={o.valor === valor} className={i === activa ? "combo-opcion activa" : "combo-opcion"}
                    onClick={() => elegir(o)} onPointerMove={() => i !== activa && setActiva(i)}
                  >
                    <span>{o.texto}</span>
                    {o.valor === valor && <Check size={16} aria-hidden="true" />}
                  </div>
                </div>
              ))}
            </div>
            {visibles.length === 0 && <p className="combo-mensaje" role="status">{mensajeVacio}</p>}
            {recortadas && <p className="combo-mensaje">Escribe para ver más resultados</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Igual que Combo, pero guarda al elegir o salir del campo y no con cada letra. */
export function CampoOpciones({ etiqueta, valor, opciones, alGuardar }: {
  etiqueta: string;
  valor: string;
  opciones: string[];
  alGuardar: (v: string) => void;
}) {
  const [local, setLocal] = useState(valor);
  useEffect(() => setLocal(valor), [valor]);
  return (
    <Combo
      etiqueta={etiqueta} valor={local} opciones={opciones} alCambiar={setLocal} alTerminar={(v) => v !== valor && alGuardar(v)}
      mensajeVacio="No está en la lista. Puedes escribirlo igual."
    />
  );
}
