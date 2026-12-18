/*
 * Leer el auto con el ELM327 desde el navegador (PC, notebook o tablet), sin la app de Android.
 * - ELM327 Bluetooth clásico: en Windows, al emparejarlo aparece como un puerto COM; Chrome y Edge lo abren con Web Serial.
 * - ELM327 BLE (Bluetooth 4.0): se conecta directo con Web Bluetooth.
 * - ELM327 USB: también es un puerto COM.
 * Solo se mandan comandos de lectura (los mismos que la app de Android 1.3). Borrar códigos se hace desde la app.
 */
import { numeroProtocolo, PRIORIDAD_VIVO, tramas } from "@/lib/obd";
import { pedidosFoto } from "@/lib/obdMas";

export const VERSION_WEB = "web-1.3.9";

/** Un canal de texto con el ELM327 (puerto serie o BLE). */
export interface Canal {
  nombre: string;
  escribir(texto: string): Promise<void>;
  cerrar(): Promise<void>;
}

type Avisar = (texto: string, avance: number) => void;

/* Tipos mínimos de Web Serial y Web Bluetooth (no vienen en la librería de TypeScript). */
interface PuertoSerie {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?(): { bluetoothServiceClassId?: string | number; usbVendorId?: number };
}
interface Caracteristica extends EventTarget {
  properties: { write: boolean; writeWithoutResponse: boolean; notify: boolean; indicate: boolean };
  value?: DataView;
  startNotifications(): Promise<Caracteristica>;
  writeValue(b: BufferSource): Promise<void>;
  writeValueWithoutResponse?(b: BufferSource): Promise<void>;
}
interface ServicioBle { getCharacteristics(): Promise<Caracteristica[]> }
interface EquipoBle extends EventTarget {
  name?: string;
  gatt?: { connect(): Promise<{ getPrimaryServices(): Promise<ServicioBle[]>; disconnect(): void; connected: boolean }> };
}
type NavegadorConElm = Navigator & {
  serial?: { requestPort(o?: { allowedBluetoothServiceClassIds?: string[] }): Promise<PuertoSerie> };
  bluetooth?: { requestDevice(o: { acceptAllDevices: boolean; optionalServices: (string | number)[] }): Promise<EquipoBle> };
};

const SPP = "00001101-0000-1000-8000-00805f9b34fb";
/** Servicios BLE que usan los ELM327 más comunes (Vgate, OBDLink CX, clones FFF0/FFE0, Microchip, iCar). */
const SERVICIOS_BLE: (string | number)[] = [0xfff0, 0xffe0, 0x18f0, 0xae30, "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455"];

export const hayPuertoSerie = () => typeof navigator !== "undefined" && !!(navigator as NavegadorConElm).serial;
export const hayBle = () => typeof navigator !== "undefined" && !!(navigator as NavegadorConElm).bluetooth;

/** El texto que llega del ELM327 se junta aquí hasta el «>». */
class Buzon {
  texto = "";
  private espera: (() => void) | null = null;
  agregar(t: string) {
    this.texto += t;
    this.espera?.();
  }
  /** Espera hasta el «>» o hasta que pase el tiempo. */
  async hastaPrompt(ms: number): Promise<string> {
    const fin = Date.now() + ms;
    while (!this.texto.includes(">") && Date.now() < fin) {
      await new Promise<void>((ok) => {
        const t = setTimeout(ok, Math.min(100, fin - Date.now()));
        this.espera = () => { clearTimeout(t); ok(); };
      });
      this.espera = null;
    }
    const r = this.texto.split(">")[0];
    this.texto = "";
    return r;
  }
}

export interface Elm {
  canal: Canal;
  cmd(c: string, ms: number): Promise<string>;
}

function crearElm(canal: Canal, buzon: Buzon, senal: AbortSignal): Elm {
  let cola = Promise.resolve("");
  return {
    canal,
    cmd(c, ms) {
      // Un comando a la vez: el ELM327 contesta en orden.
      cola = cola.catch(() => "").then(async () => {
        if (senal.aborted) throw new Error("cancelado");
        buzon.texto = "";
        await canal.escribir(`${c}\r`);
        return (await buzon.hastaPrompt(ms)).replace(/\r/g, "\n").replace(/\n+/g, "\n").trim();
      });
      return cola;
    },
  };
}

