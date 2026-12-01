"use client";

import { useRouter } from "next/navigation";
import { NotaDelDia } from "@/componentes/NotaDelDia";
import { Titulo } from "@/componentes/Piezas";

/** Para anotar sin abrir antes un vehículo. Al guardar, muestra la nota en Trabajo. */
export default function Pagina() {
  const router = useRouter();
  return (
    <>
      <Titulo>Anotar lo que hice</Titulo>
      <p className="suave">Cuenta lo que hiciste y elige el vehículo. Al guardar, la nota quedará en Trabajo y también se verá en Historial.</p>
      <NotaDelDia alPublicar={(ordenId) => router.push(`/orden?id=${ordenId}&ver=trabajo`)} />
    </>
  );
}
