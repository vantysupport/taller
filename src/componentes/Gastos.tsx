"use client";

import { Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { estaActiva } from "@/lib/busqueda";
import { leerMonto, sumaPagos } from "@/lib/cuentas";
import { categoriaDe, MAX_DETALLE } from "@/lib/gastos";
import { actualizar, avisar, borrar, registrarGasto, useTaller } from "@/lib/store";
import { capitalizar, deCampoFecha, dinero, fechaHora, paraCampoFecha, placaBonita } from "@/lib/texto";
import { CATEGORIAS_GASTO, NOMBRE_CATEGORIA, type CategoriaGasto, type Gasto, type Orden } from "@/lib/tipos";
import { Combo } from "./Combo";
import { Dictar } from "./Dictar";

const TIPOS = CATEGORIAS_GASTO.map((c) => ({ valor: c, texto: NOMBRE_CATEGORIA[c] }));
const NINGUNO = "ninguno";

type DatosGasto = Omit<Gasto, "id">;

function FormularioGasto({ inicial, boton, alGuardar, alCancelar, alEliminar }: {
  inicial: Omit<DatosGasto, "monto" | "categoria"> & { monto: string; categoria: CategoriaGasto | null };
  boton: string;
  alGuardar: (g: DatosGasto) => Promise<boolean>;
  alCancelar: () => void;
  alEliminar?: () => void;
}) {
  const { ordenes, vehiculos, clientes } = useTaller();
  const campoInicial = paraCampoFecha(inicial.creado_en);
  const [monto, setMonto] = useState(inicial.monto);
  const [detalle, setDetalle] = useState(inicial.detalle);
  /** null: se propone según lo que se escribe. */
  const [elegida, setElegida] = useState(inicial.categoria);
  const [orden, setOrden] = useState(inicial.orden_id ?? NINGUNO);
  const [campo, setCampo] = useState(campoInicial);
  const [guardando, setGuardando] = useState(false);
  const categoria = elegida ?? categoriaDe(detalle);

  const opciones = useMemo(
    () => [
      { valor: NINGUNO, texto: "Ninguno, es del taller" },
      ...[...ordenes]
        .filter((o) => o.estado !== "cancelado" || o.id === inicial.orden_id)
        .sort((a, b) => Number(estaActiva(b)) - Number(estaActiva(a)) || b.numero - a.numero)
        .map((o) => {
          const v = vehiculos.find((x) => x.id === o.vehiculo_id);
          const c = clientes.find((x) => x.id === o.cliente_id);
          return { valor: o.id, texto: [v?.placa && placaBonita(v.placa), v && `${v.marca} ${v.modelo}`, c?.nombre, `Orden ${o.numero}`].filter(Boolean).join(" · ") };
        }),
    ],
    [ordenes, vehiculos, clientes, inicial.orden_id],
  );

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    const n = leerMonto(monto);
    if (!n) return avisar("Escribe un monto válido, por ejemplo 20.000", { error: true });
    if (!detalle.trim()) return avisar("Escribe en qué gastaste", { error: true });
    const creado_en = campo === campoInicial ? inicial.creado_en : deCampoFecha(campo);
    if (!creado_en) return avisar("Escribe una fecha y una hora válidas", { error: true });
    if (Date.parse(creado_en) > Date.now() + 60_000) return avisar("La fecha no puede ser futura", { error: true });
    setGuardando(true);
    const listo = await alGuardar({ monto: n, detalle: capitalizar(detalle.trim()).slice(0, MAX_DETALLE), categoria, creado_en, orden_id: orden === NINGUNO ? null : orden });
    if (!listo) setGuardando(false);
  }

  return (
    <form className="registro-formulario" onSubmit={enviar}>
      <label className="campo"><span>¿Cuánto gastaste?</span><input autoFocus required inputMode="numeric" maxLength={15} value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="20.000" /></label>
      <div className="gasto-detalle">
        <label className="campo"><span>¿En qué?</span><input required maxLength={MAX_DETALLE} value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Ej.: filtro de aceite" /></label>
        <Dictar compacto etiqueta="Dictar en qué gastaste" alTexto={(t) => setDetalle(t.replace(/[.\s]+$/, "").slice(0, MAX_DETALLE))} />
      </div>
      <div className="rejilla">
        <Combo etiqueta="Tipo de gasto" estricto valor={categoria} opciones={TIPOS} alCambiar={(c) => setElegida(c as CategoriaGasto)} />
        <label className="campo"><span>Fecha y hora</span><input type="datetime-local" required value={campo} onChange={(e) => setCampo(e.target.value)} /></label>
      </div>
      <Combo etiqueta="¿Para qué vehículo? (opcional)" estricto placeholder="Patente, auto o nombre" valor={orden} opciones={opciones} alCambiar={setOrden} />
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando || !monto.trim() || !detalle.trim()}><Save size={20} /> {boton}</button>
        <button type="button" className="boton claro" disabled={guardando} onClick={alCancelar}>No cambiar nada</button>
        {alEliminar && <button type="button" className="boton peligro" disabled={guardando} onClick={alEliminar}><Trash2 size={20} /> Eliminar</button>}
      </div>
    </form>
  );
}

