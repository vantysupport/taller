import { create } from "zustand";
import { momentoRecordatorio, type TipoRecordatorio } from "./citas";
import { supabase } from "./repo";

/*
 * WhatsApp automático: el servidor gratis (carpeta «bot», en Render) envía solo los recordatorios de las citas.
 * Aquí la app ve en qué va y le pide el código para conectar el WhatsApp del taller.
 */

export type EstadoBot = "esperando" | "vincular" | "codigo" | "conectado" | "desconectado";
export type Bot = { estado: EstadoBot; telefono: string; codigo: string; visto_en: string | null; conectado_en: string | null };

/** bot: undefined si todavía no se sabe, null si no está activado. pedidos: citas con «Enviar ahora» por cumplir. */
export const useBot = create<{ bot: Bot | null | undefined; pedidos: string[] }>(() => ({ bot: undefined, pedidos: [] }));

/** El servidor revisa cada 30 segundos. Si pasa más que esto sin noticias, se avisa que no responde. */
const SIN_NOTICIAS = 20 * 60_000;

export const servidorVivo = (b: Bot | null | undefined, ahora: number) => Boolean(b?.visto_en && ahora - Date.parse(b.visto_en) < SIN_NOTICIAS);
export const botActivo = (b: Bot | null | undefined, ahora: number): b is Bot => b?.estado === "conectado" && servidorVivo(b, ahora);

/** Lo que tocaba antes de conectar el WhatsApp se envía a mano; lo demás lo envía el servidor. */
export function loEnviaSolo(b: Bot | null | undefined, c: Parameters<typeof momentoRecordatorio>[0], tipo: TipoRecordatorio, ahora: number): boolean {
  if (!botActivo(b, ahora)) return false;
  const desde = Date.parse(b.conectado_en ?? "") || ahora;
  return (momentoRecordatorio(c, tipo) ?? 0) >= desde - 60_000;
}

export async function refrescarBot(): Promise<void> {
  if (!supabase) return;
  const [{ data, error }, pedidos] = await Promise.all([
    supabase.from("bots").select("estado, telefono, codigo, visto_en, conectado_en").maybeSingle(),
    supabase.from("bot_pedidos").select("cita_id"),
  ]);
  if (error) return;
  const antes = useBot.getState();
  if (JSON.stringify(antes.bot) !== JSON.stringify(data)) useBot.setState({ bot: (data as Bot | null) ?? null });
  const ids = ((pedidos.data ?? []) as { cita_id: string }[]).map((p) => p.cita_id).sort();
  if (!pedidos.error && ids.join(" ") !== antes.pedidos.join(" ")) useBot.setState({ pedidos: ids });
}

/** La clave para Render. Se muestra una sola vez. */
export async function crearClaveBot(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("bot_crear");
  await refrescarBot();
  return error || typeof data !== "string" ? null : data;
}

export async function pedirCodigoBot(numero: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("bot_vincular", { p_telefono: numero });
  await refrescarBot();
  return !error && data === true;
}

/** «Enviar ahora»: el servidor lo envía en su próxima vuelta (menos de un minuto). */
export async function pedirEnvioBot(cita: string, tipo: TipoRecordatorio): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("bot_pedir_envio", { p_cita: cita, p_tipo: String(tipo) });
  if (error || data !== true) return false;
  useBot.setState((s) => ({ pedidos: [...new Set([...s.pedidos, cita])].sort() }));
  return true;
}

export async function apagarBot(): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc("bot_apagar");
  await refrescarBot();
  return !error;
}

/** Para mostrar en pantalla: «ABCD-EFGH». */
export const codigoBonito = (codigo: string) => (codigo.length === 8 ? `${codigo.slice(0, 4)}-${codigo.slice(4)}` : codigo);