/** Abre un ELM327 Bluetooth clásico o USB (puerto COM). El navegador muestra la lista para elegirlo. */
export async function abrirPuerto(senal: AbortSignal): Promise<Elm> {
  const serial = (navigator as NavegadorConElm).serial;
  if (!serial) throw new Error("Este navegador no abre puertos: usa Chrome o Edge en el computador.");
  const puerto = await serial.requestPort({ allowedBluetoothServiceClassIds: [SPP] });
  await puerto.open({ baudRate: 38400 });
  if (!puerto.readable || !puerto.writable) throw new Error("El puerto no se pudo abrir.");
  const buzon = new Buzon();
  const lector = puerto.readable.getReader();
  const escritor = puerto.writable.getWriter();
  const dec = new TextDecoder();
  let abierto = true;
  void (async () => {
    try {
      while (abierto) {
        const { value, done } = await lector.read();
        if (done) break;
        if (value) buzon.agregar(dec.decode(value, { stream: true }));
      }
    } catch {
      // Se desconectó: los comandos siguientes vencen por tiempo.
    }
  })();
  const canal: Canal = {
    nombre: "puerto",
    escribir: (t) => escritor.write(new TextEncoder().encode(t)),
    async cerrar() {
      abierto = false;
      try { await lector.cancel(); } catch { /* ya cerrado */ }
      lector.releaseLock();
      escritor.releaseLock();
      try { await puerto.close(); } catch { /* ya cerrado */ }
    },
  };
  return crearElm(canal, buzon, senal);
}

/** Abre un ELM327 BLE (Bluetooth 4.0). */
export async function abrirBle(senal: AbortSignal): Promise<Elm> {
  const bt = (navigator as NavegadorConElm).bluetooth;
  if (!bt) throw new Error("Este navegador no tiene Bluetooth: usa Chrome o Edge.");
  const equipo = await bt.requestDevice({ acceptAllDevices: true, optionalServices: SERVICIOS_BLE });
  const gatt = await equipo.gatt?.connect();
  if (!gatt) throw new Error("No se pudo conectar con el equipo.");
  let escribir: Caracteristica | null = null;
  let recibir: Caracteristica | null = null;
  for (const s of await gatt.getPrimaryServices().catch(() => [] as ServicioBle[])) {
    for (const c of await s.getCharacteristics().catch(() => [] as Caracteristica[])) {
      if (!recibir && (c.properties.notify || c.properties.indicate)) recibir = c;
      if (!escribir && (c.properties.write || c.properties.writeWithoutResponse)) escribir = c;
    }
    if (escribir && recibir) break;
  }
  if (!escribir || !recibir) {
    gatt.disconnect();
    throw new Error("Ese equipo no habla como un ELM327. Si tu ELM327 es Bluetooth clásico, empareja primero en Windows y usa «Puerto COM».");
  }
  const buzon = new Buzon();
  const dec = new TextDecoder();
  recibir.addEventListener("characteristicvaluechanged", (e) => {
    const v = (e.target as Caracteristica).value;
    if (v) buzon.agregar(dec.decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)));
  });
  await recibir.startNotifications();
  const w = escribir;
  const canal: Canal = {
    nombre: equipo.name ?? "BLE",
    async escribir(t) {
      const b = new TextEncoder().encode(t);
      for (let i = 0; i < b.length; i += 20) {
        const trozo = b.slice(i, i + 20);
        if (w.properties.writeWithoutResponse && w.writeValueWithoutResponse) await w.writeValueWithoutResponse(trozo);
        else await w.writeValue(trozo);
      }
    },
    async cerrar() {
      try { gatt.disconnect(); } catch { /* ya cerrado */ }
    },
  };
  return crearElm(canal, buzon, senal);
}

/* ---------- La lectura: los mismos pasos que la app de Android ---------- */

/** Datos clave que se piden aunque el auto no los anote como disponibles (MAP, MAF, presión de combustible…). */
export const PREGUNTAR_IGUAL = ["010B", "0110", "010A", "0122", "0123", "0133", "0142", "0146", "015C", "015E"];
const DATOS = ["0104", "0105", "0106", "0107", "0108", "0109", "010B", "010C", "010D", "010E", "010F", "0110", "0111", "0114", "0115", "011F", "0121", "012F", "0133", "0142", "0146", "015C"];
const CONGELADO = ["020400", "020500", "020600", "020700", "020B00", "020C00", "020D00", "021100"];
const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function respondio(r: string): boolean {
  const t = r.toUpperCase();
  return !!t && !/NO DATA|\?|ERROR|UNABLE|STOPPED/.test(t) && /[0-9A-F]{2}/.test(t);
}

