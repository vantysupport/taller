"use client";

import { Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { cuentaDeOrden, leerMonto, sumaTrabajos } from "@/lib/cuentas";
import { actualizar, avisar, borrar, registrarCobro, useTaller } from "@/lib/store";
import { deCampoFecha, dinero, fechaCorta, fechaHora, paraCampoFecha } from "@/lib/texto";
import { METODOS_PAGO, NOMBRE_METODO, type MetodoPago, type Orden, type Pago, type Perfil } from "@/lib/tipos";
import { Combo } from "./Combo";
import { CampoTexto } from "./Piezas";

const METODOS = METODOS_PAGO.map((m) => ({ valor: m, texto: NOMBRE_METODO[m] }));
const paraCampo = (n: number | string) => String(Number(n)).replace(".", ",");

type DatosPago = { monto: number; metodo: MetodoPago; nota: string | null; creado_en: string };

function FormularioPago({ inicial, boton, alGuardar, alCancelar, alEliminar }: {
  inicial: { monto: string; metodo: MetodoPago; nota: string; creado_en: string };
  boton: string;
  alGuardar: (p: DatosPago) => Promise<boolean>;
  alCancelar: () => void;
  alEliminar?: () => void;
}) {
  const campoInicial = paraCampoFecha(inicial.creado_en);
  const [monto, setMonto] = useState(inicial.monto);
  const [metodo, setMetodo] = useState<MetodoPago>(inicial.metodo);
  const [nota, setNota] = useState(inicial.nota);
  const [campo, setCampo] = useState(campoInicial);
  const [guardando, setGuardando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const n = leerMonto(monto);
    if (!n) return avisar("Escribe un monto válido, por ejemplo 50.000", { error: true });
    const creado_en = campo === campoInicial ? inicial.creado_en : deCampoFecha(campo);
    if (!creado_en) return avisar("Escribe una fecha y una hora válidas", { error: true });
    if (Date.parse(creado_en) > Date.now() + 60_000) return avisar("La fecha no puede ser futura", { error: true });
    setGuardando(true);
    if (!(await alGuardar({ monto: n, metodo, nota: nota.trim() || null, creado_en }))) setGuardando(false);
  }

  return (
    <form className="registro-formulario" onSubmit={enviar}>
      <div className="rejilla">
        <label className="campo"><span>Monto</span><input autoFocus required inputMode="decimal" maxLength={15} value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="50.000" /></label>
        <Combo etiqueta="Medio de pago" estricto valor={metodo} opciones={METODOS} alCambiar={(m) => setMetodo(m as MetodoPago)} />
        <label className="campo"><span>Fecha y hora</span><input type="datetime-local" required value={campo} onChange={(e) => setCampo(e.target.value)} /></label>
        <label className="campo"><span>Nota (opcional)</span><input maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      </div>
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando || !monto.trim()}><Save size={18} /> {boton}</button>
        <button type="button" className="boton claro" onClick={alCancelar}>No cambiar nada</button>
        {alEliminar && <button type="button" className="boton peligro" onClick={alEliminar}><Trash2 size={20} /> Eliminar</button>}
      </div>
    </form>
  );
}

export function FilaPago({ pago, perfil, conTipo = false, children }: { pago: Pago; perfil: Perfil; conTipo?: boolean; children?: React.ReactNode }) {
  const [editando, setEditando] = useState(false);
  const monto = dinero(Number(pago.monto), perfil);
  if (editando) {
    return (
      <li>
        <FormularioPago
          inicial={{ monto: paraCampo(pago.monto), metodo: pago.metodo, nota: pago.nota ?? "", creado_en: pago.creado_en }}
          boton="Guardar" alCancelar={() => setEditando(false)}
          alEliminar={() => window.confirm(`¿Eliminar el cobro de ${monto}? No se puede recuperar.`) && void borrar("pagos", pago.id)}
          alGuardar={async (p) => {
            const listo = await actualizar("pagos", pago.id, p);
            if (listo) setEditando(false);
            return listo;
          }}
        />
      </li>
    );
  }
  return (
    <li className="pago">
      <div>
        {children}
        {conTipo && <><span className="insignia movimiento-cobro">Cobro</span>{" "}</>}
        <strong>{monto}</strong> <span>{NOMBRE_METODO[pago.metodo]}</span>
        <small className="suave">{fechaHora(pago.creado_en)}{pago.nota ? ` · ${pago.nota}` : ""}</small>
      </div>
      <button type="button" className="boton texto" aria-label={`Editar el cobro de ${monto}`} onClick={() => setEditando(true)}><Pencil size={19} /> Editar</button>
    </li>
  );
}

