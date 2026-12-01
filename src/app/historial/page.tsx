"use client";

import { CalendarDays, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Calendario } from "@/componentes/Calendario";
import { DiaTaller } from "@/componentes/DiaTaller";
import { nombreAuto } from "@/componentes/FilaOrden";
import { Historial } from "@/componentes/Historial";
import { Pestanas, Titulo } from "@/componentes/Piezas";
import { coincide } from "@/lib/historial";
import { useTaller } from "@/lib/store";
import { hoyISO, placaBonita } from "@/lib/texto";

function PorFecha({ dia, alElegir }: { dia: string; alElegir: (dia: string) => void }) {
  // En el computador el calendario siempre se ve. En el celular se abre con el botón.
  const [abierto, setAbierto] = useState(false);
  return (
    <div className="por-fecha">
      <DiaTaller dia={dia} alElegir={alElegir} />
      <aside className={abierto ? "" : "cerrado"}>
        <button type="button" className="boton claro elegir-fecha" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
          <CalendarDays size={22} /> {abierto ? "Cerrar el calendario" : "Elegir otra fecha"}
        </button>
        <Calendario
          elegido={dia}
          alElegir={(d) => {
            setAbierto(false);
            alElegir(d);
          }}
        />
      </aside>
    </div>
  );
}

function Todo({ alElegir }: { alElegir: (dia: string) => void }) {
  const { eventos, ordenes, clientes, vehiculos } = useTaller();
  const [consulta, setConsulta] = useState("");
  const titulos = useMemo(() => {
    const autos = new Map(vehiculos.map((v) => [v.id, v]));
    const duenos = new Map(clientes.map((c) => [c.id, c.nombre]));
    return new Map(
      ordenes.map((o) => {
        const v = autos.get(o.vehiculo_id);
        return [o.id, { texto: [v?.placa && placaBonita(v.placa), nombreAuto(v)].filter(Boolean).join(" · "), buscar: `${v?.placa ?? ""} ${duenos.get(o.cliente_id) ?? ""} orden ${o.numero}` }] as const;
      }),
    );
  }, [ordenes, clientes, vehiculos]);
  const hallados = useMemo(
    () =>
      eventos.filter((e) => {
        const t = titulos.get(e.orden_id);
        return coincide(`${e.texto} ${t?.texto ?? ""} ${t?.buscar ?? ""}`, consulta);
      }),
    [eventos, titulos, consulta],
  );

  return (
    <section className="panel">
      <label className="buscador">
        <Search size={26} aria-hidden="true" />
        <input type="search" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder="Trabajo, patente o nombre" aria-label="Buscar en todo el historial" />
      </label>
      <Historial
        eventos={hallados} cuantos={30} alElegirDia={alElegir}
        cabecera={(e) => {
          const t = titulos.get(e.orden_id);
          return t && <Link href={`/orden?id=${e.orden_id}&ver=historial`}>{t.texto}</Link>;
        }}
      />
    </section>
  );
}

function Contenido() {
  const router = useRouter();
  const parametros = useSearchParams();
  const pedida = parametros.get("fecha") ?? "";
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(pedida) && !Number.isNaN(Date.parse(pedida)) && pedida <= hoyISO() ? pedida : hoyISO();
  const vista = parametros.get("ver") === "todo" ? "todo" : "fecha";
  const elegir = (d: string) => router.push(`/historial?fecha=${d}`);

  return (
    <>
      <Titulo>Historial</Titulo>
      <Pestanas
        nombre="Cómo ver el historial" actual={vista} alElegir={(v) => router.push(v === "todo" ? "/historial?ver=todo" : "/historial")}
        opciones={[{ valor: "fecha", texto: "Por fecha" }, { valor: "todo", texto: "Buscar en todo" }]}
      />
      {vista === "fecha" ? <PorFecha dia={dia} alElegir={elegir} /> : <Todo alElegir={elegir} />}
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<p className="cargando">Cargando el historial…</p>}>
      <Contenido />
    </Suspense>
  );
}
