/*
 * Convierte las nóminas de tasación del SII en el catálogo que usa la app.
 *
 *   node scripts/importar-sii.mjs liv2026.xlsx pes2026.xlsx
 *
 * Se descargan de https://www.sii.cl/servicios_online/1049-2612.html. El SII publica una nueva cada enero.
 * Deja fuera motos, cuatrimotos, remolques y equipos montados (tolvas, estanques).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";

const [livianos, pesados] = process.argv.slice(2);
if (!livianos || !pesados) {
  console.error("Uso: node scripts/importar-sii.mjs <livianos.xlsx> <pesados.xlsx>");
  process.exit(1);
}

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodificar = (t) =>
  t.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, n) =>
    d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : (ENTIDADES[n] ?? m),
  );

/** Lee la primera hoja como filas {A: ..., B: ...}. Solo texto y números. */
function leerHoja(archivo) {
  const zip = unzipSync(readFileSync(archivo), { filter: (f) => f.name === "xl/sharedStrings.xml" || f.name === "xl/worksheets/sheet1.xml" });
  const textos = [...strFromU8(zip["xl/sharedStrings.xml"]).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodificar(t[1])).join(""),
  );
  const filas = [];
  for (const f of strFromU8(zip["xl/worksheets/sheet1.xml"]).matchAll(/<row [^>]*?>([\s\S]*?)<\/row>/g)) {
    const fila = {};
    for (const c of f[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? "");
      if (v) fila[c[1]] = (/t="s"/.test(c[2]) ? textos[+v[1]] : decodificar(v[1])).trim();
    }
    filas.push(fila);
  }
  const cabecera = filas.findIndex((f) => f.A === "Código SII");
  if (cabecera < 0) throw new Error(`${archivo}: no se encontró la fila de títulos "Código SII"`);
  // Se lee por nombre de columna, no por posición, por si el SII cambia el orden.
  const titulos = Object.entries(filas[cabecera]);
  return filas.slice(cabecera + 1).map((f) => Object.fromEntries(titulos.map(([col, titulo]) => [titulo, f[col] ?? ""])));
}

const TIPOS = {
  Suv: "suv", Sedán: "sedan", Hatchback: "hatchback", Camioneta: "pickup", Van: "van", Comercial: "van", Coupé: "coupe", Cabriolet: "convertible",
  Furgón: "van", Minibús: "van", "Motor Home": "van", Camión: "camion", "Tracto Camión": "tracto", "Furgón carga general": "camion",
  Interurbano: "bus", Rural: "bus", Urbano: "bus", Trolebús: "bus",
};
// El SII llama "Van" o "Camioneta" a algunos vehículos con otra carrocería. Solo afecta al dibujo.
const COMO_SUV = /^(MONTERO|EXPLORER|XC90|LAND CRUISER|PATHFINDER|TAHOE|TRIBECA|GRAND SANTA FE|SANTA FE|CAPTIVA|Q7|VERACRUZ|SUBURBAN|EXPEDITION|TERRACAN|SORENTO|MOHAVE|CX9|4RUNNER|PILOT)\b/;
const COMO_CAMION = /(TRUCK|^PORTER|^FRONTIER$|^CARGO[ -]?\d|^CANTER)/;

