"use client";

import { Camera, Images, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/*
 * Dos botones: «Tomar foto» abre la cámara y «Galería» elige una foto guardada.
 * En el celular, la cámara es la del teléfono. En el computador, se abre la cámara dentro de la app.
 * Los celulares nuevos ya no ofrecen la cámara al elegir un archivo: por eso hay un botón aparte.
 */

type Equipo = "celular" | "computador" | "computador_sin_camara";

function detectarEquipo(): Promise<Equipo> {
  if (window.matchMedia("(pointer: coarse)").matches) return Promise.resolve("celular");
  if (!navigator.mediaDevices?.enumerateDevices) return Promise.resolve("computador_sin_camara");
  return navigator.mediaDevices.enumerateDevices().then(
    (equipos) => (equipos.some((e) => e.kind === "videoinput") ? "computador" : "computador_sin_camara"),
    () => "computador_sin_camara",
  );
}

interface Props {
  alElegir: (fotos: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  /** Muestra que se está procesando, en lugar del ícono de la cámara. */
  ocupado?: boolean;
  textoCamara?: string;
  textoGaleria?: string;
  /** Clase de los botones. La de la cámara puede ser distinta, para destacarla. */
  clase?: string;
  claseCamara?: string;
  tamano?: number;
  /** Se muestra en el botón de la cámara mientras está ocupado. */
  textoOcupado?: ReactNode;
}

export function BotonesFoto({
  alElegir, multiple = false, disabled = false, ocupado = false, textoCamara = "Tomar foto", textoGaleria, clase = "boton claro subir", claseCamara, tamano = 22, textoOcupado,
}: Props) {
  // Antes de saberlo, se usa la del celular: en el computador abre el explorador de archivos, que también sirve.
  const [equipo, setEquipo] = useState<Equipo>("celular");
  const [camara, setCamara] = useState(false);
  useEffect(() => {
    let vigente = true;
    void detectarEquipo().then((e) => vigente && setEquipo(e));
    return () => {
      vigente = false;
    };
  }, []);

  const inactivo = disabled || ocupado;
  const entregar = (entrada: HTMLInputElement) => {
    const fotos = [...(entrada.files ?? [])];
    entrada.value = "";
    if (fotos.length) alElegir(multiple ? fotos : fotos.slice(0, 1));
  };
  const iconoCamara = ocupado ? <LoaderCircle size={tamano} className="girando" aria-hidden="true" /> : <Camera size={tamano} aria-hidden="true" />;
  const galeria = textoGaleria ?? (equipo === "celular" ? "Galería" : "Elegir foto");

  return (
    <>
      {equipo === "celular" && (
        <label className={`${claseCamara ?? clase} ${inactivo ? "inactivo" : ""}`}>
          {iconoCamara} {ocupado && textoOcupado ? textoOcupado : textoCamara}
          <input type="file" accept="image/*" capture="environment" disabled={inactivo} aria-label={textoCamara} onChange={(e) => entregar(e.target)} />
        </label>
      )}
      {equipo === "computador" && (
        <button type="button" className={(claseCamara ?? clase).replace(/\bsubir\b/, "")} disabled={inactivo} onClick={() => setCamara(true)}>
          {iconoCamara} {ocupado && textoOcupado ? textoOcupado : textoCamara}
        </button>
      )}
      <label className={`${clase} ${inactivo ? "inactivo" : ""}`}>
        <Images size={tamano} aria-hidden="true" /> {equipo === "computador_sin_camara" && ocupado && textoOcupado ? textoOcupado : galeria}
        <input type="file" accept="image/*" multiple={multiple} disabled={inactivo} aria-label={galeria} onChange={(e) => entregar(e.target)} />
      </label>
      {camara && <CamaraEnApp varias={multiple} alTomar={(f) => alElegir([f])} alCerrar={() => setCamara(false)} />}
    </>
  );
}

const FALLAS: Record<string, string> = {
  NotAllowedError: "La cámara está bloqueada. Permítela en el candado de la barra de direcciones e inténtalo otra vez.",
  NotFoundError: "No encontré una cámara en este equipo. Usa «Elegir foto».",
  NotReadableError: "Otra aplicación está usando la cámara. Ciérrala e inténtalo otra vez.",
};

/** La cámara del computador dentro de la app. */
function CamaraEnApp({ varias, alTomar, alCerrar }: { varias: boolean; alTomar: (foto: File) => void; alCerrar: () => void }) {
  const caja = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [lista, setLista] = useState(false);
  const [falla, setFalla] = useState("");
  const [tomadas, setTomadas] = useState(0);
  const [destello, setDestello] = useState(false);

  useEffect(() => {
    if (!caja.current?.open) caja.current?.showModal();
    let vigente = true;
    let flujo: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then(
        (s) => {
          if (!vigente) return s.getTracks().forEach((t) => t.stop());
          flujo = s;
          if (video.current) video.current.srcObject = s;
        },
        (e: unknown) => vigente && setFalla(FALLAS[e instanceof DOMException ? e.name : ""] ?? "No pude abrir la cámara. Usa «Elegir foto»."),
      );
    return () => {
      vigente = false;
      flujo?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const tomar = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const lienzo = document.createElement("canvas");
    lienzo.width = v.videoWidth;
    lienzo.height = v.videoHeight;
    lienzo.getContext("2d")?.drawImage(v, 0, 0);
    setDestello(true);
    setTimeout(() => setDestello(false), 180);
    lienzo.toBlob(
      (b) => {
        if (!b) return;
        alTomar(new File([b], `foto-${Date.now()}.jpg`, { type: "image/jpeg" }));
        setTomadas((n) => n + 1);
        if (!varias) caja.current?.close();
      },
      "image/jpeg",
      0.9,
    );
  };

  return (
    <dialog ref={caja} className="camara-app" aria-label="Tomar foto" onClose={alCerrar}>
      <header>
        <span>{tomadas ? `${tomadas === 1 ? "1 foto tomada" : `${tomadas} fotos tomadas`}` : "Apunta y toca «Tomar foto»"}</span>
        <button type="button" className="boton claro" onClick={() => caja.current?.close()}>
          <X size={22} aria-hidden="true" /> {tomadas && varias ? "Listo" : "Cerrar"}
        </button>
      </header>
      <div className={`camara-visor ${destello ? "destello" : ""}`}>
        {falla ? (
          <p role="alert">{falla}</p>
        ) : (
          <>
            <video ref={video} autoPlay playsInline muted onLoadedMetadata={() => setLista(true)} aria-label="Lo que ve la cámara" />
            {!lista && <p className="camara-abriendo"><LoaderCircle size={28} className="girando" aria-hidden="true" /> Abriendo la cámara…</p>}
          </>
        )}
      </div>
      {!falla && (
        <button type="button" className="boton grande camara-disparo" disabled={!lista} onClick={tomar}>
          <Camera size={28} aria-hidden="true" /> Tomar foto
        </button>
      )}
    </dialog>
  );
}
