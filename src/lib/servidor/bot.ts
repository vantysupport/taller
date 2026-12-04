import {
  claveRecordatorio, enlaceCalendario, mensajeRecordatorio, momentoRecordatorio, numeroWhatsApp, personaDe, porRecordar, vehiculoDe,
} from "../citas";
import { fechaChile } from "../citaCliente";
import type { TipoRecordatorio } from "../citas";
import type { Cita, Cliente, Perfil, Vehiculo } from "../tipos";

/*
 * Los WhatsApp que el servidor del taller (carpeta «bot») tiene que enviar ahora.
 * Se arman aquí, con el mismo texto que se envía a mano desde la app.
 */

/** Lo que entrega la base (función bot_trabajo) para un taller con el WhatsApp conectado. */
export type TrabajoBot = {
  desde: string | null;
  perfil: Pick<Perfil, "nombre_taller" | "direccion" | "prefijo_pais"> | null;
  citas: Cita[];
  clientes: Pick<Cliente, "id" | "nombre" | "telefono">[];
  vehiculos: Pick<Vehiculo, "id" | "marca" | "modelo" | "placa">[];
  /** Citas en que el taller tocó «Enviar ahora». */
  pedidos?: { cita: string; tipo: string }[];
};

/** La vista previa del enlace (título, texto e imagen), la misma que arma WhatsApp al enviarlo a mano. */
export type VistaBot = { url: string; titulo: string; descripcion: string; imagen: string };
export type MensajeBot = { cita: string; marca: string; numero: string; texto: string; vista: VistaBot | null };

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const PERFIL_VACIO = { nombre_taller: "", direccion: "", prefijo_pais: "56" };

const aTipo = (t: string): TipoRecordatorio | null => (t === "agendada" ? "agendada" : t === "1440" ? 1440 : t === "60" ? 60 : null);

/**
 * Primero lo que el taller pidió enviar ahora; después los recordatorios que tocan.
 * Lo que tocaba antes de conectar el WhatsApp no se envía solo: queda para enviarlo a mano desde la app.
 */
export function mensajesDelBot(t: TrabajoBot, origen: string, ahora: number): MensajeBot[] {
  const perfil = { ...PERFIL_VACIO, ...t.perfil };
  const desde = t.desde ? Date.parse(t.desde) : ahora;
  const clientes = t.clientes as Cliente[];
  const vehiculos = t.vehiculos as Vehiculo[];
  const armar = (cita: Cita, tipo: TipoRecordatorio): MensajeBot => {
    const { nombre, telefono } = personaDe(cita, clientes);
    const enlace = enlaceCalendario(cita, origen);
    const texto = mensajeRecordatorio(tipo, cita, nombre, perfil, enlace, ahora, vehiculoDe(cita, vehiculos));
    const vista = enlace
      ? {
          url: enlace, imagen: `${enlace}/imagen`, titulo: `Tu cita en ${perfil.nombre_taller.trim() || "el taller"}`,
          descripcion: `${mayuscula(fechaChile(cita.fecha))}. Toca para confirmar si vienes.`,
        }
      : null;
    return { cita: cita.id, marca: claveRecordatorio(cita, tipo), numero: numeroWhatsApp(telefono, perfil), texto, vista };
  };
  const pedidos = (t.pedidos ?? []).flatMap(({ cita: id, tipo }) => {
    const cita = t.citas.find((c) => c.id === id);
    const cual = aTipo(tipo);
    return cita && cual !== null ? [armar(cita, cual)] : [];
  });
  const pedidas = new Set(pedidos.map((m) => m.cita));
  const tocan = porRecordar(t.citas, clientes, perfil, ahora)
    .filter(({ cita, tipo }) => !pedidas.has(cita.id) && (momentoRecordatorio(cita, tipo) ?? 0) >= desde - 60_000)
    .map(({ cita, tipo }) => armar(cita, tipo));
  return [...pedidos, ...tocan];
}
