"use client";

import { Bluetooth, Cable, Eraser, CircleAlert, CircleCheck, CircleDashed, CircleHelp } from "lucide-react";
import Link from "next/link";
import { LeerElmPc } from "@/componentes/LeerElmPc";
import { SISTEMAS, Topologia, type NodoRed } from "@/componentes/Topologia";
import { useDondeEstoy } from "@/lib/android";
import { NOMBRE_ESTADO_CODIGO, type CodigoLeido } from "@/lib/escaner";
import { esCan, type RedLeida } from "@/lib/obd";


/** El árbol de la red: del conector OBD2 a cada módulo que contestó, con sus fallas, y los sistemas que no se pudieron leer. */
export function RedVehiculo({ red, codigos, marca = "" }: { red: RedLeida; codigos: CodigoLeido[]; marca?: string }) {
  const segundaRed = /\b(?:ford|mazda|lincoln|mercury)\b/i.test(marca);
  const conFallas = red.modulos.filter((m) => m.fallas > 0).length;
  const can = esCan(red.protocolo);
  const faltan = SISTEMAS.filter((s) => !red.modulos.some((m) => s.re.test(m.nombre)));
  const porQue = red.buscoModulos
    ? "No contestó: puede ir en otra red o no tenerlo este vehículo"
    : red.busquedaCortada
      ? "No se alcanzó a revisar (el ELM327 se desconectó)"
      : "No se lee con el ELM327 en esta red: revísalo con el escáner";
  const nodos: NodoRed[] = red.modulos.map((m) => ({
    clave: m.direccion,
    nombre: m.nombre + (m.probable ? " (probable)" : ""),
    detalle: [`Dirección ${m.direccion}`, m.pieza && `Pieza ${m.pieza}`, m.software && `Software ${m.software}`, m.serie && `Serie ${m.serie}`].filter(Boolean).join(" · "),
    estado: m.fallas ? "fallas" : m.sinLectura ? "sin-lectura" : "bien",
    codigos: codigos.filter((c) => c.modulo === m.nombre),
  }));
  const sinLeer: NodoRed[] = faltan.map((s) => ({ clave: `falta-${s.nombre}`, nombre: s.nombre, detalle: "", estado: "sin-leer", codigos: [] }));
  return (
    <div className="red-vehiculo">
      <h3><Cable size={22} aria-hidden="true" /> Topología de la red</h3>
      <p className="suave">
        {red.nombreRed}{red.bateria && ` · Batería ${red.bateria} V`} · {red.modulos.length} {red.modulos.length === 1 ? "módulo respondió" : "módulos respondieron"}
        {red.modulos.length > 0 && (conFallas ? `, ${conFallas} con fallas` : ", ninguno con fallas")}
      </p>
      {red.borrado && (
        <p className={red.borrado.aceptado ? "paso-aviso borrado-ok" : "paso-aviso"}>
          {red.borrado.aceptado
            ? <>Se borraron los códigos del motor{red.borrado.antes.length > 0 && <> (había: {red.borrado.antes.join(", ")})</>}. {red.borrado.volvieron.length
                ? <strong>Volvieron enseguida: {red.borrado.volvieron.join(", ")}. La falla sigue.</strong>
                : "Por ahora no volvió ninguno: prueba el auto andando para confirmar."}</>
            : "El auto no aceptó el borrado. Revisa que el contacto esté puesto con el motor apagado y vuelve a intentar."}
        </p>
      )}
      <Topologia red={`${can ? "Red CAN" : "Línea K"} · ${red.nombreRed}`} nodos={nodos} sinLeer={sinLeer} porQue={porQue} />
      <details className="red-lista">
      <summary>Ver como lista</summary>
      <ul className="red-arbol">
        <li>
          <span className="red-nodo red-raiz">Conector OBD2 {can ? "· red CAN (pines 6 y 14)" : "· línea K (pin 7)"}</span>
          <ul>
            {red.modulos.map((m) => {
              const suyos = codigos.filter((c) => c.modulo === m.nombre);
              const clase = m.fallas ? "con-fallas" : m.sinLectura ? "sin-lectura" : "bien";
              const Icono = m.fallas ? CircleAlert : m.sinLectura ? CircleHelp : CircleCheck;
              return (
                <li key={m.direccion} className={`red-modulo ${clase}`}>
                  <span className="red-nodo">
                    <Icono size={24} aria-hidden="true" />
                    <span className="red-texto">
                      <strong>{m.nombre}</strong>{m.probable && <span className="suave"> (nombre probable)</span>}
                      <span className="suave">Dirección {m.direccion}{m.pieza && ` · Pieza ${m.pieza}`}{m.software && ` · Software ${m.software}`}{m.serie && ` · Serie ${m.serie}`}</span>
                    </span>
                    <span className="red-estado">{m.fallas ? `${m.fallas} ${m.fallas === 1 ? "falla" : "fallas"}` : m.sinLectura ? "No dejó leer" : "Sin fallas"}</span>
                  </span>
                  {suyos.length > 0 && (
                    <ul className="red-codigos">
                      {suyos.map((c) => <li key={c.codigo}><strong>{c.codigo}</strong>{c.estado && <span className="suave"> · {NOMBRE_ESTADO_CODIGO[c.estado]}</span>}</li>)}
                    </ul>
                  )}
                </li>
              );
            })}
            {faltan.map((s) => (
              <li key={s.nombre} className="red-modulo sin-revisar">
                <span className="red-nodo">
                  <CircleDashed size={24} aria-hidden="true" />
                  <span className="red-texto"><strong>{s.nombre}</strong><span className="suave">{porQue}</span></span>
                  <span className="red-estado">Sin leer</span>
                </span>
              </li>
            ))}
          </ul>
        </li>
      </ul>
      </details>
      {segundaRed && esCan(red.protocolo) && (
        <p className="nota">{marca} tiene una segunda red (MS-CAN, pines 3 y 11 del conector) donde suelen ir la carrocería, el tablero, la radio y la climatización. Un ELM327 común no llega ahí: se necesita uno con selector HS/MS-CAN (por ejemplo vLinker FS o OBDLink EX).</p>
      )}
      {red.busquedaCortada && <p className="paso-aviso">La búsqueda de módulos se cortó porque el ELM327 se desconectó. Lo que alcanzó a encontrar está arriba; vuelve a leer para completarla.</p>}
      {red.buscoModulos
        ? <p className="nota">Se revisaron todas las direcciones de la red CAN. Los módulos que van en otra red (a veces puertas, radio o la carrocería) no se ven desde el conector con un ELM327: si falta alguno, revísalo con el escáner.</p>
        : <p className="nota">Este auto usa {red.nombreRed}: con el ELM327 se leen el motor y la transmisión por OBD2. ABS, airbag y carrocería se revisan con el escáner.</p>}
    </div>
  );
}

