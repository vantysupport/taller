"use client";

import { Bluetooth, Copy, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { aBytes, aHex, aTexto, CANAL_ESCRITURA, CANAL_RESPUESTA, INFO_EQUIPO, juntar, PREGUNTAS, SERVICIO_SERIE, textoResultado, veredicto } from "@/lib/bluetooth";
import { avisar } from "@/lib/store";

/* Tipos mínimos de Web Bluetooth: TypeScript no los incluye. */
interface Caracteristica extends EventTarget {
  value?: DataView;
  readValue(): Promise<DataView>;
  startNotifications(): Promise<Caracteristica>;
  stopNotifications(): Promise<Caracteristica>;
  writeValue(datos: BufferSource): Promise<void>;
  writeValueWithoutResponse?(datos: BufferSource): Promise<void>;
}
interface Servicio {
  getCharacteristic(uuid: string | number): Promise<Caracteristica>;
}
interface Equipo {
  name?: string;
  gatt?: { connected: boolean; connect(): Promise<{ getPrimaryService(uuid: string | number): Promise<Servicio> }>; disconnect(): void };
}
interface BluetoothNavegador {
  requestDevice(opciones: { acceptAllDevices: boolean; optionalServices: (string | number)[] }): Promise<Equipo>;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const bytesDe = (v: DataView) => new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength));

const MENSAJE_VEREDICTO = {
  estandar: "¡Responde con comandos estándar! Se puede conectar directo a la app.",
  propio: "Responde, pero en un idioma propio del fabricante, no en comandos estándar.",
  mudo: "No respondió a las preguntas estándar.",
} as const;

interface Registro {
  pregunta: string;
  para: string;
  bytes: Uint8Array;
}