/** Los mapas de 32 bits que siguen a «41 xx» (o «46 xx») en cada línea. */
export function mapas(respuesta: string, base: number, cabeza: string): number[] {
  const res: number[] = [];
  const pid = hex2(base);
  for (const linea of respuesta.toUpperCase().split(/[\r\n>]+/)) {
    const t = linea.trim().split(/\s+/);
    for (let i = 0; i + 5 < t.length; i++) {
      if (t[i] !== cabeza || t[i + 1] !== pid) continue;
      const bytes = t.slice(i + 2, i + 6).map((x) => parseInt(x, 16));
      if (bytes.every((x) => Number.isInteger(x) && x >= 0 && x < 256)) res.push(((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3]);
      break;
    }
  }
  return res;
}

type Par = { c: string; r: string };

async function soportados(elm: Elm, cabeza: "41" | "46", primera: string, obd: Par[], senal: AbortSignal): Promise<string[]> {
  const servicio = cabeza === "46" ? "06" : "01";
  const si = new Set<number>();
  let r = primera;
  for (let base = 0; base <= 0xe0 && !senal.aborted; base += 0x20) {
    if (base > 0) {
      if (!si.has(base)) break;
      const c = servicio + hex2(base);
      r = await elm.cmd(c, 3000);
      obd.push({ c, r });
    }
    for (const bits of mapas(r, base, cabeza)) for (let i = 0; i < 32; i++) if (bits & (2 ** (31 - i))) si.add(base + i + 1);
  }
  return [...si].sort((a, b) => a - b).filter((p) => p % 0x20 && !(servicio === "01" && (p === 1 || p === 2))).slice(0, 120).map((p) => servicio + hex2(p));
}

export interface ResultadoWeb {
  v: 1;
  app: string;
  elm: string;
  bateria: string;
  protocolo: string;
  obd: Par[];
  modulos?: Record<string, string>[];
  sin_respuesta?: true;
  corte?: "datos" | "congelado" | "modulos" | "pruebas";
  vivo?: { pids: string[]; t: number[]; m: Record<string, string[]> };
  /** Los datos en vivo que tiene el auto (para la vista en vivo). */
  _soportados: string[];
}

/** Lo que va pasando durante la lectura, para dibujar el escaneo en vivo (pasos y topología). */
export type PasoEscaneo = "conectar" | "protocolo" | "datos" | "congelado" | "modulos" | "pruebas";
export type EventoEscaneo =
  | { tipo: "paso"; paso: PasoEscaneo }
  | { tipo: "protocolo"; protocolo: string; ofrece: number }
  | { tipo: "direccion"; direccion: string; ext: boolean }
  | { tipo: "modulo"; modulo: Record<string, string>; ext: boolean };

export async function escanear(elm: Elm, avisar: Avisar, senal: AbortSignal, alEvento: (e: EventoEscaneo) => void = () => undefined): Promise<ResultadoWeb> {
  const obd: Par[] = [];
  alEvento({ tipo: "paso", paso: "conectar" });
  avisar("Preparando el ELM327…", 5);
  const r: ResultadoWeb = { v: 1, app: VERSION_WEB, elm: await elm.cmd("ATZ", 4000), bateria: "", protocolo: "", obd, _soportados: [] };
  for (const c of ["ATE0", "ATL0", "ATS1", "ATH1", "ATAT1", "ATSP0"]) await elm.cmd(c, 1500);
  r.bateria = await elm.cmd("ATRV", 2000);
  alEvento({ tipo: "paso", paso: "protocolo" });
  avisar("Buscando cómo habla el auto (puede tardar)…", 10);
  let inicio = await elm.cmd("0100", 20000);
  const protocolos = ["6", "8", "7", "9", "5", "4", "3", "1", "2"];
  for (let i = 0; !respondio(inicio) && i < protocolos.length && !senal.aborted; i++) {
    avisar(`Probando otra forma de hablar con el auto (${i + 1} de ${protocolos.length})…`, 10);
    await elm.cmd(`ATSP${protocolos[i]}`, 1500);
    inicio = await elm.cmd("0100", 8000);
  }
  obd.push({ c: "0100", r: inicio });
  r.protocolo = await elm.cmd("ATDPN", 1500);
  if (!respondio(inicio)) return { ...r, sin_respuesta: true };

  avisar("Viendo qué datos en vivo tiene el auto…", 11);
  const sop = await soportados(elm, "41", inicio, obd, senal);
  r._soportados = sop;
  alEvento({ tipo: "protocolo", protocolo: r.protocolo, ofrece: sop.length });
  alEvento({ tipo: "paso", paso: "datos" });
  const todos = ["0101", "03", "07", "0A", "0902", "0904", "0906", "0908", "090A", "090B", ...(sop.length ? sop : DATOS)];
  // Si el ELM327 se corta a mitad, se entrega lo que alcanzó a leer.
  const seguro = async (parte: NonNullable<ResultadoWeb["corte"]>, paso: () => Promise<void>) => {
    try {
      await paso();
      return true;
    } catch (e) {
      if (senal.aborted) throw e;
      r.corte = parte;
      return false;
    }
  };
  const ok = await seguro("datos", async () => {
    for (let i = 0; i < todos.length; i++) {
      avisar(`Leyendo códigos y datos del motor… (${i + 1} de ${todos.length})`, 12 + Math.round((i * 20) / todos.length));
      obd.push({ c: todos[i], r: await elm.cmd(todos[i], todos[i].startsWith("09") ? 5000 : 3000) });
    }
  });
  if (!ok) return r;
  // Algunos computadores no anotan en su lista datos que sí tienen: se les pregunta igual (solo lectura).
  if (sop.length) {
    await seguro("datos", async () => {
      for (const extra of PREGUNTAR_IGUAL) {
        if (sop.includes(extra) || senal.aborted) continue;
        avisar(`Preguntando datos que el auto no anotó en su lista (${extra.slice(2)})…`, 32);
        const rr = await elm.cmd(extra, 1500);
        if (datosPid(rr, parseInt(extra.slice(2), 16), r.protocolo)) {
          obd.push({ c: extra, r: rr });
          sop.push(extra);
        }
      }
    });
    delete r.corte;
  }
  alEvento({ tipo: "paso", paso: "congelado" });
  if (!(await seguro("congelado", () => congelado(elm, sop, obd, avisar)))) return r;
  const p = r.protocolo.toUpperCase().trim().replace(/^A(?=.$)/, "");
  const ext = p === "7" || p === "9";
  if (["6", "7", "8", "9"].includes(p)) alEvento({ tipo: "paso", paso: "modulos" });
  if (["6", "7", "8", "9"].includes(p) && !(await seguro("modulos", async () => { r.modulos = []; await buscarModulos(elm, r.modulos, avisar, senal, ext, alEvento); }))) return r;
  // Modo 06 al final: algunos ELM327 baratos se cortan con estas respuestas largas.
  if (["6", "7", "8", "9"].includes(p)) {
    alEvento({ tipo: "paso", paso: "pruebas" });
    await seguro("pruebas", () => pruebas(elm, obd, avisar, senal));
  }
  return r;
}

async function congelado(elm: Elm, sop: string[], obd: Par[], avisar: Avisar) {
  const causa = await elm.cmd("020200", 3000);
  obd.push({ c: "020200", r: causa });
  if (respondio(causa) && !/42020{6}/.test(causa.replace(/\s/g, "").toUpperCase())) {
    const cong = sop.length ? sop.map((c) => `02${c.slice(2)}00`) : CONGELADO;
    for (let i = 0; i < cong.length; i++) {
      avisar(`Leyendo el cuadro congelado… (${i + 1} de ${cong.length})`, 32 + Math.round((i * 6) / cong.length));
      obd.push({ c: cong[i], r: await elm.cmd(cong[i], 3000) });
    }
  }
}

async function pruebas(elm: Elm, obd: Par[], avisar: Avisar, senal: AbortSignal) {
  avisar("Leyendo las pruebas que hizo el computador…", 90);
  const i06 = await elm.cmd("0600", 4000);
  obd.push({ c: "0600", r: i06 });
  if (!respondio(i06)) return;
  const mids = await soportados(elm, "46", i06, obd, senal);
  for (let i = 0; i < mids.length; i++) {
    avisar(`Leyendo las pruebas que hizo el computador… (${i + 1} de ${mids.length})`, 90 + Math.round((i * 8) / mids.length));
    const c = `06${mids[i].slice(2)}`;
    obd.push({ c, r: await elm.cmd(c, 4000) });
  }
}

async function buscarModulos(elm: Elm, modulos: Record<string, string>[], avisar: Avisar, senal: AbortSignal, ext = false, alEvento: (e: EventoEscaneo) => void = () => undefined) {
  await elm.cmd("ATCAF1", 1000);
  await elm.cmd("ATST19", 1000);
  if (ext) await elm.cmd("ATCP18", 1000);
  const dirs = ext ? direcciones29() : direccionesModulos();
  const conTres = ext ? PRIMERO_29.length : dirs.length;
  for (let i = 0; i < dirs.length && !senal.aborted; i++) {
    const h = dirs[i].toString(16).toUpperCase().padStart(ext ? 2 : 3, "0");
    const respuesta = ext ? `18DAF1${h}` : (dirs[i] + 8).toString(16).toUpperCase();
    avisar(`Buscando módulos del auto… (${i + 1} de ${dirs.length}, encontrados ${modulos.length})`, 45 + Math.round((i * 43) / dirs.length));
    alEvento({ tipo: "direccion", direccion: ext ? `18DA${h}F1` : h, ext });
    await elm.cmd(ext ? `ATSHDA${h}F1` : `ATSH${h}`, 1000);
    await elm.cmd(`ATCRA${respuesta}`, 1000);
    // Tres formas de preguntar, todas de lectura: UDS (módulos nuevos) y KWP sobre CAN (más antiguos).
    let presente = "";
    for (const prueba of i < conTres ? ["3E00", "22F190", "1800FF00"] : ["3E00"]) {
      const r = await elm.cmd(prueba, 600);
      if (contestoElMismo(r, respuesta, ext)) { presente = r; break; }
    }
    if (!presente) continue;
    // Identificación estándar (ISO 14229): nombre, número de pieza, versión de software y serie.
    const m: Record<string, string> = {
      id: ext ? `18DA${h}F1` : h, presente,
      nombre: await elm.cmd("22F197", 2000), pieza: await elm.cmd("22F187", 2000),
      software: await elm.cmd("22F189", 2000), serie: await elm.cmd("22F18C", 2000),
    };
    m.dtc = await elm.cmd("1902FF", 4000);
    if (m.dtc.replace(/\s/g, "").includes("7F19") || !respondio(m.dtc)) m.dtc_kwp = await elm.cmd("1800FF00", 4000);
    // El cuadro congelado de cada falla de este módulo (UDS 19 04, solo lectura).
    const pedidos = pedidosFoto(tramas(m.dtc, ext ? "7" : "6").find((t) => t.datos[0] === 0x59)?.datos ?? []);
    const fotos: string[] = [];
    for (const p of pedidos) {
      if (senal.aborted) break;
      fotos.push(await elm.cmd(p, 3000));
    }
    const conFotos: Record<string, string | string[]> = fotos.length ? { ...m, fotos } : m;
    modulos.push(conFotos as Record<string, string>);
    alEvento({ tipo: "modulo", modulo: m, ext });
  }
  await elm.cmd("ATCRA", 1000);
  await elm.cmd(ext ? "ATSHDB33F1" : "ATSH7DF", 1000);
}

/** Las direcciones CAN de diagnóstico, primero las de los sistemas más comunes (motor, ABS, airbag, carrocería, tablero). */
export function direccionesModulos(): number[] {
  const grupos = [0x7e0, 0x7d0, 0x7c0, 0x7b0, 0x7a0, 0x770, 0x760, 0x750, 0x740, 0x730, 0x720, 0x710, 0x700, 0x790, 0x780];
  return grupos.flatMap((g) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => g + i));
}

