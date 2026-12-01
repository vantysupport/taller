"use client";

import { Save, Tag } from "lucide-react";
import { useMemo, useState } from "react";
import { leerMonto } from "@/lib/cuentas";
import { referencias, sugerir, type Sugerencia } from "@/lib/precios";
import { actualizar, avisar, useTaller } from "@/lib/store";
import { dinero, fechaCorta } from "@/lib/texto";
import type { Orden, Trabajo, Vehiculo } from "@/lib/tipos";

const paraCampo = (n: number | string) => (Number(n) > 0 ? String(Number(n)).replace(".", ",") : "");

function textoNivel(s: Sugerencia, v: Vehiculo): string {
  if (s.nivel === "modelo") return `en ${v.marca} ${v.modelo}`;
  if (s.nivel === "marca") return `en otro ${v.marca}: ${s.ultimo.modelo}`;
  return `en otra marca: ${s.ultimo.marca} ${s.ultimo.modelo}`;
}

/** Lo que se cobró antes por el mismo trabajo. Dice en qué vehículo y cuándo, para saber si sirve. */
function PrecioAnterior({ sugerencia: s, vehiculo, alUsar }: { sugerencia: Sugerencia; vehiculo: Vehiculo; alUsar: (manoObra: string, repuestos: string) => void }) {
  const perfil = useTaller((x) => x.perfil);
  const { desglose, total, fecha, anio } = s.ultimo;
  return (
    <div className="sugerencias precio-anterior">
      <span>La última vez cobraste <strong>{dinero(total, perfil)}</strong> {textoNivel(s, vehiculo)}{anio ? ` ${anio}` : ""}, el {fechaCorta(fecha)}.</span>
      {s.veces > 1 && s.minimo !== s.maximo && <span>Lo has hecho {s.veces} veces, entre {dinero(s.minimo, perfil)} y {dinero(s.maximo, perfil)}.</span>}
      {desglose ? (
        <>
          <span className="suave">Mano de obra: {dinero(desglose.mano_obra, perfil)}. Repuestos: {dinero(desglose.repuestos, perfil)}.</span>
          <button type="button" onClick={() => alUsar(paraCampo(desglose.mano_obra), paraCampo(desglose.repuestos))}>Usar este precio</button>
        </>
      ) : (
        <span className="suave">Fue el precio de toda la visita. No se sabe cuánto fue mano de obra y cuánto repuestos.</span>
      )}
    </div>
  );
}

/** Precio de un trabajo. Al terminarlo, queda como referencia para ese modelo y esa marca. */
export function PrecioTrabajo({ trabajo, orden, vehiculo }: { trabajo: Trabajo; orden: Orden; vehiculo: Vehiculo }) {
  const { ordenes, trabajos, vehiculos, perfil } = useTaller();
  const [abierto, setAbierto] = useState(false);
  const [manoObra, setManoObra] = useState("");
  const [repuestos, setRepuestos] = useState("");
  const [guardando, setGuardando] = useState(false);
  const total = Number(trabajo.mano_obra) + Number(trabajo.repuestos);
  const sugerencia = useMemo(
    () => (abierto ? sugerir(trabajo.titulo, vehiculo, referencias({ ordenes, trabajos, vehiculos }), trabajo.id) : null),
    [abierto, trabajo.titulo, trabajo.id, vehiculo, ordenes, trabajos, vehiculos],
  );

  const abrir = () => {
    setManoObra(paraCampo(trabajo.mano_obra));
    setRepuestos(paraCampo(trabajo.repuestos));
    setAbierto(true);
  };
  const leer = (t: string) => (t.trim() ? leerMonto(t) : 0);
  const a = leer(manoObra);
  const b = leer(repuestos);

  async function guardar() {
    if (a === null || b === null) return avisar("Escribe un monto válido, por ejemplo 25.000", { error: true });
    setGuardando(true);
    const listo = await actualizar("trabajos", trabajo.id, { mano_obra: a, repuestos: b });
    setGuardando(false);
    if (!listo) return;
    setAbierto(false);
    if (a + b > 0) avisar(trabajo.estado === "hecho" ? "Precio guardado como referencia" : "Precio guardado. Será referencia cuando termines el trabajo.");
    else avisar("Se quitó el precio");
  }

  if (!abierto) {
    return (
      <div className="precio">
        {total > 0 ? <span>Precio: <strong>{dinero(total, perfil)}</strong></span> : trabajo.estado === "hecho" && <span className="suave">Falta el precio para guardarlo como referencia.</span>}
        <button type="button" className="boton claro" aria-label={`${total > 0 ? "Cambiar" : "Poner"} el precio de ${trabajo.titulo}`} onClick={abrir}>
          <Tag size={20} /> {total > 0 ? "Cambiar precio" : "Poner precio"}
        </button>
      </div>
    );
  }
  return (
    <form
      className="registro-formulario"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <h3>Precio de este trabajo</h3>
      {sugerencia ? (
        <PrecioAnterior
          sugerencia={sugerencia} vehiculo={vehiculo}
          alUsar={(m, r) => {
            setManoObra(m);
            setRepuestos(r);
          }}
        />
      ) : (
        <p className="suave">No hay precios anteriores del mismo trabajo para comparar.</p>
      )}
      <div className="rejilla">
        <label className="campo"><span>Mano de obra</span><input inputMode="decimal" maxLength={15} value={manoObra} onChange={(e) => setManoObra(e.target.value)} placeholder="Ej.: 25.000" /></label>
        <label className="campo"><span>Repuestos</span><input inputMode="decimal" maxLength={15} value={repuestos} onChange={(e) => setRepuestos(e.target.value)} placeholder="Ej.: 30.000" /></label>
      </div>
      <p aria-live="polite">Total: <strong>{a === null || b === null ? "revisa los montos" : dinero(a + b, perfil)}</strong></p>
      {orden.valor !== null && <p className="suave">El total de esta visita seguirá siendo el precio acordado: {dinero(Number(orden.valor), perfil)}. Puedes cambiarlo en Cobros.</p>}
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando}><Save size={22} /> Guardar precio</button>
        <button type="button" className="boton claro" onClick={() => setAbierto(false)}>No cambiar nada</button>
      </div>
    </form>
  );
}
