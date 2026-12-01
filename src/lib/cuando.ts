import { normalizar } from "./texto";

/* Lee una fecha y una hora que todavía no llegan: «mañana a las 10», «el viernes a las 3 de la tarde». */

export interface Cuando {
  /** «2026-12-02». null si no se dijo. */
  dia: string | null;
  /** «15:30». null si no se dijo. */
  hora: string | null;
  /** Se nombró una fecha u hora que no está clara. No se adivina. */
  rara: boolean;
  /** El mismo texto, sin la fecha ni la hora. */
  resto: string;
}

const MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const MES = `(${MESES.join("|")}|setiembre)`;
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const DIA = `(${DIAS.join("|")})`;
const NUMEROS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  quince: 15, veinte: 20, veinticinco: 25, treinta: 30, media: 30, cuarto: 15,
};
const PALABRAS = Object.keys(NUMEROS).filter((p) => p !== "media" && p !== "cuarto").join("|");
const N = `(\\d{1,3}|${PALABRAS})`;
const numero = (t: string) => NUMEROS[t] ?? Number(t);

const dos = (n: number) => String(n).padStart(2, "0");
const aDia = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const mas = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** El próximo día 15, o null si el número no existe. */
function proximoDia(hoy: Date, n: number): Date | null {
  if (n < 1 || n > 31) return null;
  for (let i = 0; i < 3; i++) {
    const f = new Date(hoy.getFullYear(), hoy.getMonth() + i, n);
    if (f.getDate() === n && f >= hoy) return f;
  }
  return null;
}
function conMes(hoy: Date, n: number, m: number, anio?: string): Date | null {
  let f = new Date(anio ? Number(anio) : hoy.getFullYear(), m, n);
  if (!anio && f < hoy) f = new Date(hoy.getFullYear() + 1, m, n);
  return f.getDate() === n && f.getMonth() === m ? f : null;
}
const proximoDe = (hoy: Date, nombre: string) => mas(hoy, (DIAS.indexOf(nombre) - hoy.getDay() + 7) % 7 || 7);
/** «El viernes 4» solo vale si el 4 es viernes. */
const siEs = (f: Date | null, nombre?: string) => (f && (!nombre || f.getDay() === DIAS.indexOf(nombre)) ? f : null);

const ANTES = "(?:\\bpara )?(?:\\bel )?(?:\\bdia )?";
/** La primera que calza con cada parte del texto. Devuelven null si la fecha no existe. */
const FECHAS: [RegExp, (m: RegExpExecArray, hoy: Date) => Date | null][] = [
  [new RegExp(`${ANTES}(?:\\b${DIA} )?\\b(\\d{1,2}|primero) de ${MES}(?: del? (20\\d\\d))?\\b`), (m, h) =>
    siEs(conMes(h, m[2] === "primero" ? 1 : Number(m[2]), m[3] === "setiembre" ? 8 : MESES.indexOf(m[3]), m[4]), m[1])],
  [new RegExp(`${ANTES}\\b(\\d{1,2})[/-](\\d{1,2})(?:[/-](20\\d\\d))?\\b`), (m, h) => conMes(h, Number(m[1]), Number(m[2]) - 1, m[3])],
  [/(?:\bpara )?\bpasado manana\b/, (_, h) => mas(h, 2)],
  // «En la mañana» es una parte del día. «Mañana», solo, es el día siguiente.
  [/(?:\bpara )?(?:\bel dia de )?(?<!\b(?:la|esta|media) )\bmanana\b/, (_, h) => mas(h, 1)],
  [/(?:\bpara )?(?:\bel dia de )?\bhoy(?: dia)?\b/, (_, h) => h],
  [/(?:\bpara )?\besta (?=tarde\b|noche\b|manana\b)/, (_, h) => h],
  [new RegExp(`\\b(?:en|dentro de) ${N} (dias?|semanas?)\\b`), (m, h) => mas(h, numero(m[1]) * (m[2].startsWith("d") ? 1 : 7))],
  [new RegExp(`(?:\\bpara )?(?:\\bel )?\\b${DIA} de la (?:proxima semana|otra semana|semana que viene|semana siguiente)\\b`), (m, h) =>
    mas(h, 7 - ((h.getDay() + 6) % 7) + ((DIAS.indexOf(m[1]) + 6) % 7))],
  [new RegExp(`(?:\\bpara )?(?:\\bel |\\beste )?\\b${DIA} (\\d{1,2})\\b(?! ?(?::|am\\b|pm\\b|a\\.? ?m|p\\.? ?m|horas?\\b|hrs?\\b|de la))`), (m, h) => siEs(proximoDia(h, Number(m[2])), m[1])],
  // Domingo también es un nombre: se pide «el», «este» o que sea lo primero.
  [new RegExp(`(?:^[^a-z0-9]*|(?:\\bpara )?\\b(?:el|este|el proximo|este proximo) (?:dia )?|\\bpara (?=(?:lunes|martes|miercoles|jueves|viernes|sabado)\\b))${DIA}\\b(?! pasado\\b)(?: (?:que viene|proximo|siguiente))?`), (m, h) => proximoDe(h, m[1])],
  [/(?:\bpara )?\bel (?:dia )?(\d{1,2})\b(?! ?(?::|am\b|pm\b|horas?\b|hrs?\b))/, (m, h) => proximoDia(h, Number(m[1]))],
];
/** Lo que queda sin entender después de buscar el día. */
const DIA_RARO =
  /\b(?:ayer|anteayer|pasad[oa]|(?:proxim[oa]|otra|otro|siguiente) (?:semana|mes|ano)|(?:semana|mes|ano) que viene|fin de semana|fin de mes|feriado|quincena|cualquier dia|algun dia|uno de estos dias|en (?:unos|un par de) dias|(?:lunes|martes|miercoles|jueves|viernes|sabado) (?:o|u) )\b/;