/** Valor, pagos y saldo de una orden. */
export function Cobros({ orden }: { orden: Orden }) {
  const { trabajos: todos, pagos: todosPagos, eventos, perfil } = useTaller();
  const [agregando, setAgregando] = useState<string | null>(null);
  const trabajos = todos.filter((t) => t.orden_id === orden.id);
  const pagos = todosPagos.filter((p) => p.orden_id === orden.id).sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en));
  const cuenta = cuentaDeOrden(orden, { trabajos, pagos, eventos });
  const adicionales = eventos.filter((e) => e.orden_id === orden.id && e.precio).sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en));
  const deTrabajos = sumaTrabajos(trabajos);

  return (
    <section className="panel" id="cobros">
      <h2>Cobros</h2>
      <dl className="cuentas">
        <div><dt>Total</dt><dd>{cuenta.total > 0 ? dinero(cuenta.total, perfil) : "Sin precio"}</dd></div>
        <div><dt>Pagado</dt><dd>{dinero(cuenta.pagado, perfil)}</dd></div>
        <div className="destacado"><dt>{cuenta.saldo < 0 && cuenta.total > 0 ? "A favor" : "Falta"}</dt><dd>{cuenta.total > 0 ? dinero(Math.abs(cuenta.saldo), perfil) : "–"}</dd></div>
      </dl>
      {agregando !== null ? (
        <FormularioPago
          inicial={{ monto: cuenta.saldo > 0 ? paraCampo(cuenta.saldo) : "", metodo: "efectivo", nota: "", creado_en: agregando }}
          boton="Registrar" alCancelar={() => setAgregando(null)}
          alGuardar={async (p) => {
            const listo = await registrarCobro(orden.id, p);
            if (listo) setAgregando(null);
            return listo;
          }}
        />
      ) : (
        <button type="button" className="boton grande" onClick={() => setAgregando(new Date().toISOString())}><Plus size={24} /> Registrar un pago</button>
      )}
      {pagos.length > 0 && <ul className="pagos">{pagos.map((p) => <FilaPago key={p.id} pago={p} perfil={perfil} />)}</ul>}
      {adicionales.length > 0 && (
        <div className="adicionales">
          <h3>Precios adicionales del historial: {dinero(cuenta.adicional, perfil)}</h3>
          <ul>
            {adicionales.map((e) => (
              <li key={e.id}><span>{e.texto.length > 90 ? `${e.texto.slice(0, 90)}…` : e.texto} <small className="suave">{fechaCorta(e.creado_en)}</small></span><strong>{dinero(Number(e.precio), perfil)}</strong></li>
            ))}
          </ul>
          <p className="suave">Ya están sumados al total. Para cambiarlos, edita la nota en Historial.</p>
        </div>
      )}
      <CampoTexto
        etiqueta={adicionales.length ? "Precio acordado, sin los adicionales" : "Precio total acordado"} inputMode="numeric" placeholder={deTrabajos > 0 ? `Suma de los trabajos: ${dinero(deTrabajos, perfil)}` : "Ej.: 150.000"}
        valor={orden.valor === null ? "" : paraCampo(orden.valor)}
        alGuardar={(v) => {
          const n = v.trim() ? leerMonto(v) : null;
          if (v.trim() && n === null) return avisar("Escribe un monto válido, por ejemplo 150.000", { error: true });
          void actualizar("ordenes", orden.id, { valor: n });
        }}
      />
      <p className="suave">Si lo dejas vacío, se suman los precios de los trabajos. Los precios adicionales del historial se suman aparte. Para tener referencias después, pon también el precio de cada trabajo.</p>
    </section>
  );
}