const COMO_TODOTERRENO = /^(JIMNY|SAMURAI|SJ4\d\d|LJ[58]0|WRANGLER|CJ\b|DEFENDER|BRONCO|CLASE G|G ?\d{3}|NIVA|TROLLER|LAND CRUISER (70|FJ|BJ|HJ)|FJ CRU|THAR|ROCSTA|GALLOPER|TANK ?300)/;
const COMO_MINIVAN = /^(CARNIVAL|GRAND CARNIVAL|CARENS|ERTIGA|STAVIC|RODIUS|MPV|PREMACY|PREVIA|SIENNA|CARAVAN|GRAND CARAVAN|VOYAGER|TOWN|AEROSTAR|WINDSTAR|ZAFIRA|SPIN|MERIVA|SHARAN|TOURAN|PICASSO|C4 PICASSO|XSARA PICASSO|SCENIC|GRAND SCENIC|5008|ODYSSEY|STREAM|STARIA|MULTISPACE|TEPEE|XPANDER|AVANZA|VENTURE|REFINE|G10|GL8|MULTIVAN)\b/;
const COMO_FURGON = /^(PARTNER|BIPPER|BERLINGO|NEMO|KANGOO|DOKKER|FIORINO|DOBLO|COMBO|CADDY|N200|N300|M201|MD201|CM5|CM10|MIDI|CARRY(?!-)|APV|CARGO VAN|TOWNER|L100|X30|X5|T3|BESTURN|VAN 700|PROMASTER RAPID|MINI CARGO)\b/;
const COMO_STATION = /\b(STATION|WAGON|S\.?W\.?|ESTATE|AVANT|VARIANT|FAMILIAR|BREAK|SPORTWAGON|SPORTBRAKE|ALLROAD|OUTBACK|LEGACY OUTBACK)\b/;

function tipoDe(fila, pesado) {
  const tipo = TIPOS[fila.Tipo];
  if (!tipo) return null;
  if (!pesado) {
    if ((tipo === "suv" || tipo === "van") && COMO_TODOTERRENO.test(fila.Modelo)) return "todoterreno";
    if ((tipo === "sedan" || tipo === "hatchback") && COMO_STATION.test(`${fila.Modelo} ${fila["Versión"]}`) && fila.Marca !== "MINI") return "station";
    if (tipo === "van" && !/TRUCK|PICK|CABINA/.test(`${fila.Modelo} ${fila["Versión"]}`)) {
      if (COMO_FURGON.test(fila.Modelo) || (fila.Marca === "RENAULT" && fila.Modelo === "EXPRESS")) return "furgon";
      if (COMO_MINIVAN.test(fila.Modelo)) return "minivan";
    }
  }
  if (fila.Tipo === "Van" && COMO_SUV.test(fila.Modelo)) return "suv";
  if (!(fila.Tipo === "Camión") && COMO_CAMION.test(fila.Modelo) && (tipo === "van" || tipo === "pickup")) return "camion";
  if (pesado && fila.Tipo === "Minibús" && !/(SPRINTER|VITO|TRANSIT|DAILY|MAXUS|V-?80|V-?90|DELIVER|DUCATO|MASTER|BOXER|JUMPER|CRAFTER)/.test(fila.Modelo)) return "bus";
  return tipo;
}

const MARCAS = {
  "KIA MOTORS": "Kia", "MERCEDES BENZ": "Mercedes-Benz", CITROEN: "Citroën", SSANGYONG: "SsangYong", "ROLLS ROYCE": "Rolls-Royce",
  MCLAREN: "McLaren", "G.M.C.": "GMC", "HARLEY-DAVIDSON": "Harley-Davidson",
};
const SIGLAS = new Set("BMW BYD JAC JMC MG MAN DAF GMC DFSK GAC UAZ BAIC FAW KYC ZNA ZX DS JMEV ZXAUTO SMA GWM XCMG KTM".split(" "));
const CORTAS = new Set("RIO GOL FIT UNO SUR SOUL DEL DE LA".split(" "));

const titulo = (texto) =>
  texto.replace(/[A-ZÁÉÍÓÚÑ]+(?:'[A-Z]+)?/g, (p, i, todo) => {
    if (SIGLAS.has(p) || /\d/.test(todo[i - 1] ?? "") || /\d/.test(todo[i + p.length] ?? "")) return p;
    return p.length <= 3 && !CORTAS.has(p) ? p : p[0] + p.slice(1).toLowerCase();
  });
const nombreMarca = (m) => MARCAS[m] ?? (SIGLAS.has(m) ? m : m.replace(/[A-ZÁÉÍÓÚÑ]+/g, (p) => (SIGLAS.has(p) ? p : p[0] + p.slice(1).toLowerCase())));
const slug = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const numero = (t) => (Number.isFinite(Number(t)) && Number(t) > 0 ? Number(t) : null);