/** Red de 29 bits: primero motor, transmisión y las direcciones más usadas; después todas las demás. */
const PRIMERO_29 = [0x10, 0x11, 0x18, 0x19, 0x17, 0x1e, 0x28, 0x29, 0x2a, 0x58, 0x40, 0x60, 0x30, 0x50, 0x98];
export function direcciones29(): number[] {
  const resto = Array.from({ length: 256 }, (_, i) => i).filter((x) => x !== 0xf1 && !PRIMERO_29.includes(x));
  return [...PRIMERO_29, ...resto];
}

/** El módulo contestó con su propia dirección de respuesta (la suya + 8, o 18DAF1xx), no otro computador. Cualquier respuesta vale. */
export function contestoElMismo(respuesta: string, esperado: string, ext = false): boolean {
  if (!respondio(respuesta)) return false;
  return tramas(respuesta, ext ? "7" : "6").some((t) => t.ecu === esperado && t.datos.length > 0);
}

/**
 * Los bytes que siguen a «41 pid» (del motor, 7E8, si contestan varios), en hex sin espacios.
 * En CAN arma los mensajes de varias líneas (los datos del DPF, turbo o escape vienen así).
 */
export function datosPid(respuesta: string, pid: number, protocolo = ""): string {
  const proto = numeroProtocolo(protocolo);
  if (["6", "7", "8", "9"].includes(proto)) {
    const buenas = tramas(respuesta, proto).filter((t) => t.datos[0] === 0x41 && t.datos[1] === pid);
    const t = buenas.find((x) => x.ecu === "7E8" || x.ecu.endsWith("10")) ?? buenas[0];
    if (t) return t.datos.slice(2, 14).map(hex2).join("");
  }
  const p = hex2(pid);
  let mejor = "";
  for (const linea of respuesta.toUpperCase().split(/[\r\n>]+/)) {
    const t = linea.trim().split(/\s+/);
    for (let i = 0; i + 2 < t.length; i++) {
      if (t[i] !== "41" || t[i + 1] !== p) continue;
      const s = t.slice(i + 2, i + 6).filter((x) => /^[0-9A-F]{2}$/.test(x)).join("");
      if (!mejor || linea.trim().startsWith("7E8")) mejor = s;
      break;
    }
  }
  return mejor;
}