const APP_ANDROID = "cl.reparmecanic.taller";

/** El botón que abre el lector ELM327 de la app de Android. */
export function LeerConElm({ vehiculoId, soloEnAndroid = false, alLeer, marca = "", combustible = "" }: { vehiculoId: string | null; soloEnAndroid?: boolean; alLeer?: (datos: string) => void; marca?: string; combustible?: string }) {
  const donde = useDondeEstoy();
  if (donde === null) return null;
  if (donde !== "app" && donde !== "android") {
    // En el computador o notebook se lee directo desde el navegador (Chrome o Edge).
    if (soloEnAndroid || !alLeer) {
      return soloEnAndroid ? (
        <p className="suave"><Bluetooth size={20} aria-hidden="true" /> ¿Tienes un ELM327? <Link href="/escaner?ver=conectar">Lee el auto directo desde este computador</Link>.</p>
      ) : null;
    }
    return (
      <>
        <LeerElmPc alLeer={alLeer} marca={marca} combustible={combustible} />
        <p className="suave">En la tablet o el celular Android se usa la app: <Link href="/android">ver cómo instalarla</Link>.</p>
      </>
    );
  }
  // La app recibe el vehículo y si es diésel (para revisar bien los datos en vivo).
  const partes = [vehiculoId && /^[0-9a-f-]{36}$/i.test(vehiculoId) && `vehiculo=${vehiculoId}`, /di[eé]sel|petr/i.test(combustible) && "comb=diesel"].filter(Boolean);
  const consulta = partes.length ? `?${partes.join("&")}` : "";
  const respaldo = encodeURIComponent(`${window.location.origin}/android?actualizar=1`);
  const enlace = (que: "leer" | "borrar") => `intent://${que}${consulta}#Intent;scheme=reparmecanic;package=${APP_ANDROID};S.browser_fallback_url=${respaldo};end`;
  return (
    <div className="leer-elm">
      <a className="boton" href={enlace("leer")}><Bluetooth size={22} aria-hidden="true" /> Leer el auto con el ELM327</a>
      <p className="suave">Enchufa el ELM327 bajo el volante y pon el contacto. Se leen las fallas de todos los módulos, los datos en vivo y el cuadro congelado. <strong>Leer no cambia nada en el auto.</strong></p>
      <details className="leer-elm-borrar">
        <summary>Después de reparar: borrar los códigos del motor</summary>
        <p>Borra los códigos guardados del motor, el cuadro congelado y los monitores de emisiones. Hazlo solo después de reparar, con el contacto puesto y el motor apagado. La app pide confirmar y después vuelve a leer para ver si algún código regresa.</p>
        <a className="boton claro" href={enlace("borrar")}><Eraser size={22} aria-hidden="true" /> Borrar códigos del motor</a>
      </details>
    </div>
  );
}
