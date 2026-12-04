"use client";

import { ChevronRight, Phone, Plus, Save, Search, Trash2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { Combo } from "@/componentes/Combo";
import { Dictar } from "@/componentes/Dictar";
import { CampoTexto, CaritaCliente, ElegirCalificacion, InsigniaCliente, Pestanas, Placa, Titulo } from "@/componentes/Piezas";
import { nombreAuto, prepararIngreso } from "@/componentes/FilaOrden";
import { buscar, tipoDeCliente } from "@/lib/busqueda";
import { leerRespuesta } from "@/lib/guia";
import { actualizar, avisar, borrar, crearCliente, useTaller } from "@/lib/store";
import { normalizar, soloDigitos } from "@/lib/texto";
import { FICHA_VACIA, type Cliente, type TipoCliente } from "@/lib/tipos";

const TIPOS = [{ valor: "", texto: "Automático, según sus visitas" }, { valor: "nuevo", texto: "Nuevo" }, { valor: "antiguo", texto: "Antiguo" }];

function NuevoCliente({ alCerrar }: { alCerrar: () => void }) {
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [tipo, setTipo] = useState("");
  const [guardando, setGuardando] = useState(false);

  const usar = (dicho: string) => {
    // Siempre se lee como si faltaran ambos datos, para poder corregirlos dictando otra vez.
    const r = leerRespuesta("cliente", dicho, FICHA_VACIA, { registrado: null, conocido: null, carrocerias: [], fotos: 0 });
    if (r.tipo !== "datos") return avisar("No entendí. Di el nombre y el teléfono, o escríbelos.", { error: true });
    if (r.datos.nombre) setNombre(r.datos.nombre);
    if (r.datos.telefono) setTelefono(r.datos.telefono);
  };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (soloDigitos(telefono).length < 7) return avisar("Escribe un teléfono válido", { error: true });
    setGuardando(true);
    const cliente = await crearCliente(nombre, telefono, (tipo || null) as TipoCliente | null);
    setGuardando(false);
    if (cliente) alCerrar();
  }

  return (
    <form className="panel" onSubmit={guardar}>
      <h2>Nuevo cliente</h2>
      <Dictar etiqueta="Dictar nombre y teléfono" alTexto={usar} />
      <div className="rejilla">
        <label className="campo"><span>Nombre</span><input required maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" /></label>
        <label className="campo"><span>Teléfono</span><input required maxLength={40} inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} autoComplete="off" placeholder="9 1234 5678" /></label>
        <Combo etiqueta="Tipo de cliente" estricto valor={tipo} opciones={TIPOS} alCambiar={setTipo} />
      </div>
      <div className="fila-botones">
        <button type="submit" className="boton" disabled={guardando || !nombre.trim()}><Save size={18} /> Guardar cliente</button>
        <button type="button" className="boton claro" onClick={alCerrar}>Cancelar</button>
      </div>
    </form>
  );
}

