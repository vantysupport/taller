/*
 * repar.mecanic · WhatsApp automático
 *
 * Programa que queda encendido en un servidor gratis (Render) y envía solo los WhatsApp de las citas
 * desde el WhatsApp del taller, conectado como «dispositivo vinculado» (igual que WhatsApp Web).
 *
 * Solo necesita la variable CLAVE_BOT: la clave que el taller crea en la app, en Citas › WhatsApp automático.
 * La sesión de WhatsApp se guarda en la base, así que sobrevive si Render reinicia el servidor.
 * Los mensajes los arma la app (/api/bot), con el mismo texto que se envía a mano.
 *
 * Método no oficial: WhatsApp podría bloquear el número si lo considera abuso. Por eso envía pocos mensajes,
 * con pausas, solo a clientes con cita.
 */
import { createServer } from "node:http";
import makeWASocket, {
  Browsers, BufferJSON, DisconnectReason, initAuthCreds, makeCacheableSignalKeyStore, prepareWAMessageMedia, proto,
} from "baileys";
import pino from "pino";

const APP = (process.env.APP_URL || "https://taller-seven-rust.vercel.app").trim().replace(/\/+$/, "");
const CLAVE = (process.env.CLAVE_BOT || "").trim().toLowerCase();
const MI_URL = (process.env.RENDER_EXTERNAL_URL || "").trim().replace(/\/+$/, "");
const PUERTO = Number(process.env.PORT) || 10000;
const CADA = 30_000;

const registro = pino({ level: process.env.NIVEL_REGISTRO || "warn" });
const decir = (...t) => console.log(new Date().toISOString(), ...t);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- La base (funciones bot_* de Supabase) ----------

let config = null;

/** La dirección y la llave pública de la base las entrega la app: aquí no se escribe nada a mano. */
async function cargarConfig() {
  const r = await fetch(`${APP}/api/bot`, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`La app respondió ${r.status}`);
  const c = await r.json();
  if (!c.base || !c.llave) throw new Error("La app no tiene base configurada");
  config = c;
}

