/*
 * Deja en modelos/voz los archivos de la voz instalada.
 * En Vercel se ejecuta solo antes de compilar, porque son muy grandes para GitHub.
 * En otro equipo: npm run voz
 *
 * Solo acepta el archivo original: comprueba su huella completa y después la de cada archivo.
 * Si algo falla en Vercel, la app se publica igual, sin la voz instalada.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const NOMBRE = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11";
const ORIGEN = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${NOMBRE}.tar.bz2`;
const PESO = 128_774_318;
const HUELLA = "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427";
const ARCHIVOS = {
  "duration_predictor.int8.onnx": "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db",
  "text_encoder.int8.onnx": "c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff",
  "vector_estimator.int8.onnx": "20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd",
  "vocoder.int8.onnx": "e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152",
  "unicode_indexer.bin": "8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30",
  "voice.bin": "67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8",
  "tts.json": "42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09",
};
const DESTINO = join(dirname(fileURLToPath(import.meta.url)), "..", "modelos", "voz");
const enVercel = process.env.VERCEL === "1";
const decir = (t) => console.log(`[voz] ${t}`);

async function huellaDe(archivo) {
  const h = createHash("sha256");
  await pipeline(createReadStream(archivo), h);
  return h.digest("hex");
}

/** Los archivos que faltan o no son los originales. */
async function porPoner() {
  const faltan = [];
  for (const [nombre, huella] of Object.entries(ARCHIVOS)) {
    const archivo = join(DESTINO, nombre);
    if (!existsSync(archivo) || (await huellaDe(archivo)) !== huella) faltan.push(nombre);
  }
  return faltan;
}

async function descargar(archivo) {
  const r = await fetch(ORIGEN, { redirect: "follow", signal: AbortSignal.timeout(180_000) });
  if (!r.ok || !r.body) throw new Error(`la descarga respondió ${r.status}`);
  let recibido = 0;
  const limite = new Transform({
    transform(trozo, _, listo) {
      recibido += trozo.length;
      listo(recibido > PESO ? new Error("el archivo es más grande de lo esperado") : null, trozo);
    },
  });
  await pipeline(r.body, limite, createWriteStream(archivo));
  if (statSync(archivo).size !== PESO || (await huellaDe(archivo)) !== HUELLA) throw new Error("el archivo no es el original");
}

async function preparar() {
  const faltan = await porPoner();
  if (!faltan.length) return decir("los archivos ya están listos.");
  const temporal = mkdtempSync(join(tmpdir(), "voz-"));
  try {
    const comprimido = join(temporal, "voz.tar.bz2");
    for (let intento = 1; ; intento++) {
      try {
        decir(`descargando ${Math.round(PESO / 1e6)} MB de GitHub…`);
        await descargar(comprimido);
        break;
      } catch (e) {
        if (intento === 3) throw e;
        decir(`falló (${e.message}). Se intenta otra vez.`);
        await new Promise((r) => setTimeout(r, intento * 3000));
      }
    }
    // Se ejecuta dentro de la carpeta temporal y solo se sacan los archivos conocidos.
    const r = spawnSync("tar", ["-xjf", "voz.tar.bz2", ...Object.keys(ARCHIVOS).map((a) => `${NOMBRE}/${a}`)], { cwd: temporal, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`no se pudo descomprimir: ${(r.error?.message ?? r.stderr ?? "").trim().slice(0, 200)}`);
    for (const [nombre, huella] of Object.entries(ARCHIVOS)) {
      if ((await huellaDe(join(temporal, NOMBRE, nombre))) !== huella) throw new Error(`${nombre} no es el original`);
    }
    mkdirSync(DESTINO, { recursive: true });
    for (const nombre of Object.keys(ARCHIVOS)) copyFileSync(join(temporal, NOMBRE, nombre), join(DESTINO, nombre));
    decir("lista y comprobada.");
  } finally {
    rmSync(temporal, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

// Al compilar en otro equipo no se descarga nada sin pedirlo.
if (!enVercel && process.argv[2] !== "descargar") {
  decir(existsSync(join(DESTINO, "vocoder.int8.onnx")) ? "se usan los archivos de este equipo." : "no está instalada. Para instalarla: npm run voz");
} else {
  try {
    await preparar();
  } catch (e) {
    decir(`NO SE INSTALÓ: ${e.message}`);
    if (!enVercel) process.exitCode = 1;
  }
}