function Ficha({ cliente }: { cliente: Cliente }) {
  const router = useRouter();
  const todos = useTaller((s) => s.vehiculos);
  const ordenes = useTaller((s) => s.ordenes);
  const vehiculos = todos.filter((v) => v.cliente_id === cliente.id);
  const guardar = (cambios: Partial<Cliente>) => void actualizar("clientes", cliente.id, cambios);

  return (
    <details className="panel">
      <summary>
        <span className="fila-texto">
          <strong>{cliente.nombre}</strong>
          <span className="suave">{cliente.telefono}</span>
          <span className="insignias"><InsigniaCliente tipo={tipoDeCliente(cliente, ordenes)} /><CaritaCliente calificacion={cliente.calificacion} /></span>
        </span>
      </summary>
      <ElegirCalificacion valor={cliente.calificacion} alCambiar={(c) => guardar({ calificacion: c })} />
      <div className="filas">
        {vehiculos.map((v) => (
          <Link key={v.id} href={`/vehiculo?id=${v.id}&ver=historial`} className="fila">
            <Placa placa={v.placa} />
            <span className="fila-texto"><strong>{nombreAuto(v)}</strong></span>
            <span />
            <ChevronRight size={26} aria-hidden="true" />
          </Link>
        ))}
        {vehiculos.length === 0 && <p className="suave">Todavía no tiene vehículos.</p>}
      </div>
      <div className="fila-botones">
        <a className="boton claro" href={`tel:${cliente.telefono.replace(/[^\d+]/g, "")}`}><Phone size={22} /> Llamar</a>
        <button type="button" className="boton" onClick={() => prepararIngreso(cliente) && router.push("/nueva")}><Plus size={22} /> Nuevo ingreso</button>
      </div>
      <details>
        <summary>Editar o eliminar cliente</summary>
        <div className="rejilla">
          <CampoTexto
            etiqueta="Nombre" valor={cliente.nombre}
            alGuardar={(v) => (v.trim() ? guardar({ nombre: v.trim().slice(0, 120) }) : avisar("El nombre no puede quedar vacío", { error: true }))}
          />
          <CampoTexto
            etiqueta="Teléfono" inputMode="tel" valor={cliente.telefono}
            alGuardar={(v) => (soloDigitos(v).length >= 7 ? guardar({ telefono: v.trim().slice(0, 40) }) : avisar("Escribe un teléfono válido", { error: true }))}
          />
          <Combo etiqueta="Tipo de cliente" estricto valor={cliente.tipo ?? ""} opciones={TIPOS} alCambiar={(t) => guardar({ tipo: (t || null) as TipoCliente | null })} />
          <CampoTexto etiqueta="Correo" inputMode="email" valor={cliente.correo ?? ""} alGuardar={(v) => guardar({ correo: v.trim() || null })} />
          <CampoTexto etiqueta="RUT" valor={cliente.documento ?? ""} alGuardar={(v) => guardar({ documento: v.trim() || null })} />
        </div>
        <CampoTexto etiqueta="Notas" multilinea valor={cliente.notas ?? ""} alGuardar={(v) => guardar({ notas: v.trim() || null })} />
        <button
          type="button" className="boton peligro"
          onClick={() => window.confirm(`¿Eliminar a ${cliente.nombre} con todos sus vehículos, órdenes, citas, precios de referencia, cobros, historial, fotos y videos? No se puede recuperar. Los gastos se conservan.`) && void borrar("clientes", cliente.id)}
        >
          <Trash2 size={20} /> Eliminar cliente
        </button>
      </details>
    </details>
  );
}

const FILTROS = [{ valor: "", texto: "Todos" }, { valor: "nuevo", texto: "Nuevos" }, { valor: "antiguo", texto: "Antiguos" }] as const;

function Lista() {
  const inicial = useSearchParams().get("q") ?? "";
  const { clientes, vehiculos, ordenes } = useTaller();
  const [consulta, setConsulta] = useState(inicial);
  const [filtro, setFiltro] = useState<TipoCliente | "">("");
  const [creando, setCreando] = useState(false);
  useEffect(() => setConsulta(inicial), [inicial]);
  const hallados = useMemo(() => {
    // También los encuentra por la patente o el modelo de sus vehículos.
    const ids = normalizar(consulta).trim() ? new Set(buscar(consulta, { clientes, vehiculos, ordenes }).map((r) => r.cliente.id)) : null;
    return clientes
      .filter((c) => (!ids || ids.has(c.id)) && (!filtro || tipoDeCliente(c, ordenes) === filtro))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [clientes, vehiculos, ordenes, consulta, filtro]);

  return (
    <>
      <Titulo acciones={<button type="button" className="boton" onClick={() => setCreando(true)}><UserPlus size={18} /> Nuevo cliente</button>}>Clientes</Titulo>
      {creando && <NuevoCliente alCerrar={() => setCreando(false)} />}
      <div className="filtros">
        <label className="buscador">
          <Search size={26} aria-hidden="true" />
          <input type="search" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder="Nombre, teléfono o patente" aria-label="Buscar clientes" />
        </label>
      </div>
      <Pestanas nombre="Tipo de cliente" opciones={FILTROS} actual={filtro} alElegir={setFiltro} />
      {hallados.length === 0 && (
        <div className="vacio">
          <h2>{clientes.length ? "No hay clientes con esa búsqueda" : "Todavía no hay clientes"}</h2>
          {!clientes.length && <p>Toca «Nuevo cliente», o crea un ingreso y quedará registrado.</p>}
        </div>
      )}
      {hallados.map((c) => <Ficha key={c.id} cliente={c} />)}
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando clientes…</p>}>
      <Lista />
    </Suspense>
  );
}