async function base(funcion, cuerpo = {}) {
  const r = await fetch(`${config.base}/rest/v1/rpc/${funcion}`, {
    method: "POST",
    headers: { apikey: config.llave, "Content-Type": "application/json" },
    body: JSON.stringify({ p_clave: CLAVE, ...cuerpo }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`${funcion} respondió ${r.status}`);
  const texto = await r.text();
  return texto ? JSON.parse(texto) : null;
}

const latido = (estado = null, codigo = null) => base("bot_latido", { p_estado: estado, p_codigo: codigo, p_url: MI_URL || null });

// ---------- La sesión de WhatsApp, guardada en la base ----------

/** Igual que useMultiFileAuthState de Baileys, pero en la base. `vigente` evita que un socket viejo pise la sesión nueva. */
async function sesionGuardada(vigente) {
  const leer = async (nombres) => {
    const filas = (await base("bot_claves_leer", { p_nombres: nombres })) ?? [];
    return Object.fromEntries(filas.map((f) => [f.nombre, JSON.parse(f.valor, BufferJSON.reviver)]));
  };
  let cola = Promise.resolve();
  const guardar = (datos) => {
    if (!vigente()) return cola;
    cola = cola.then(async () => {
      for (let intento = 1; intento <= 4; intento++) {
        try {
          return await base("bot_claves_guardar", { p_datos: datos });
        } catch (e) {
          if (intento === 4) decir("No se pudo guardar la sesión:", e.message);
          else await espera(2000 * intento);
        }
      }
    });
    return cola;
  };
  const creds = (await leer(["creds"])).creds ?? initAuthCreds();
  return {
    creds,
    keys: {
      get: async (tipo, ids) => {
        const datos = await leer(ids.map((id) => `${tipo}-${id}`));
        return Object.fromEntries(ids.map((id) => {
          let valor = datos[`${tipo}-${id}`] ?? null;
          if (tipo === "app-state-sync-key" && valor) valor = proto.Message.AppStateSyncKeyData.fromObject(valor);
          return [id, valor];
        }));
      },
      set: async (data) => {
        const cambios = {};
        for (const tipo in data) {
          for (const id in data[tipo]) {
            const valor = data[tipo][id];
            cambios[`${tipo}-${id}`] = valor ? JSON.stringify(valor, BufferJSON.replacer) : null;
          }
        }
        await guardar(cambios);
      },
    },
    guardarCreds: () => guardar({ creds: JSON.stringify(creds, BufferJSON.replacer) }),
    olvidar: () => guardar({ creds: null }),
  };
}

// ---------- Conexión ----------

/** El socket actual. `vincular` es el número al que se le pidió el código, si se está conectando por primera vez. */
let actual = null;

async function cerrar(salir = false) {
  const s = actual;
  actual = null;
  if (!s) return;
  try {
    if (salir) await s.sock.logout();
    else s.sock.end(undefined);
  } catch {
    // Ya estaba cerrado.
  }
}

async function iniciar(vincular = null) {
  const yo = { sock: null, abierto: false, vincular, codigoPedido: false };
  actual = yo;
  const vigente = () => actual === yo;
  const sesion = await sesionGuardada(vigente);
  if (!vincular && !sesion.creds.registered) {
    actual = null;
    return;
  }
  const sock = makeWASocket({
    auth: { creds: sesion.creds, keys: makeCacheableSignalKeyStore(sesion.keys, registro) },
    logger: registro,
    browser: Browsers.ubuntu("Chrome"),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    generateHighQualityLinkPreview: false,
  });
  yo.sock = sock;
  sock.ev.on("creds.update", () => void sesion.guardarCreds());
  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (!vigente()) return;
    // Para conectar por primera vez se pide un código de 8 letras, que el taller escribe en su teléfono.
    if (qr && vincular && !yo.codigoPedido && !sesion.creds.registered) {
      yo.codigoPedido = true;
      try {
        const codigo = await sock.requestPairingCode(vincular);
        decir("Código para conectar listo");
        await latido("codigo", codigo);
      } catch (e) {
        decir("No se pudo pedir el código:", e.message);
        await latido("desconectado").catch(() => {});
      }
    }
    if (connection === "open") {
      yo.abierto = true;
      yo.vincular = null;
      decir("WhatsApp conectado");
      await latido("conectado").catch(() => {});
    }
    if (connection === "close") {
      yo.abierto = false;
      const motivo = lastDisconnect?.error?.output?.statusCode;
      actual = null;
      if (motivo === DisconnectReason.loggedOut) {
        decir("WhatsApp cerró la sesión: hay que volver a conectar desde la app");
        await sesion.olvidar();
        await latido("desconectado").catch(() => {});
      } else if (motivo === DisconnectReason.restartRequired) {
        // Justo después de escribir el código, WhatsApp pide reconectar con la sesión nueva.
        await iniciar();
      } else if (vincular && !sesion.creds.registered) {
        decir("El código venció sin usarse");
        await latido("desconectado").catch(() => {});
      } else {
        decir(`Conexión cerrada (${motivo ?? "sin motivo"}), se reintenta`);
      }
    }
  });
}

// ---------- Envío ----------

/** La vista previa del enlace, con la imagen de la cita, como cuando se envía a mano. */
async function vistaPrevia(sock, v) {
  if (!v) return undefined;
  try {
    const r = await fetch(v.imagen, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`imagen ${r.status}`);
    const imagen = Buffer.from(await r.arrayBuffer());
    const { imageMessage } = await prepareWAMessageMedia({ image: imagen }, { upload: sock.waUploadToServer, mediaTypeOverride: "thumbnail-link", logger: registro });
    return {
      "canonical-url": v.url, "matched-text": v.url, title: v.titulo, description: v.descripcion, originalThumbnailUrl: v.imagen,
      jpegThumbnail: imageMessage?.jpegThumbnail ? Buffer.from(imageMessage.jpegThumbnail) : undefined,
      highQualityThumbnail: imageMessage ?? undefined,
    };
  } catch (e) {
    decir("Sin vista previa:", e.message);
    return { "canonical-url": v.url, "matched-text": v.url, title: v.titulo, description: v.descripcion };
  }
}

