"use client";

import { useEffect, useMemo, useState } from "react";
import { claveNota, useBorrador } from "@/lib/borradores";
import { estaActiva } from "@/lib/busqueda";
import { detectarCobro } from "@/lib/cuentas";
import { avisar, publicar, registrarCobro, useTaller } from "@/lib/store";
import { dinero, placaBonita } from "@/lib/texto";
import { NOMBRE_METODO } from "@/lib/tipos";
import { Combo } from "./Combo";
import { EditorNota, type NotaEscrita } from "./EditorNota";

/** Cuenta lo que se hizo. Sin `ordenId`, también pide elegir el vehículo. */
export function NotaDelDia({ ordenId, alPublicar }: { ordenId?: string; alPublicar?: (ordenId: string) => void }) {
  const { ordenes, vehiculos, clientes, perfil } = useTaller();
  const clave = claveNota(ordenId);
  const { texto } = useBorrador(clave);
  const [elegida, setElegida] = useState("");
  const [conCobro, setConCobro] = useState(false);

  useEffect(() => setConCobro(false), [clave]);

  const opciones = useMemo(() => {
    if (ordenId) return [];
    return [...ordenes]
      .filter((o) => o.estado !== "cancelado")
      .sort((a, b) => Number(estaActiva(b)) - Number(estaActiva(a)) || b.numero - a.numero)
      .map((o) => {
        const v = vehiculos.find((x) => x.id === o.vehiculo_id);
        const c = clientes.find((x) => x.id === o.cliente_id);
        return { valor: o.id, texto: [v?.placa && placaBonita(v.placa), v && `${v.marca} ${v.modelo}`, c?.nombre, `Orden ${o.numero}`].filter(Boolean).join(" · ") };
      });
  }, [ordenId, ordenes, vehiculos, clientes]);

  const destino = ordenId ?? (opciones.some((o) => o.valor === elegida) ? elegida : "");
  const cobro = useMemo(() => detectarCobro(texto), [texto]);

  async function guardar(nota: NotaEscrita): Promise<boolean> {
    if (!destino) {
      avisar("Elige el vehículo", { error: true });
      return false;
    }
    if (!(await publicar(destino, nota))) return false;
    if (cobro && conCobro) await registrarCobro(destino, { monto: cobro.monto, metodo: cobro.metodo, creado_en: nota.creado_en });
    setConCobro(false);
    alPublicar?.(destino);
    return true;
  }

  if (!ordenId && !opciones.length) return <p className="suave">Primero crea un ingreso. Después podrás anotar lo que hiciste.</p>;
  return (
    <section className="nota-dia">
      <h2>Anotar lo que se hizo</h2>
      <EditorNota key={clave} clave={clave} pregunta="¿Qué se hizo en el vehículo?" dictar="Dictar lo que se hizo" boton="Guardar nota" alGuardar={guardar}>
        {!ordenId && <Combo etiqueta="¿De qué vehículo es?" estricto placeholder="Patente, auto o nombre" valor={destino} opciones={opciones} alCambiar={setElegida} />}
        {cobro && (
          <label className="casilla">
            <input type="checkbox" checked={conCobro} onChange={(e) => setConCobro(e.target.checked)} />
            Registrar también el cobro de {dinero(cobro.monto, perfil)} ({NOMBRE_METODO[cobro.metodo].toLowerCase()})
          </label>
        )}
      </EditorNota>
    </section>
  );
}