/** Botón que abre el formulario para anotar un gasto. */
export function NuevoGasto({ ordenId = null, claro = false }: { ordenId?: string | null; claro?: boolean }) {
  const [desde, setDesde] = useState<string | null>(null);
  if (desde === null) {
    return <button type="button" className={`boton ${claro ? "claro" : "grande"}`} onClick={() => setDesde(new Date().toISOString())}><Plus size={24} /> Anotar un gasto</button>;
  }
  return (
    <FormularioGasto
      inicial={{ monto: "", detalle: "", categoria: null, orden_id: ordenId, creado_en: desde }} boton="Guardar gasto" alCancelar={() => setDesde(null)}
      alGuardar={async (g) => {
        const listo = await registrarGasto(g);
        if (listo) setDesde(null);
        return listo;
      }}
    />
  );
}

export function FilaGasto({ gasto, conTipo = false, children }: { gasto: Gasto; conTipo?: boolean; children?: ReactNode }) {
  const perfil = useTaller((s) => s.perfil);
  const [editando, setEditando] = useState(false);
  const monto = dinero(Number(gasto.monto), perfil);
  if (editando) {
    return (
      <li>
        <FormularioGasto
          inicial={{ ...gasto, monto: String(Number(gasto.monto)).replace(".", ",") }} boton="Guardar" alCancelar={() => setEditando(false)}
          alEliminar={() => window.confirm(`¿Eliminar el gasto de ${monto} en «${gasto.detalle}»? No se puede recuperar.`) && void borrar("gastos", gasto.id)}
          alGuardar={async (g) => {
            const listo = await actualizar("gastos", gasto.id, g);
            if (listo) {
              avisar("Gasto corregido");
              setEditando(false);
            }
            return listo;
          }}
        />
      </li>
    );
  }
  return (
    <li className="pago">
      <div>
        {conTipo && <><span className="insignia movimiento-gasto">Gasto</span>{" "}</>}
        <strong>{monto}</strong> <span>{gasto.detalle}</span>
        <small className="suave">{NOMBRE_CATEGORIA[gasto.categoria]} · {fechaHora(gasto.creado_en)}</small>
        {children}
      </div>
      <button type="button" className="boton texto" aria-label={`Editar el gasto de ${monto} en ${gasto.detalle}`} onClick={() => setEditando(true)}><Pencil size={19} /> Editar</button>
    </li>
  );
}

/** Lo que se compró para esta visita. Es interno: no cambia lo que debe el cliente ni sale en la hoja impresa. */
export function GastosDeOrden({ orden }: { orden: Orden }) {
  const { gastos, perfil } = useTaller();
  const suyos = useMemo(() => gastos.filter((g) => g.orden_id === orden.id).sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en)), [gastos, orden.id]);
  return (
    <section className="panel">
      <h2>Gastos en este vehículo{suyos.length > 0 ? `: ${dinero(sumaPagos(suyos), perfil)}` : ""}</h2>
      <p className="suave">Lo que gastaste tú. No cambia lo que debe el cliente ni sale en la hoja impresa.</p>
      {suyos.length > 0 && <ul className="pagos">{suyos.map((g) => <FilaGasto key={g.id} gasto={g} />)}</ul>}
      <NuevoGasto ordenId={orden.id} claro />
    </section>
  );
}