const PARTE = "(?:(?:de|en|por) la (manana|tarde|noche)|del (dia))";
const MERIDIANO = "([ap])\\.? ?m\\b\\.?";
const MINUTOS = "(?:(?::|\\.)([0-5]\\d)(?!\\d)| y (media|cuarto|cinco|diez|quince|veinte|veinticinco|[0-5]?\\d)\\b| ([0-5]\\d)(?= ?(?:horas|hrs|de la|[ap]\\.? ?m)\\b))?";
const COLA = `(?: ?(?:horas|hrs?|h)\\b\\.?)?(?:,? ${PARTE}|,? ?${MERIDIANO})?`;
const HORAS = [
  new RegExp(`(?:\\bpara |\\bcomo |\\btipo )?\\b(?:a )?las? (\\d{1,2}|${PALABRAS})\\b${MINUTOS}${COLA}`),
  new RegExp(`()\\b(\\d{1,2}):([0-5]\\d)${COLA}`),
  new RegExp(`\\b(\\d{1,2})${MINUTOS} ?(?:(?:horas|hrs?)\\b ?)?(?:${PARTE}|${MERIDIANO})`),
];
const HORA_RARA =
  /\b(?:cuarto|cinco|diez|veinte|veinticinco|\d{1,2}) para las? |\bmenos (?:cuarto|cinco|diez|veinte|\d)|\b(?:antes|despues|alrededor|cerca|pasadas?) (?:de )?las? |\b(?:entre|desde|hasta) las? |\blas? (?:\d{1,2}|[a-z]+)(?::\d\d)? (?:o|u) (?:a )?(?:las? )?(?:\d|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)/;