export function ProbarThinkDiag() {
  const [soportado, setSoportado] = useState<boolean | null>(null);
  const [paso, setPaso] = useState<string | null>(null);
  const [info, setInfo] = useState<[string, string][]>([]);
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const equipo = useRef<Equipo | null>(null);

  useEffect(() => {
    setSoportado(typeof navigator !== "undefined" && "bluetooth" in navigator);
    return () => equipo.current?.gatt?.disconnect();
  }, []);

  const probar = async () => {
    setError(null);
    setInfo([]);
    setRegistros(null);
    const bt = (navigator as unknown as { bluetooth: BluetoothNavegador }).bluetooth;
    let elegido: Equipo;
    try {
      setPaso("Elige el ThinkDiag en la lista (aparece con su número, por ejemplo 979860202012)…");
      elegido = await bt.requestDevice({ acceptAllDevices: true, optionalServices: [SERVICIO_SERIE, "device_information"] });
    } catch {
      setPaso(null);
      setError("No se eligió ningún equipo. Si el ThinkDiag no aparece, revisa que esté conectado al auto con el contacto puesto y que la app del ThinkDiag esté cerrada.");
      return;
    }
    equipo.current = elegido;
    try {
      setPaso("Conectando…");
      const gatt = await elegido.gatt!.connect();

      setPaso("Leyendo los datos del equipo…");
      const datos: [string, string][] = [["Nombre", elegido.name ?? "(sin nombre)"]];
      try {
        const servicioInfo = await gatt.getPrimaryService("device_information");
        for (const [nombre, uuid] of INFO_EQUIPO) {
          try {
            const valor = await (await servicioInfo.getCharacteristic(uuid)).readValue();
            datos.push([nombre, new TextDecoder().decode(bytesDe(valor)).replace(/\0/g, "").trim() || "(vacío)"]);
          } catch {
            datos.push([nombre, "(no se pudo leer)"]);
          }
        }
      } catch {
        datos.push(["Datos del equipo", "(no tiene)"]);
      }
      setInfo(datos);

      let servicio: Servicio;
      try {
        servicio = await gatt.getPrimaryService(SERVICIO_SERIE);
      } catch {
        throw new Error("Este equipo no tiene el canal que vimos en el ThinkDiag. ¿Elegiste el equipo correcto?");
      }
      const respuesta = await servicio.getCharacteristic(CANAL_RESPUESTA);
      const escritura = await servicio.getCharacteristic(CANAL_ESCRITURA);
      let recibido: Uint8Array[] = [];
      respuesta.addEventListener("characteristicvaluechanged", () => respuesta.value && recibido.push(bytesDe(respuesta.value)));
      await respuesta.startNotifications();

      // Algunos equipos hablan solos al conectarse.
      await esperar(800);
      const lista: Registro[] = [];
      if (recibido.length) lista.push({ pregunta: "(al conectar)", para: "Lo que envió solo, sin preguntarle", bytes: juntar(recibido) });

      for (const p of PREGUNTAS) {
        setPaso(`Preguntando ${p.texto}…`);
        recibido = [];
        const mensaje = aBytes(p.texto);
        await (escritura.writeValueWithoutResponse ? escritura.writeValueWithoutResponse(mensaje) : escritura.writeValue(mensaje));
        await esperar(3000);
        lista.push({ pregunta: p.texto, para: p.para, bytes: juntar(recibido) });
        setRegistros([...lista]);
      }
      await respuesta.stopNotifications().catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith("Este equipo") ? e.message : "Se cortó la conexión. Cierra la app del ThinkDiag, acerca el celular y vuelve a intentar.");
    } finally {
      elegido.gatt?.disconnect();
      setPaso(null);
    }
  };

  const resultado = registros ? veredicto(registros.map((r) => r.bytes)) : null;

  return (
    <details className="panel">
      <summary>Conectar el ThinkDiag directo (prueba)</summary>
      <p>Esta prueba revisa si el ThinkDiag responde a comandos estándar. Solo le hace dos preguntas: «¿quién eres?» y «¿qué datos de motor tienes?». No borra ni cambia nada en el auto.</p>
      <ol className="lista-codigo">
        <li>Conecta el ThinkDiag al auto y pon el contacto (no hace falta arrancar).</li>
        <li>Cierra por completo la app del ThinkDiag: el escáner acepta una sola conexión a la vez.</li>
        <li>Toca «Probar ThinkDiag» y elige el ThinkDiag en la lista.</li>
      </ol>
      {soportado === false ? (
        <p className="nota">Este navegador no permite Bluetooth. Abre la app en <strong>Chrome</strong>, en un celular Android o en el computador. En iPhone no se puede.</p>
      ) : (
        <div className="fila-botones">
          <button type="button" className="boton" disabled={!!paso || !soportado} onClick={() => void probar()}>
            {paso ? <LoaderCircle size={22} className="girando" /> : <Bluetooth size={22} />} Probar ThinkDiag
          </button>
        </div>
      )}
      {paso && <p className="cargando escaner-ocupado">{paso}</p>}
      {error && <p className="paso-aviso">{error}</p>}

      {(info.length > 0 || registros) && (
        <section className="escaner-prueba">
          {info.length > 0 && (
            <dl className="escaner-datos">
              {info.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}
            </dl>
          )}
          {registros?.map((r) => (
            <div key={r.pregunta} className="escaner-respuesta">
              <strong>{r.pregunta}</strong> <span className="suave">{r.para}</span>
              {r.bytes.length ? (
                <>
                  <code>{aTexto(r.bytes)}</code>
                  <code className="suave">{aHex(r.bytes)}</code>
                </>
              ) : (
                <span className="suave">Sin respuesta.</span>
              )}
            </div>
          ))}
          {resultado && !paso && <p className={resultado === "estandar" ? "nota" : "paso-aviso"}><strong>{MENSAJE_VEREDICTO[resultado]}</strong></p>}
          {registros && !paso && (
            <div className="fila-botones">
              <button
                type="button" className="boton claro"
                onClick={() => void navigator.clipboard.writeText(textoResultado(info, registros)).then(() => avisar("Resultado copiado. Pégalo en el chat."), () => avisar("No se pudo copiar. Toma una captura de pantalla.", { error: true }))}
              >
                <Copy size={20} /> Copiar el resultado
              </button>
            </div>
          )}
        </section>
      )}
    </details>
  );
}