/** Hasta 20 datos en vivo, en el orden que más sirve, de los que tiene el auto. */
export function pidsVivo(sop: string[]): number[] {
  const tiene = new Set(sop.length ? sop : DATOS);
  return PRIORIDAD_VIVO.filter((p) => tiene.has(`01${hex2(p)}`)).slice(0, 20);
}

/**
 * Lee los datos en vivo una y otra vez hasta que se pida parar. Muestra cada vuelta y graba hasta 300
 * (si se llena, deja una de cada dos y graba más espaciado). Devuelve la grabación con el formato de la app.
 */
export type GrabacionVivo = { pids: string[]; t: number[]; m: Record<string, string[]> };

export async function grabarVivo(
  elm: Elm, pids: number[], protocolo: string, alLeer: (vuelta: Map<number, string>) => void, parar: AbortSignal,
  /** Recibe una función que da lo grabado hasta ese momento (para enviar sin detener los datos en vivo). */
  alEmpezar?: (foto: () => GrabacionVivo) => void,
): Promise<GrabacionVivo> {
  await elm.cmd("ATSH7DF", 1000).catch(() => "");
  let t: number[] = [];
  const series = new Map<number, string[]>(pids.map((p) => [p, []]));
  alEmpezar?.(() => ({ pids: pids.map(hex2), t: [...t], m: Object.fromEntries(pids.map((p) => [hex2(p), [...series.get(p)!]])) }));
  const inicio = Date.now();
  let paso = 1;
  for (let ciclo = 0; !parar.aborted; ciclo++) {
    const vuelta = new Map<number, string>();
    for (const p of pids) {
      if (parar.aborted) break;
      vuelta.set(p, datosPid(await elm.cmd(`01${hex2(p)}`, 1000), p, protocolo));
    }
    alLeer(vuelta);
    if (ciclo % paso === 0 && vuelta.size === pids.length) {
      t.push(Date.now() - inicio);
      for (const p of pids) series.get(p)!.push(vuelta.get(p) ?? "");
      if (t.length >= 300) {
        t = t.filter((_, i) => i % 2 === 0);
        for (const p of pids) series.set(p, series.get(p)!.filter((_, i) => i % 2 === 0));
        paso *= 2;
      }
    }
  }
  return { pids: pids.map(hex2), t, m: Object.fromEntries(pids.map((p) => [hex2(p), series.get(p)!])) };
}

/** El resultado en el mismo formato que manda la app de Android (#obd=…), para el mismo lector. */
export function empaquetar(r: ResultadoWeb): string {
  const { _soportados, ...limpio } = r;
  void _soportados;
  const b = new TextEncoder().encode(JSON.stringify(limpio));
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
