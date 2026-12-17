"use client";

import { CircleCheck, Download, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Titulo } from "@/componentes/Piezas";
import { ARCHIVO_APK, ENLACE_APK, useDondeEstoy, VERSION_APK } from "@/lib/android";

/** Cómo instalar la app de Android: en la tablet se descarga; en el computador, un QR para la tablet. */
export default function Pagina() {
  const donde = useDondeEstoy();
  const [direccion, setDireccion] = useState("");
  const [actualizar, setActualizar] = useState(false);
  useEffect(() => {
    setDireccion(`${location.host}/android`);
    setActualizar(new URLSearchParams(location.search).has("actualizar"));
  }, []);

  return (
    <>
      <Titulo>App de Android</Titulo>
      <p>Con la app instalada, <strong>repar.mecanic</strong> aparece al tocar <strong>Compartir</strong> en la app del escáner, en Fotos o en Archivos. El informe llega directo al Escáner, se lee, se analiza y queda en la ficha del vehículo.</p>

      {(donde === "app" || actualizar) && (
        <section className="panel android-nueva">
          <h2>Versión nueva {VERSION_APK}: todo lo que entrega el ELM327</h2>
          <p>{actualizar ? "Tu app es de antes y todavía no trae el lector ELM327." : "Si «Leer el auto con el ELM327» no abre nada, tu app es de antes."} La {VERSION_APK} lee todos los datos en vivo que tiene el auto (antes eran 22 fijos), los muestra en vivo y los graba con gráficos, y lee los monitores para la revisión técnica, las pruebas del computador (fallas de encendido por cilindro, catalizador, sondas) y su identificación. En la pantalla del lector dice la versión: si no dice {VERSION_APK}, instala esta. Descarga la nueva e instálala <strong>encima</strong>: no se pierde nada.</p>
          <a href={ENLACE_APK} className="boton" download>Descargar la versión {VERSION_APK}</a>
        </section>
      )}

      {donde === "app" && (
        <section className="panel android-lista">
          <h2><CircleCheck size={26} aria-hidden="true" /> Ya estás usando la app</h2>
          <p>Para mandar un informe: en la app del escáner abre el informe, toca <strong>Compartir</strong> y elige <strong>repar.mecanic</strong>.</p>
          <Link href="/escaner" className="boton">Ir al Escáner</Link>
        </section>
      )}

      {donde === "otro" && (
        <section className="panel android-qr">
          <img src="/android-qr.svg" alt="Código QR para descargar la app en la tablet" width={220} height={220} />
          <div>
            <h2>Instálala en la tablet o el celular</h2>
            <p>Esta app es para <strong>Android</strong>. En el computador se sigue usando desde el navegador, como ahora.</p>
            <ol className="lista-codigo">
              <li>En la tablet, abre la <strong>Cámara</strong> y apunta a este código.</li>
              <li>Toca el enlace que aparece. Se abre esta misma página en la tablet.</li>
              <li>Sigue los pasos de ahí.</li>
            </ol>
            <p className="suave">O escribe en Chrome de la tablet: <strong>{direccion}</strong></p>
          </div>
        </section>
      )}

      {donde !== "app" && (
        <section className="panel">
          <h2>Cómo instalarla</h2>
          <a href={ENLACE_APK} download className="boton android-descargar"><Download size={24} /> Descargar la app, versión {VERSION_APK} (1 MB)</a>
          <ol className="pasos">
            {[
              <>Toca <strong>Descargar la app</strong>. Si Chrome pregunta, toca <strong>Descargar de todas formas</strong>.</>,
              <>Abre el archivo <strong>{ARCHIVO_APK}</strong>: aparece abajo al terminar, o en <strong>Archivos → Descargas</strong>.</>,
              <>Si dice que no se permite instalar apps de esta fuente, toca <strong>Configuración</strong>, activa <strong>Permitir de esta fuente</strong> y vuelve atrás.</>,
              <>Toca <strong>Instalar</strong>. Si Play Protect avisa que no conoce la app, toca <strong>Más detalles → Instalar de todas formas</strong>: es la app del taller, no está en Play Store.</>,
              <>Abre <strong>repar.mecanic</strong> desde su ícono. La primera vez, entra con tu correo y clave, como en el navegador.</>,
            ].map((t, i) => (
              <li key={i} className="paso paso-fijo"><span className="paso-numero" aria-hidden="true">{i + 1}</span><span className="paso-texto">{t}</span></li>
            ))}
          </ol>
          <p className="nota">Si antes creaste un acceso directo desde Chrome (el ícono con el logo de Chrome en una esquina), bórralo después: deja solo el de la app para no confundirte.</p>
        </section>
      )}

      <section className="panel">
        <h2><Share2 size={24} aria-hidden="true" /> Mandar un informe del escáner</h2>
        <ol className="lista-codigo">
          <li>En la app del escáner, abre el informe del diagnóstico.</li>
          <li>Toca <strong>Compartir</strong> (o «Enviar») y elige <strong>repar.mecanic</strong>.</li>
          <li>Se abre el Escáner: si el informe trae el VIN, reconoce el vehículo solo. La IA lo analiza y lo guarda.</li>
        </ol>
        <p className="suave">También sirve con capturas de pantalla: en Fotos, elige las capturas y compártelas igual.</p>
      </section>
    </>
  );
}