export function leerCuando(texto: string, ahora = Date.now()): Cuando {
  const original = texto.normalize("NFC").replace(/\s+/g, " ");
  let norma = normalizar(original);
  let resto = original;
  let rara = false;
  // Se tapa con espacios para que las posiciones sigan calzando con el texto original.
  const tapar = (m: RegExpExecArray) => {
    const hueco = (t: string) => t.slice(0, m.index) + " ".repeat(m[0].length) + t.slice(m.index + m[0].length);
    norma = hueco(norma);
    resto = hueco(resto);
  };
  const salida = (dia: string | null, hora: string | null): Cuando => ({ dia, hora, rara, resto: resto.replace(/\s+/g, " ").replace(/\s+([,.;])/g, "$1").trim() });

  // «En 20 minutos» ya dice el día y la hora.
  const falta = new RegExp(`\\b(?:en|dentro de) (?:(media) hora|${N} (minutos?|horas?)( y media)?)\\b`).exec(norma);
  if (falta) {
    tapar(falta);
    const minutos = falta[1] ? 30 : numero(falta[2]) * (falta[3].startsWith("h") ? 60 : 1) + (falta[4] ? 30 : 0);
    const f = new Date(ahora + minutos * 60_000);
    return salida(aDia(f), `${dos(f.getHours())}:${dos(f.getMinutes())}`);
  }

  let hora: string | null = null;
  if (HORA_RARA.test(norma)) rara = true;
  else {
    for (const [i, regla] of HORAS.entries()) {
      const m = regla.exec(norma);
      if (!m) continue;
      if (hora) {
        // Dos horas distintas: no se elige una.
        rara = true;
        break;
      }
      const g = i === 1 ? m.slice(2) : m.slice(1);
      const h = numero(g[0]);
      const minutos = i === 1 ? Number(g[1]) : (g[1] ? Number(g[1]) : g[2] ? numero(g[2]) : Number(g[3] ?? 0));
      const [parte, delDia, ap] = i === 1 ? g.slice(2) : g.slice(4);
      tapar(m);
      const otraParte = /\b(?:de|en|por) la (manana|tarde|noche)\b|\besta (tarde|noche)\b/.exec(norma);
      const cual = parte ?? (ap === "a" ? "manana" : ap === "p" ? "tarde" : (otraParte?.[1] ?? otraParte?.[2]));
      let final = h;
      if (h < 12 && (cual === "tarde" || cual === "noche")) final = h + 12;
      // Sin decir mañana o tarde, de 1 a 7 es en la tarde, que es cuando atiende un taller.
      else if (h >= 1 && h <= 7 && !cual && !delDia) final = h + 12;
      const imposible = !(h >= 0 && h <= 23) || minutos > 59 || (h === 12 && (cual === "manana" || cual === "noche")) || (h > 12 && cual === "manana");
      if (imposible) rara = true;
      else hora = `${dos(final)}:${dos(minutos)}`;
      // Otra vez la misma forma: «a las 10 o a las 11».
      if (regla.test(norma)) rara = true;
    }
    if (!hora && !rara) {
      const m = /(?:\bpara )?\b(?:al |el )?mediodia\b/.exec(norma);
      if (m) {
        hora = "12:00";
        tapar(m);
      }
    }
  }

  const a = new Date(ahora);
  const hoy = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  let dia: string | null = null;
  let veces = 0;
  for (const [regla, crear] of FECHAS) {
    const m = regla.exec(norma);
    if (!m) continue;
    veces++;
    const f = crear(m, hoy);
    if (f) dia = aDia(f);
    else rara = true;
    tapar(m);
    // «El lunes o el martes»: no se elige uno.
    if (regla.test(norma)) veces++;
  }
  if (veces > 1 || DIA_RARO.test(norma)) {
    dia = null;
    rara = true;
  }
  // La parte del día ya se usó con la hora.
  for (let m = /\b(?:de|en|por) la (?:manana|tarde|noche)\b|\b(?:tarde|noche)(?=\W*$)/.exec(norma); m; m = /\b(?:de|en|por) la (?:manana|tarde|noche)\b/.exec(norma)) tapar(m);
  return salida(dia, rara && HORA_RARA.test(norma) ? null : hora);
}

/** La fecha con la hora de este equipo. null si falta algo o no existe. */
export function aFecha(dia: string | null, hora: string | null): number | null {
  if (!dia || !hora || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const t = new Date(`${dia}T${hora}:00`).getTime();
  return Number.isNaN(t) ? null : t;
}

/** «hoy a las 10:00», «mañana a las 10:00» o «el viernes 4 de diciembre a las 10:00». */
export function textoCuando(fecha: string | number, ahora = Date.now(), relativo = true): string {
  const f = new Date(fecha);
  const hora = `${dos(f.getHours())}:${dos(f.getMinutes())}`;
  const a = new Date(ahora);
  const hoy = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const dia = aDia(f);
  const nombre =
    relativo && dia === aDia(hoy) ? "hoy"
      : relativo && dia === aDia(mas(hoy, 1)) ? "mañana"
        : `el ${f.toLocaleDateString("es-CL", { weekday: "long" })} ${f.getDate()} de ${MESES[f.getMonth()]}${f.getFullYear() === hoy.getFullYear() ? "" : ` de ${f.getFullYear()}`}`;
  return `${nombre} ${f.getHours() === 1 ? "a la" : "a las"} ${hora}`;
}

/** «en 1 hora», «ahora» o «hace 5 minutos». */
export function textoFalta(fecha: string | number, ahora = Date.now()): string {
  const minutos = Math.round((new Date(fecha).getTime() - ahora) / 60_000);
  if (minutos === 0) return "ahora";
  const n = Math.abs(minutos);
  const [cantidad, unidad] = n < 60 ? [n, n === 1 ? "minuto" : "minutos"] : n < 1440 ? [Math.round(n / 60), Math.round(n / 60) === 1 ? "hora" : "horas"] : [Math.round(n / 1440), Math.round(n / 1440) === 1 ? "día" : "días"];
  return `${minutos > 0 ? "en" : "hace"} ${cantidad} ${unidad}`;
}