let enviando = false;

async function enviarPendientes() {
  const yo = actual;
  if (enviando || !yo?.abierto) return;
  enviando = true;
  try {
    const r = await fetch(`${APP}/api/bot`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clave: CLAVE }), signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) throw new Error(`la app respondió ${r.status}`);
    const { mensajes = [] } = await r.json();
    // Pocos por vuelta y con pausas, para que WhatsApp no lo tome como envío masivo.
    for (const m of mensajes.slice(0, 5)) {
      if (actual !== yo || !yo.abierto) break;
      try {
        const [contacto] = m.numero ? ((await yo.sock.onWhatsApp(m.numero)) ?? []) : [];
        if (contacto?.exists) {
          await yo.sock.sendMessage(contacto.jid, { text: m.texto, linkPreview: await vistaPrevia(yo.sock, m.vista) });
          decir("WhatsApp enviado");
        } else {
          decir("Ese número no tiene WhatsApp: se omite");
        }
      } catch (e) {
        // Se reintenta en la próxima vuelta; los demás mensajes siguen.
        decir("No se pudo enviar un WhatsApp:", e.message);
        continue;
      }
      // Se anota aunque el número no tenga WhatsApp, para no intentarlo una y otra vez.
      await base("bot_enviado", { p_cita: m.cita, p_marca: m.marca });
      await espera(4000 + Math.random() * 6000);
    }
  } catch (e) {
    decir("No se pudieron enviar los WhatsApp:", e.message);
  } finally {
    enviando = false;
  }
}

// ---------- Vuelta principal ----------

async function vuelta() {
  if (!config) await cargarConfig();
  const pedido = await latido();
  if (pedido === null) {
    // La clave ya no vale: el taller apagó el envío automático o creó otra clave.
    if (actual) {
      decir("El envío automático se apagó desde la app");
      await cerrar(true);
    }
    return false;
  }
  if (pedido.estado === "vincular") {
    if (actual?.vincular !== pedido.telefono) {
      await cerrar(Boolean(actual && !actual.vincular));
      decir("Pidiendo código para conectar el WhatsApp");
      await iniciar(pedido.telefono);
    }
    return true;
  }
  if (pedido.estado === "codigo" && !actual?.vincular) {
    // El código era de antes de reiniciar: ya no sirve.
    await latido("desconectado");
    return true;
  }
  if (!actual && pedido.estado === "conectado") await iniciar();
  if (actual?.abierto && pedido.estado === "conectado") await enviarPendientes();
  return true;
}

async function siempre() {
  let avisado = false;
  for (;;) {
    try {
      const valida = await vuelta();
      if (!valida && !avisado) decir("La clave no es válida o se apagó desde la app. Revisa CLAVE_BOT en Render.");
      avisado = !valida;
    } catch (e) {
      decir("Error:", e.message);
    }
    await espera(CADA);
  }
}

// Render necesita una página que responda. La base la visita cada 10 minutos para que no se duerma.
createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(actual?.abierto ? "WhatsApp conectado" : "Encendido");
}).listen(PUERTO, () => decir(`Encendido en el puerto ${PUERTO}`));

process.on("unhandledRejection", (e) => decir("Error sin atender:", e?.message ?? e));

if (!/^[0-9a-f]{48}$/.test(CLAVE)) {
  decir("Falta CLAVE_BOT o está mal copiada. Créala en la app: Citas › WhatsApp automático.");
} else {
  siempre();
}