const combustible = (t) => (/^H[ií]brido/i.test(t) ? "Híbrido" : t || null);
const transmision = (t) => (t === "Mecánica" ? "Manual" : t || null);
function traccion(t) {
  if (!t) return null;
  if (/AWD/.test(t) || /^4x4$/i.test(t)) return "4x4 / AWD";
  if (/2WD/.test(t)) return "4x2";
  return /^\d+x\d+$/i.test(t) ? t.toLowerCase() : null;
}

/** [2015,2016,2018] → [[2015,2016],[2018,2018]] */
function rangos(anios) {
  const salida = [];
  for (const a of [...anios].sort((x, y) => x - y)) {
    const ultimo = salida.at(-1);
    if (ultimo && a === ultimo[1] + 1) ultimo[1] = a;
    else salida.push([a, a]);
  }
  return salida;
}

const fichas = new Map();
for (const [archivo, pesado] of [[livianos, false], [pesados, true]]) {
  for (const fila of leerHoja(archivo)) {
    const tipo = tipoDe(fila, pesado);
    const marca = fila.Marca;
    if (!tipo || !marca || marca === "S/M" || !/^\d{4}$/.test(fila["Año"])) continue;
    const clave = `${pesado ? "p" : "l"}${fila["Código SII"]}`;
    const ficha = fichas.get(clave) ?? { fila, tipo, marca: nombreMarca(marca), modelo: titulo(fila.Modelo), anios: new Set() };
    const anio = Number(fila["Año"]);
    if (anio > 1900) ficha.anios.add(anio);
    fichas.set(clave, ficha);
  }
}

const porMarca = new Map();
for (const f of fichas.values()) {
  const modelos = porMarca.get(f.marca) ?? porMarca.set(f.marca, new Map()).get(f.marca);
  const nombre = /^(S\/M|SIN MODELO)$/i.test(f.fila.Modelo) ? "Sin modelo" : f.modelo;
  const lista = modelos.get(nombre) ?? modelos.set(nombre, []).get(nombre);
  const { fila } = f;
  // El orden de este arreglo lo lee src/lib/sii.ts
  lista.push([
    fila["Código SII"],
    /^(S\/M|SIN VERSION)$/i.test(fila["Versión"]) ? "" : fila["Versión"],
    f.tipo,
    rangos(f.anios),
    numero(fila.Puertas),
    numero(fila["Cilindrada (CC)"]),
    numero(fila["Potencia (HP)"]),
    combustible(fila.Combustible),
    transmision(fila["Transmisión"]),
    numero(fila.Marchas),
    traccion(fila["Tracción"]),
    fila["País"] ? titulo(fila["País"]) : null,
  ]);
}

const destino = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "catalogo");
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });

const marcas = [...porMarca.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"));
const usados = new Set();
const indice = marcas.map(([nombre, modelos]) => {
  let archivo = slug(nombre);
  while (usados.has(archivo)) archivo += "-2";
  usados.add(archivo);
  const lista = [...modelos.entries()].sort((a, b) => a[0].localeCompare(b[0], "es", { numeric: true }));
  writeFileSync(join(destino, `${archivo}.json`), JSON.stringify(lista));
  return [nombre, archivo, lista.length];
});

const anios = [...fichas.values()].flatMap((f) => [...f.anios]);
const resumen = {
  fuente: "Servicio de Impuestos Internos de Chile, nóminas de tasación de vehículos",
  archivos: [basename(livianos), basename(pesados)],
  generado: new Date().toISOString().slice(0, 10),
  anioMaximo: anios.reduce((a, b) => Math.max(a, b), 0),
  versiones: fichas.size,
  modelos: indice.reduce((n, [, , c]) => n + c, 0),
  marcas: indice,
};
writeFileSync(join(destino, "indice.json"), JSON.stringify(resumen));
console.log({ ...resumen, marcas: indice.length });
