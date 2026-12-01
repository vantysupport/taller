import { esCosa } from "./avance";
import { SINTOMA, VERBO } from "./averias";
import { estaActiva, ordenesDe, tipoDeCliente } from "./busqueda";
import { cuentaDeOrden, detectarCobro, detectarValor, sumaAdicionales, sumaPagos } from "./cuentas";
import { diaDe } from "./historial";
import type { Tema } from "./protocolo";
import { capitalizar, dinero, escaparRegex, miles, nombrePropio, normalizar, placaBonita, placaLimpia, soloHora } from "./texto";
import { textoDias, tiempoEnTaller } from "./tiempos";
import { CATEGORIAS_GASTO, METODOS_PAGO, NOMBRE_CATEGORIA, NOMBRE_ESTADO, NOMBRE_METODO, type CategoriaGasto, type Cliente, type Datos, type Orden, type Pago, type Trabajo, type Vehiculo } from "./tipos";

/*
 * Preguntas sobre los datos del taller: «¿cuál fue el último auto recibido?», «¿cuánto cobré este mes?».
 * La app busca, suma y redacta la respuesta. La IA, si hace falta, solo reconoce qué se pregunta:
 * no recibe estos datos ni calcula montos, así que no puede inventarlos.
 */

export interface Periodo {
  desde: number;
  /** Sin incluir este momento. */
  hasta: number;
  /** «hoy», «este mes», «en noviembre de 2026». */
  nombre: string;
}

export interface Consulta {
  tema: Tema;
  periodo: Periodo | null;
  /** Se nombró una fecha que la app no sabe buscar. No se responde con otra. */
  fechaRara?: true;
  /** Patente, cliente o vehículo, tal como se dijo. Vacío si no se nombró. */
  sobre: string;
  /** Habla del vehículo que está abierto. */
  este: boolean;
  /** Se pidió el primero y no el último. Siempre lo lee la app, no la IA. */
  primero?: true;
  /** Se pidió algo que la app no calcula, como el penúltimo o un promedio. No se responde con otra cosa. */
  noSabe?: true;
  /** En los gastos: el tipo que se nombró. */
  categoria?: CategoriaGasto;
  /** Si también, o solo, se preguntó por los precios que se les pusieron a los clientes. */
  precios?: "tambien" | "solo";
}

// --- Fechas ---

const MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const MES = `(${MESES.join("|")}|setiembre)`;
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const numeroMes = (nombre: string) => (nombre === "setiembre" ? 8 : MESES.indexOf(nombre));
const dia = (d: Date, mas = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + mas);
const tramo = (desde: Date, hasta: Date, nombre: string): Periodo => ({ desde: desde.getTime(), hasta: hasta.getTime(), nombre });
const lunes = (d: Date) => dia(d, -((d.getDay() + 6) % 7));
const mes = (anio: number, m: number, nombre: string) => tramo(new Date(anio, m, 1), new Date(anio, m + 1, 1), nombre);

const FECHAS: [RegExp, (m: RegExpExecArray, hoy: Date) => Periodo | null][] = [
  [/\b(?:antes de ayer|anteayer|antier)\b/, (_, h) => tramo(dia(h, -2), dia(h, -1), "anteayer")],
  [/\b(?:el dia de |dia de )?hoy(?: dia)?\b/, (_, h) => tramo(dia(h), dia(h, 1), "hoy")],
  [/\b(?:el dia de )?ayer\b/, (_, h) => tramo(dia(h, -1), dia(h), "ayer")],
  [/\b(?:la )?semana (?:pasada|anterior)\b/, (_, h) => tramo(dia(lunes(h), -7), lunes(h), "la semana pasada")],
  [/\b(?:la )?ultima semana\b/, (_, h) => tramo(dia(h, -6), dia(h, 1), "en los últimos 7 días")],
  [/\b(?:los )?ultimos (\d{1,3}) dias\b/, (m, h) => tramo(dia(h, 1 - Number(m[1])), dia(h, 1), `en los últimos ${m[1]} días`)],
  [/\b(?:esta|la) semana\b/, (_, h) => tramo(lunes(h), dia(lunes(h), 7), "esta semana")],
  [/\b(?:el )?mes (?:pasado|anterior)\b/, (_, h) => mes(h.getFullYear(), h.getMonth() - 1, "el mes pasado")],
  [/\b(?:el )?ano (?:pasado|anterior)\b/, (_, h) => tramo(new Date(h.getFullYear() - 1, 0, 1), new Date(h.getFullYear(), 0, 1), "el año pasado")],
  [new RegExp(`\\b(?:el )?(?:dia )?(\\d{1,2}|primero) de ${MES}(?: del? (20\\d\\d))?\\b`), (m, h) => {
    const n = m[1] === "primero" ? 1 : Number(m[1]);
    const fecha = (anio: number) => new Date(anio, numeroMes(m[2]), n);
    let f = fecha(m[3] ? Number(m[3]) : h.getFullYear());
    if (!m[3] && f > h) f = fecha(h.getFullYear() - 1);
    // «31 de febrero» no existe.
    return f.getDate() === n ? tramo(f, dia(f, 1), `el ${n} de ${MESES[f.getMonth()]}${f.getFullYear() === h.getFullYear() ? "" : ` de ${f.getFullYear()}`}`) : null;
  }],
  // Sin «en» o «mes de» no es una fecha: Julio y Abril también son nombres.
  [new RegExp(`\\b(?:en(?: el)?(?: mes de)?|durante|mes de) ${MES}(?: del? (20\\d\\d))?\\b`), (m, h) => {
    const n = numeroMes(m[1]);
    const anio = m[2] ? Number(m[2]) : h.getFullYear() - (n > h.getMonth() ? 1 : 0);
    return mes(anio, n, `en ${MESES[n]}${anio === h.getFullYear() ? "" : ` de ${anio}`}`);
  }],
  [/\b(?:este|el) mes\b(?! de)/, (_, h) => mes(h.getFullYear(), h.getMonth(), "este mes")],
  [/\b(?:este|el) ano\b(?! (?:del?|es|tiene)\b)/, (_, h) => tramo(new Date(h.getFullYear(), 0, 1), new Date(h.getFullYear() + 1, 0, 1), "este año")],
  // «Toyota 2018» es el año del vehículo.
  [/\b(?:en|durante)(?: el)?(?: ano)? (20\d\d)\b/, (m) => tramo(new Date(Number(m[1]), 0, 1), new Date(Number(m[1]) + 1, 0, 1), `en ${m[1]}`)],
  [new RegExp(`\\bel (?:dia )?(${DIAS.join("|")})(?: pasado)?\\b`), (m, h) => {
    const atras = (h.getDay() - DIAS.indexOf(m[1]) + 7) % 7 || 7;
    return tramo(dia(h, -atras), dia(h, 1 - atras), `el ${m[1] === "miercoles" ? "miércoles" : m[1] === "sabado" ? "sábado" : m[1]}`);
  }],
];
const FECHA_RARA =
  /\b(?:antepasad[oa]|trimestre|semestre|quincena|anoche|manana|en la (?:tarde|noche)|esta (?:tarde|noche)|fin de semana|proxim[oa]s?|(?:hace|ultim[oa]s) \S+ (?:dias?|semanas?|mes|meses|anos?)|(?:entre|desde|hasta) el (?:\d|lunes|martes|miercoles|jueves|viernes|sabado|domingo)|el (?:dia )?\d{1,2}$)/;

/** Recibe el texto normalizado y lo devuelve sin la fecha. */
export function leerPeriodo(norma: string, ahora: number): { periodo: Periodo | null; resto: string; rara: boolean } {
  const hoy = new Date(ahora);
  let periodo: Periodo | null = null;
  let resto = norma;
  let rara = false;
  // «Entre el 1 y el 15» tiene dos fechas: no se responde solo con una.
  if (!/\b(?:entre|desde|hasta) el \d/.test(norma)) {
    for (const [regla, crear] of FECHAS) {
      const m = regla.exec(resto);
      if (!m) continue;
      if (periodo) {
        rara = true;
        break;
      }
      periodo = crear(m, hoy);
      rara ||= periodo === null;
      resto = `${resto.slice(0, m.index)} ${resto.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim();
    }
  }
  return { periodo, resto, rara: rara || FECHA_RARA.test(resto) };
}

// --- Qué se pregunta ---

const limpiar = (texto: string) =>
  normalizar(texto).replace(/[^a-z0-9ñ\s-]/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:(?:oye|hola|ok|bueno|mira|a ver|y|pero|por favor)\s+)+/, "");

const PIDE =
  /^(?:cuant[oa]s?|cual(?:es)?|quien(?:es)?|a quien(?:es)?|de quien|que|en que|hace cuanto|cuando (?:fue|vino|llego|entro|ingreso|se)|dime|dame|muestra(?:me)?|cuentame|quiero saber|necesito saber|me puedes decir|me dices|puedes decirme|sabes)\b/;
/** «Último auto recibido» también es una pregunta. «El último auto recibido quedó con ruido», no. */
const NOMBRA = /^(?:(?:el|la|los|las)\s+)?(?:primer[oa]? (?=auto|carro|vehiculo|camion|furgon|bus|ingreso|cobro|pago|abono|gasto|compra)|(?:ultim[oa]s?|cobros|deudas|gastos|compras|resumen|total de)\b)/;
const CUENTA_ALGO = /\b(?:fue|fueron|era|quedo|quedaron|esta|estan|tiene|tienen|hay|falta|faltan|viene|dijo)\b/;

/** Pide un dato. Lo que cuenta algo no lo es. */
export function pideDato(texto: string): boolean {
  const norma = limpiar(texto);
  return /[¿?]/.test(texto) || PIDE.test(norma) || (NOMBRA.test(norma) && !CUENTA_ALGO.test(norma));
}

const COSA = "(?:autos?|carros?|vehiculos?|camion(?:es)?|camionetas?|furgon(?:es)?|bus(?:es)?|ingresos?|orden(?:es)?)";
/** El primero o el último. Cuál de los dos es se decide aparte, con `cualPide`. */
const EXTREMO = "(?:ultim[oa]s?|primer[oa]?s?|mas (?:recientes?|antigu[oa]s?))";
const PRIMERO = /\b(?:primer[oa]?s?|mas antigu[oa]s?)\b/;
const ULTIMO = /\b(?:ultim[oa]s?|mas recientes?)\b/;
/** Lo que la app no calcula. Responder con el último o con un total sería equivocado. */
const NO_CALCULA =
  /\b(?:penultim[oa]|antepenultim[oa]|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|promedio|mayor(?:es)?|menor(?:es)?|mas (?:alt[oa]|baj[oa]|car[oa]|barat[oa]|grande|chic[oa]|pequen[oa])s?)\b/;

function cualPide(tema: Tema, norma: string, propias: ReadonlySet<string> = new Set()): Pick<Consulta, "primero" | "noSabe"> {
  // Un cliente puede llamarse Segundo.
  const general = norma.split(" ").filter((p) => !propias.has(p)).join(" ");
  const primero = PRIMERO.test(general);
  // Las deudas ya se muestran de mayor a menor.
  if (primero && ULTIMO.test(general)) return { noSabe: true };
  if (NO_CALCULA.test(general) && tema !== "deudas") return { noSabe: true };
  // Solo estos temas saben buscar el primero.
  if (primero) return tema === "ultimo_recibido" || tema === "ultimo_terminado" || tema === "ultimo_cobro" || tema === "ultimo_gasto" || tema === "historial" ? { primero: true } : { noSabe: true };
  return {};
}

/** En orden: gana la primera que calza. */
const TEMAS_DICHOS: [Tema, RegExp][] = [
  ["ganancia", /\b(?:ganancias?|utilidad(?:es)?|gane|ganamos)\b/],
  ["resumen", /^(?:dime |dame |muestrame |quiero saber )?(?:el |un )?resumen\b|\bcomo (?:me|nos) (?:fue|ha ido|va)\b|\bcomo estuvo el (?:dia|mes|taller)\b/],
  ["ultimo_cobro", new RegExp(`\\b${EXTREMO} (?:cobro|pago|abono)\\b|\\b(?:cobro|pago|abono) ${EXTREMO}|\\b${EXTREMO} (?:cliente )?(?:que|en) (?:me )?pag`)],
  ["historial", /\b(?:(?:primera|ultima) vez|(?:primera|ultimas?) visitas?|cuantas veces|cuantas visitas)\b|\bcuando (?:fue|vino|llego|entro|ingreso|se recibio)\b(?!.*\b(?:ultim|primer))/],
  ["ultimo_terminado", new RegExp(`\\b${EXTREMO}\\b.*\\b(?:termin|entreg|finaliz)\\w*|\\b(?:termin|entreg|finaliz)\\w* (?:de )?${EXTREMO}`)],
  ["ultimo_recibido", new RegExp(`\\b${EXTREMO}\\b.*\\b(?:recib|ingres|lleg|entr|registr|vino|vinieron|atend)\\w*|\\b(?:recib|ingres|lleg|entr|vino|atend)\\w* (?:de )?${EXTREMO}|\\b(?:ultim[oa]|primer[oa]?) ${COSA}$`)],
  ["cuenta", /\bcuanto (?:me |nos )?debe\b|\bcuanto (?:le )?falta (?:por |para )?(?:pagar|cobrarle)\b|\bcuanto (?:ya )?(?:(?:ha|lleva) (?:pagado|abonado)|pago|abono)\b|\bsaldo\b/],
  ["deudas", /\b(?:deudas?|deudor(?:es)?|por cobrar(?:les?)?|falta(?:n)? (?:para )?cobrar(?:les?)?|pendientes? de pago|no (?:me |nos )?han? pagado)\b|\b(?:me|nos|quien(?:es)?) deben?\b|\bcuanto deben\b/],
  ["ultimo_gasto", new RegExp(`\\b${EXTREMO} (?:gasto|compra)\\b|\\b(?:gasto|compra) ${EXTREMO}|\\b(?:ultimo|primero) que (?:gaste|compre|pague)\\b`)],
  ["gastos", /\b(?:gastos?|gaste|gastamos|(?:he|ha|han|hemos|llevo|lleva) gastado)\b|\bcuanto\b.*\b(?:repuestos|mano de obra)\b|\b(?:cuanto|cuantos|que|cuales)\b.*\b(?:compre|compramos|compras)\b|^(?:las )?compras\b/],
  ["cobros", /\b(?:cobros?|cobre|cobramos|cobrado|pagos|pagaron|pagado|recaude|recaudado|recaudamos|vendi|vendimos|ventas)\b|\bcuant[oa] (?:plata|dinero)\b/],
  ["tiempo", /\bcuanto (?:tiempo|lleva|demoro|se demoro|demore|tardo|tarde)\b|\bhace cuanto\b/],
  ["en_taller", new RegExp(`\\b${COSA} (?:hay|tengo|tenemos|quedan|estan)? ?(?:en el taller|sin terminar|pendientes?)`)],
  ["terminados", new RegExp(`\\b(?:cuant[oa]s|cuales|que) ${COSA}\\b.*\\b(?:termin|entreg)\\w*|\\b(?:cuant[oa]s|cuales) (?:se )?(?:termin|entreg)\\w*`)],
  ["recibidos", new RegExp(`\\b(?:cuant[oa]s|cuales|que) ${COSA}\\b.*\\b(?:recib|ingres|lleg|entr|atend)\\w*|\\b(?:cuant[oa]s|cuales) (?:se )?(?:recib|lleg|ingres|entr|atend)\\w*|^cuant[oa]s ingresos|\\bcuant[oa]s? (?:client[ea]s?|personas|gente)\\b.*\\b(?:recib|lleg|vin|atend)`)],
  ["etapa", /\betapa\b|\ben que estado\b|\bcual es el estado\b|^(?:ya )?(?:esta|quedo) (?:ya )?(?:list[oa]|terminad[oa])\b|\b(?:auto|carro|vehiculo|camioneta|camion)\b.*\b(?:esta|quedo) (?:ya )?(?:list[oa]|terminad[oa])\b/],
  ["clientes", /\bcuant[oa]s client[ea]s\b/],
  ["vehiculo", /\b(?:cual es|dime|dame|que|cuant[oa]s)\b.*\b(?:patente|kilometraje|kilometros|color|chasis|vin)\b/],
  ["cliente", /\b(?:telefono|celular|contacto)\b|\bde quien es\b|\bquien es (?:el|la) (?:duen[oa]|client[ea])\b|\bcomo se llama (?:el|la) (?:duen[oa]|client[ea])\b|\bnombre del? (?:la )?(?:duen[oa]|client[ea])\b/],
  ["notas", /\bque notas\b|\bcuales son las notas\b|\b(?:dime|muestrame|ultimas?) (?:las? )?(?:ultimas? )?notas?\b/],
  ["trabajos", new RegExp(`\\bque (?:trabajos? )?(?:se )?(?:le |les )?(?:hice|hicimos|hizo|hicieron|he hecho|hemos hecho|ha hecho)\\b|\\btrabajos? (?:hech|termin|realiz|pendient)\\w*|\\bque (?:trabajos|tiene (?:el |la |est[ea] )?${COSA})\\b|\\bcomo (?:esta|va|sigue) (?:el |la |est[ea] )?${COSA}\\b`)],
];

/** No nombran a nadie: se quitan para encontrar de qué vehículo o cliente se habla. */
const RELLENO = new Set(
  ("a al con de del desde el la los las lo le les se me te nos mi mis tu su sus un una uno unos unas y e o que cual cuales cuanto cuanta cuantos cuantas quien quienes cuando donde " +
    "como por para en es son fue fueron era eran ha han he hemos hay hubo esta estan este estos estas ese esa esos esas ya todavia aun hasta ahora total totales todo toda todos todas mas " +
    "menos dime dame muestra muestrame cuentame quiero saber necesito puedes podrias decir decirme dices sabes favor informacion info dato datos detalle lista listado nombre nombres " +
    "tengo tenemos tiene tienen taller sistema app registro registros auto autos carro carros vehiculo vehiculos camion camiones camioneta camionetas furgon furgones bus buses " +
    "cliente clientes clienta orden ordenes ultimo ultima ultimos ultimas primer primero primera primeros primeras reciente recientes antiguo antigua antiguos antiguas dinero plata peso pesos chileno chilenos monto valor oye hola ok bueno mira gracias vez veces numero " +
    "dia semana mes no sin mano obra ano vin va ir ido fui venir vino vinieron quedo quedan qued lleva llevo hace salio salieron sale salen costo costaron cuesta cuestan gente persona personas").split(" "),
);
const PALABRA_TEMA =
  /^(?:recib|ingres|lleg|entr[aoe]|termin|entreg|finaliz|registr|cobr|pag[auo]|abon|deb[eo]|deud|gast|compr|repuest|trabaj|hic|hizo|hech|realiz|demor|tard|tiempo|estado|etapa|list[oa]|nota|visita|historial|telefono|celular|contacto|duen|patente|kilomet|color|chasis|atend|gan[eéa]|utilidad|vend|venta|recaud|resumen|pendient|falt|saldo)/;

function sujeto(norma: string, propias: ReadonlySet<string>): string {
  // Un apellido como «Ventura» no se quita si es de un cliente.
  return norma.split(/[\s-]+/).filter((p) => p && !RELLENO.has(p) && (propias.has(p) || !PALABRA_TEMA.test(p))).join(" ");
}

const TIPOS_DICHOS: [RegExp, CategoriaGasto][] = [
  [/\brepuestos?\b/g, "repuestos"], [/\binsumos?\b/g, "insumos"], [/\bherramientas?\b/g, "herramientas"], [/\b(?:arriendos?|alquiler)\b/g, "arriendo"], [/\bsueldos?\b/g, "sueldos"],
];
/** Se habla de lo que gastó el taller, y no de los precios para el cliente. */
const GASTO_PROPIO = /\b(?:gaste|gastamos|gastado|gastos|compre|compramos|compras|comprado)\b/;

function detalleGasto(tema: Tema, norma: string): Pick<Consulta, "categoria" | "precios"> {
  if (tema !== "gastos") return {};
  const categoria = TIPOS_DICHOS.find(([regla]) => norma.search(regla) >= 0)?.[1];
  const propio = GASTO_PROPIO.test(norma);
  const precios = propio ? undefined : /\bmano de obra\b/.test(norma) ? "solo" : categoria === "repuestos" ? "tambien" : undefined;
  return { ...(categoria ? { categoria } : {}), ...(precios ? { precios } : {}) };
}
const sinTipo = (tema: Tema, texto: string) =>
  tema === "gastos" ? TIPOS_DICHOS.reduce((t, [regla]) => t.replace(regla, " "), texto).replace(/\b(?:gastos?|compras?)\b/g, " ").replace(/\s+/g, " ").trim() : texto;

const ESTE = /\b(?:est[ea] (?:auto|carro|vehiculo|camion|camioneta|furgon|bus|client[ea]|orden)|(?:le|les) (?:he |hemos )?(?:cobr|gast)\w*)\b/;

type DatosConsulta = Pick<Datos, "perfil" | "clientes" | "vehiculos" | "ordenes" | "trabajos" | "pagos" | "eventos" | "gastos">;
type Registrados = Pick<Datos, "clientes" | "vehiculos" | "ordenes">;

const palabras = (...textos: (string | number | null)[]) => textos.flatMap((t) => normalizar(String(t ?? "")).split(/[^a-z0-9]+/)).filter(Boolean);

/** Reconoce las preguntas comunes sin la IA. Ante la duda devuelve null: nunca responde algo distinto de lo que se preguntó. */
export function leerConsulta(texto: string, d: Registrados, ahora = Date.now()): Consulta | null {
  if (!pideDato(texto) || detectarCobro(texto) || detectarValor(texto) !== null) return null;
  const norma = limpiar(texto);
  // El historial de alguien se abre en pantalla.
  if (/^(?:muestra(?:me)?|ver)\b.*\bhistorial\b/.test(norma)) return null;
  const { periodo, resto, rara } = leerPeriodo(norma, ahora);
  const tema = TEMAS_DICHOS.find(([, regla]) => regla.test(resto))?.[0];
  // «Resumen» a secas cuenta lo que falta en la pantalla abierta.
  if (!tema || (tema === "resumen" && /^resumen$/.test(resto) && !periodo)) return null;

  // «¿Por qué no parte el auto de patente BBCL 45?» pregunta una causa, no un dato guardado.
  if (/^(?:por que|a que se debe|que (?:puede|podria) (?:ser|tener|pasar|estar)|que significa|para que sirve)\b/.test(resto)) return null;
  // «¿Por qué gasto tanto?» no se responde con una suma.
  if (tema === "gastos" && /^(?:por que|como|para que|donde)\b/.test(resto)) return null;

  const propias = new Set(d.clientes.flatMap((c) => palabras(c.nombre)));
  const cual = cualPide(tema, resto, propias);
  if (cual.noSabe) return { tema, periodo, sobre: "", este: false, ...cual };

  const sobre = sujeto(sinTipo(tema, resto), propias);
  if (sobre && !hayAlguien(buscarSujeto(sobre, d))) {
    // «¿Cuánto le cobré a Pedro?» habla de una persona. Lo demás puede ser un trabajo, una pieza o algo que la IA sí entiende.
    const aAlguien = tema === "cobros" && /\b(?:cobr\w+|pag\w+) al? /.test(resto) && !esCosa(sobre) && !VERBO.test(sobre);
    // «¿Cuánto gasté en bencina?» busca esa palabra en los gastos.
    if (!aAlguien && !(tema === "gastos" && GASTO_PROPIO.test(resto))) return null;
  }
  // «¿Por qué están gastadas las pastillas?» y «¿cuánto cobré por cambiar frenos?» no son de este tipo.
  if (!sobre && (VERBO.test(resto) || (SINTOMA.test(resto) && tema !== "gastos"))) return null;
  return { tema, periodo, sobre, este: !sobre && ESTE.test(resto), ...cual, ...detalleGasto(tema, resto), ...(rara ? { fechaRara: true as const } : {}) };
}

const FALTA_COBRAR = /\b(?:faltan?|deben?|debiendo|pendientes?|por cobrar(?:les?)?|no (?:me |nos )?(?:ha|han) pagado)\b/;

/** Con el tema que reconoció la IA. La fecha la lee la app, y lo nombrado tiene que estar en lo que se dijo. */
export function consultaDeIA(elegido: Tema, nombrado: string, texto: string, ahora = Date.now()): Consulta {
  const norma = limpiar(texto);
  // Lo que falta cobrar no es lo cobrado. Confundirlos daría un monto equivocado.
  const tema = (elegido === "cobros" || elegido === "ultimo_cobro") && FALTA_COBRAR.test(norma) ? "deudas" : elegido;
  const dichas = palabras(norma);
  const nombre = limpiar(nombrado);
  const valido = nombre !== "" && palabras(nombre).every((p) => dichas.includes(p));
  const sobre = valido ? sinTipo(tema, sujeto(nombre, new Set(palabras(nombre)))) : "";
  // «Julio Pérez» no es el mes de julio.
  const { periodo, resto, rara } = leerPeriodo(sobre ? norma.replace(new RegExp(escaparRegex(nombre)), " ").replace(/\s+/g, " ").trim() : norma, ahora);
  return { tema, periodo, sobre, este: !sobre && ESTE.test(resto), ...cualPide(tema, resto, new Set(palabras(sobre))), ...detalleGasto(tema, norma), ...(rara ? { fechaRara: true as const } : {}) };
}

// --- De quién se habla ---

interface Hallados {
  vehiculos: Vehiculo[];
  clientes: Cliente[];
  /** Se dijo el nombre de una persona, y no solo una marca o un modelo. */
  porNombre: boolean;
}

const hayAlguien = (h: Hallados) => h.vehiculos.length > 0 || h.clientes.length > 0;

/** Cada palabra debe coincidir completa: «Ana» no es «Susana». */
export function buscarSujeto(sobre: string, d: Registrados): Hallados {
  const duenos = (lista: Vehiculo[]) => d.clientes.filter((c) => lista.some((v) => v.cliente_id === c.id));
  const placa = placaLimpia(normalizar(sobre));
  const conPlaca = d.vehiculos.filter((v) => v.placa && placaLimpia(v.placa).length >= 5 && placa.includes(placaLimpia(v.placa)));
  if (conPlaca.length) return { vehiculos: conPlaca, clientes: duenos(conPlaca), porNombre: false };
  // «La orden 12».
  if (/^\d{1,5}$/.test(sobre)) {
    const orden = d.ordenes.find((o) => o.numero === Number(sobre));
    const suyo = d.vehiculos.filter((v) => v.id === orden?.vehiculo_id);
    if (suyo.length) return { vehiculos: suyo, clientes: duenos(suyo), porNombre: false };
  }

  const dichas = palabras(sobre);
  if (!dichas.length) return { vehiculos: [], clientes: [], porNombre: false };
  const todas = (suyas: string[]) => dichas.every((p) => suyas.includes(p));
  const junto = (t: string) => normalizar(t).replace(/[^a-z0-9]/g, "");
  const porCliente = new Map(d.clientes.map((c) => [c.id, palabras(c.nombre)]));
  const delAuto = (v: Vehiculo) => [...palabras(v.marca, v.modelo, v.anio, v.color), junto(v.modelo)];
  const vehiculos = d.vehiculos.filter((v) => todas([...delAuto(v), ...(porCliente.get(v.cliente_id) ?? [])]));
  const clientes = d.clientes.filter((c) => todas(porCliente.get(c.id) ?? []) || vehiculos.some((v) => v.cliente_id === c.id));
  return { vehiculos, clientes, porNombre: !vehiculos.some((v) => todas(delAuto(v))) };
}

// --- La respuesta ---

const MAX_LISTA = 5;
/** Necesitan un vehículo o un cliente. */
const INDIVIDUALES = new Set<Tema>(["cuenta", "etapa", "trabajos", "notas", "historial", "cliente", "vehiculo", "tiempo"]);
/** Necesitan un solo vehículo, aunque el cliente tenga varios. */
const DE_UN_VEHICULO = new Set<Tema>(["etapa", "trabajos", "notas", "vehiculo", "tiempo"]);

const SIN_DATO = "No tengo ese dato registrado. Puedes preguntarme por vehículos, clientes, trabajos, cobros, deudas o gastos.";
const NO_SE = "Todavía no sé responder eso. Puedes preguntarme por el primero o el último, o por el total de una fecha. Pregunta una cosa a la vez.";
const SIN_FECHA = "No entendí bien la fecha. Puedes decir «hoy», «ayer», «esta semana», «el mes pasado», «en noviembre» o «el 15 de noviembre».";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const frase = (t: string) => `${t.replace(/\s+/g, " ").replace(/[\s.]+$/, "")}.`;
const enLista = (titulos: string[]) => titulos.slice(0, MAX_LISTA).join("; ") + (titulos.length > MAX_LISTA ? `; y ${titulos.length - MAX_LISTA} más` : "");

export function responderConsulta(pedida: Consulta, d: DatosConsulta, ordenAbierta: string | null, ahora = Date.now()): string {
  let c = pedida;
  // «Aceite del Suzuki»: lo último puede ser un vehículo o un cliente, y lo demás es lo que se compró.
  let cosa = "";
  if (c.tema === "gastos" && c.sobre) {
    const dichas = c.sobre.split(" ");
    const desde = dichas.findIndex((_, i) => hayAlguien(buscarSujeto(dichas.slice(i).join(" "), d)));
    cosa = (desde < 0 ? dichas : dichas.slice(0, desde)).join(" ");
    c = { ...c, sobre: desde < 0 ? "" : dichas.slice(desde).join(" ") };
  }
  if (c.noSabe) return NO_SE;
  if (c.tema === "otro") return SIN_DATO;
  if (c.fechaRara) return SIN_FECHA;
  const plata = (n: number) => dinero(n, d.perfil);
  const vehiculoDe = (o: Orden) => d.vehiculos.find((v) => v.id === o.vehiculo_id);
  const clienteDe = (v: Vehiculo | undefined) => d.clientes.find((x) => x.id === v?.cliente_id);
  const auto = (v: Vehiculo | undefined) => {
    const suyo = clienteDe(v)?.nombre;
    return v ? `${v.marca} ${v.modelo}${suyo ? ` de ${suyo}` : ""}` : "Vehículo";
  };
  const conPatente = (v: Vehiculo | undefined) => `${auto(v)}${v?.placa ? `, patente ${placaBonita(v.placa)}` : ""}`;
  const dentro = (iso: string | null, p: Periodo | null) => !p || (iso !== null && Date.parse(iso) >= p.desde && Date.parse(iso) < p.hasta);
  const cuando = (iso: string) => {
    const f = new Date(iso);
    const cual = diaDe(iso);
    if (cual === diaDe(ahora)) return `hoy a las ${soloHora(iso)}`;
    if (cual === diaDe(dia(new Date(ahora), -1).getTime())) return `ayer a las ${soloHora(iso)}`;
    return `el ${f.getDate()} de ${MESES[f.getMonth()]}${f.getFullYear() === new Date(ahora).getFullYear() ? "" : ` de ${f.getFullYear()}`}`;
  };
  const reciente = <T>(lista: T[], fecha: (x: T) => string) =>
    lista.reduce<T | null>((u, x) => (!u || Date.parse(fecha(x)) >= Date.parse(fecha(u)) ? x : u), null);
  const antiguo = <T>(lista: T[], fecha: (x: T) => string) =>
    lista.reduce<T | null>((u, x) => (!u || Date.parse(fecha(x)) < Date.parse(fecha(u)) ? x : u), null);
  const pedido = c.primero ? antiguo : reciente;
  const cual = c.primero ? "primer" : "último";

  // De quién se habla. Si hay varios posibles, se pregunta.
  let suyos: Vehiculo[] | null = null;
  let quien = "";
  if (c.sobre) {
    const h = buscarSujeto(c.sobre, d);
    if (!hayAlguien(h)) return `No encontré «${/\d/.test(c.sobre) ? c.sobre.toUpperCase() : nombrePropio(c.sobre)}» en los registros.`;
    const individual = INDIVIDUALES.has(c.tema);
    if (h.clientes.length > 1 && (individual || h.porNombre)) {
      return `Encontré varios: ${enLista(h.vehiculos.length > 1 ? h.vehiculos.map(conPatente) : h.clientes.map((x) => x.nombre))}. Repite la pregunta con la patente o el nombre completo.`;
    }
    if (DE_UN_VEHICULO.has(c.tema) && h.vehiculos.length > 1) return `Encontré varios: ${enLista(h.vehiculos.map(conPatente))}. Repite la pregunta con la patente.`;
    suyos = h.vehiculos;
    quien = h.vehiculos.length === 1 ? auto(h.vehiculos[0]) : h.clientes.length === 1 ? h.clientes[0].nombre : nombrePropio(c.sobre);
    if (!suyos.length && c.tema !== "cliente") return `${quien} no tiene vehículos registrados.`;
    if (c.tema === "cliente" && h.clientes.length === 1) return datosCliente(h.clientes[0]);
  } else if (c.este || INDIVIDUALES.has(c.tema)) {
    const abierta = d.ordenes.find((o) => o.id === ordenAbierta);
    const v = abierta && vehiculoDe(abierta);
    if (v) {
      suyos = [v];
      quien = auto(v);
    } else if (c.tema === "cuenta" && !c.este) {
      return responderConsulta({ ...c, tema: "deudas" }, d, null, ahora);
    } else if (c.este || c.tema !== "trabajos") {
      return "¿De qué vehículo? Repite la pregunta con la patente o el nombre del cliente.";
    }
  }

  const ids = suyos && new Set(suyos.map((v) => v.id));
  const ordenes = d.ordenes.filter((o) => o.estado !== "cancelado" && (!ids || ids.has(o.vehiculo_id)));
  const idsOrdenes = new Set(ordenes.map((o) => o.id));
  const trabajos = d.trabajos.filter((t) => idsOrdenes.has(t.orden_id));
  // Un pago recibido cuenta aunque después se cancele la orden, igual que en Cobros.
  const pagos = d.pagos.filter((p) => !ids || ids.has(d.ordenes.find((o) => o.id === p.orden_id)?.vehiculo_id ?? ""));
  // Igual que en Gastos, se conservan aunque se cancele la orden.
  const gastos = d.gastos.filter((g) => !ids || ids.has(d.ordenes.find((o) => o.id === g.orden_id)?.vehiculo_id ?? ""));
  const gastado = (p: Periodo | null) => gastos.filter((g) => dentro(g.creado_en, p));
  const de = quien ? ` de ${quien}` : "";
  const hoy = leerPeriodo("hoy", ahora).periodo!;
  const esteMes = leerPeriodo("este mes", ahora).periodo!;
  const fin = (o: Orden) => o.terminado_en ?? o.entregado_en;
  const recibidas = (p: Periodo | null) => ordenes.filter((o) => dentro(o.creado_en, p));
  const terminadas = (p: Periodo | null) => ordenes.filter((o) => o.estado === "terminado" && (p ? dentro(fin(o), p) : true));
  const cobrado = (p: Periodo | null) => pagos.filter((x) => dentro(x.creado_en, p));
  const suma = (lista: Pago[]) => plata(sumaPagos(lista));
  const cuentas = ordenes.map((o) => ({ orden: o, ...cuentaDeOrden(o, d) }));
  const deben = cuentas.filter((x) => x.total > 0 && x.saldo > 0);
  const deuda = deben.reduce((n, x) => n + x.saldo, 0);
  const P = (p: Periodo) => capitalizar(p.nombre);

  function datosCliente(x: Cliente): string {
    const autos = d.vehiculos.filter((v) => v.cliente_id === x.id).map((v) => `${v.marca} ${v.modelo}${v.placa ? `, patente ${placaBonita(v.placa)}` : ""}`);
    return `${x.nombre}${x.telefono ? `, teléfono ${x.telefono}` : ". No tiene teléfono registrado"}.${autos.length ? ` Tiene: ${enLista(autos)}.` : ""}`;
  }
  const titulos = (o: Orden, estado: Trabajo["estado"]) => trabajos.filter((t) => t.orden_id === o.id && t.estado === estado).map((t) => t.titulo);
  const visitas = suyos?.length === 1 ? ordenesDe(suyos[0].id, ordenes) : [...ordenes].sort((a, b) => b.numero - a.numero);
  const visita = visitas[0];

  switch (c.tema) {
    case "ultimo_recibido": {
      const o = pedido(recibidas(c.periodo), (x) => x.creado_en);
      if (!o) return c.periodo ? `${P(c.periodo)} no recibiste vehículos${de}.` : `Todavía no hay vehículos recibidos${de}.`;
      return `El ${cual} vehículo recibido${c.periodo ? ` ${c.periodo.nombre}` : ""} es ${conPatente(vehiculoDe(o))}. Llegó ${cuando(o.creado_en)}.${o.motivo ? ` Motivo: ${frase(o.motivo)}` : ""}`;
    }
    case "ultimo_terminado": {
      const o = pedido(terminadas(c.periodo).filter((x) => fin(x)), (x) => fin(x)!);
      if (!o) return c.periodo ? `${P(c.periodo)} no terminaste vehículos${de}.` : `No hay vehículos terminados con fecha${de}.`;
      return `El ${cual} vehículo terminado${c.periodo ? ` ${c.periodo.nombre}` : ""} es ${conPatente(vehiculoDe(o))}. Se terminó ${cuando(fin(o)!)}.`;
    }
    case "recibidos":
    case "terminados": {
      const buscar = c.tema === "recibidos" ? recibidas : terminadas;
      const verbo = c.tema === "recibidos" ? "recibiste" : "terminaste";
      const que = (p: Periodo) => {
        const lista = buscar(p);
        return lista.length ? `${P(p)} ${verbo} ${plural(lista.length, "vehículo", "vehículos")}${quien ? ` (${quien})` : ""}` : `${P(p)} no ${verbo} vehículos${de}`;
      };
      const nombres = (p: Periodo) => enLista([...buscar(p)].sort((a, b) => b.numero - a.numero).map((o) => auto(vehiculoDe(o))));
      if (c.periodo) return buscar(c.periodo).length ? `${que(c.periodo)}: ${nombres(c.periodo)}.` : `${que(c.periodo)}.`;
      return `${que(hoy)}. ${que(esteMes)}${buscar(esteMes).length ? `: ${nombres(esteMes)}` : ""}.`;
    }
    case "en_taller": {
      const lista = ordenes.filter(estaActiva).sort((a, b) => b.numero - a.numero);
      return lista.length ? `Hay ${plural(lista.length, "vehículo", "vehículos")} sin terminar: ${enLista(lista.map((o) => auto(vehiculoDe(o))))}.` : `No hay vehículos sin terminar${de}.`;
    }
    case "ganancia": {
      const p = c.periodo ?? (quien ? null : esteMes);
      const inicio = quien ? `${quien}: ${p ? `${p.nombre} ` : ""}` : p ? `${P(p)} ` : "";
      const entro = sumaPagos(cobrado(p));
      const salio = sumaPagos(gastado(p));
      if (!gastado(p).length) return `${inicio}cobraste ${plata(entro)}. No hay gastos anotados, así que todavía no puedo calcular la ganancia.`;
      const queda = entro - salio;
      return `${inicio}cobraste ${plata(entro)} y gastaste ${plata(salio)}. ${queda >= 0 ? `Te quedan ${plata(queda)}` : `Gastaste ${plata(-queda)} más de lo que cobraste`}, según lo anotado.`;
    }
    case "cobros": {
      const total = (p: Periodo | null) => {
        const lista = cobrado(p);
        const medios = METODOS_PAGO.map((m) => [m, lista.filter((x) => x.metodo === m)] as const).filter(([, l]) => l.length);
        return `${suma(lista)} en ${plural(lista.length, "pago", "pagos")}${medios.length > 1 ? `: ${medios.map(([m, l]) => `${NOMBRE_METODO[m].toLowerCase()} ${suma(l)}`).join("; ")}` : ""}.`;
      };
      if (quien) return cobrado(c.periodo).length ? `${quien}: ${c.periodo ? `${c.periodo.nombre} ` : ""}cobraste ${total(c.periodo)}` : `${quien}: no hay cobros anotados${c.periodo ? ` ${c.periodo.nombre}` : ""}.`;
      if (c.periodo) return cobrado(c.periodo).length ? `${P(c.periodo)} cobraste ${total(c.periodo)}` : `${P(c.periodo)} no hay cobros anotados.`;
      return `Hoy cobraste ${suma(cobrado(hoy))} y este mes ${suma(cobrado(esteMes))}.`;
    }
    case "ultimo_cobro": {
      const p = pedido(cobrado(c.periodo), (x) => x.creado_en);
      if (!p) return `No hay cobros anotados${c.periodo ? ` ${c.periodo.nombre}` : ""}${de}.`;
      const o = d.ordenes.find((x) => x.id === p.orden_id);
      return `El ${cual} cobro fue de ${plata(Number(p.monto))}, ${NOMBRE_METODO[p.metodo].toLowerCase()}, ${cuando(p.creado_en)}. Es del ${auto(o && vehiculoDe(o))}.`;
    }
    case "ultimo_gasto": {
      const g = pedido(gastado(c.periodo), (x) => x.creado_en);
      if (!g) return `No hay gastos anotados${c.periodo ? ` ${c.periodo.nombre}` : ""}${de}.`;
      const o = d.ordenes.find((x) => x.id === g.orden_id);
      return `El ${cual} gasto fue de ${plata(Number(g.monto))} en ${g.detalle.charAt(0).toLowerCase()}${g.detalle.slice(1)}, ${cuando(g.creado_en)}.${o ? ` Fue para ${auto(vehiculoDe(o))}.` : ""}`;
    }
    case "deudas":
      if (!quien) {
        // La deuda es lo que falta ahora, sin importar la fecha.
        const porCliente = new Map<string, number>();
        for (const x of deben) porCliente.set(x.orden.cliente_id, (porCliente.get(x.orden.cliente_id) ?? 0) + x.saldo);
        if (!porCliente.size) return "Nadie te debe, según los precios y cobros anotados.";
        const orden = [...porCliente].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${d.clientes.find((x) => x.id === id)?.nombre ?? "Cliente"} ${plata(n)}`);
        return `Te deben ${plata(deuda)} en total: ${enLista(orden)}.`;
      }
    // Con un cliente o un vehículo se responde su cuenta.
    // falls through
    case "cuenta": {
      const conValor = cuentas.filter((x) => x.total > 0);
      const pagado = cuentas.reduce((n, x) => n + x.pagado, 0);
      if (!conValor.length) return `${quien}: no tiene precio anotado.${pagado > 0 ? ` Ha pagado ${plata(pagado)}.` : ""}`;
      const sinValor = cuentas.length - conValor.length;
      const total = conValor.reduce((n, x) => n + x.total, 0);
      return `${quien}: el total es ${plata(total)}, ha pagado ${plata(pagado)} y ${deuda > 0 ? `debe ${plata(deuda)}` : "no debe nada"}.${sinValor ? ` Falta poner precio en ${plural(sinValor, "visita", "visitas")}.` : ""}`;
    }
    case "gastos": {
      const sumar = (p: Periodo | null) => {
        const lista = trabajos.filter((t) => t.estado === "hecho" && dentro(t.hecho_en ?? t.creado_en, p));
        return { repuestos: lista.reduce((n, t) => n + Number(t.repuestos), 0), obra: lista.reduce((n, t) => n + Number(t.mano_obra), 0) };
      };
      const p = c.periodo ?? (quien || cosa ? null : esteMes);
      const inicio = (sinFecha: string) => (quien ? `${quien}: ${p ? p.nombre : sinFecha}` : capitalizar(p ? p.nombre : sinFecha));
      const raiz = (x: string) => x.replace(/s$/, "");
      const lista = gastado(p)
        .filter((g) => !c.categoria || g.categoria === c.categoria)
        .filter((g) => palabras(cosa).every((x) => palabras(g.detalle).some((y) => raiz(y) === raiz(x))))
        .sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en));
      const en = `${c.categoria ? ` en ${NOMBRE_CATEGORIA[c.categoria].toLowerCase()}` : ""}${cosa ? ` en «${cosa}»` : ""}`;
      const porTipo = CATEGORIAS_GASTO.map((x) => [x, lista.filter((g) => g.categoria === x)] as const).filter(([, l]) => l.length);
      const detalle =
        lista.length <= MAX_LISTA || porTipo.length < 2
          ? enLista(lista.map((g) => `${g.detalle} ${plata(Number(g.monto))}`))
          : porTipo.map(([x, l]) => `${NOMBRE_CATEGORIA[x].toLowerCase()} ${plata(sumaPagos(l))}`).join("; ");
      const propios = lista.length ? `${inicio("en total")} gastaste ${plata(sumaPagos(lista))}${en}: ${detalle}.` : `${inicio("todavía")} no hay gastos anotados${en}.`;
      if (!c.precios) return propios;
      const { repuestos, obra } = sumar(p);
      const extra = sumaAdicionales(d.eventos.filter((e) => idsOrdenes.has(e.orden_id) && dentro(e.creado_en, p)));
      const cliente = `${c.precios === "solo" ? `${inicio("en total")}, en` : "En"} los trabajos hechos, los precios para el cliente suman ${plata(repuestos)} en repuestos y ${plata(obra)} en mano de obra.${extra > 0 ? ` Además, hay ${plata(extra)} en precios adicionales del historial.` : ""}`;
      return c.precios === "solo" ? cliente : `${propios} ${cliente}`;
    }
    case "trabajos": {
      if (!suyos) {
        const p = c.periodo ?? hoy;
        const hechos = trabajos.filter((t) => t.estado === "hecho" && dentro(t.hecho_en, p));
        const nombre = (t: Trabajo) => {
          const o = ordenes.find((x) => x.id === t.orden_id);
          const v = o && vehiculoDe(o);
          return v ? `${t.titulo} (${v.marca} ${v.modelo})` : t.titulo;
        };
        return hechos.length ? `${P(p)} terminaste ${plural(hechos.length, "trabajo", "trabajos")}: ${enLista(hechos.map(nombre))}.` : `${P(p)} no hay trabajos terminados.`;
      }
      if (c.periodo) {
        const hechos = trabajos.filter((t) => t.estado === "hecho" && dentro(t.hecho_en, c.periodo)).map((t) => t.titulo);
        return hechos.length ? `${quien}, ${c.periodo.nombre}: ${enLista(hechos)}.` : `${quien}: ${c.periodo.nombre} no hay trabajos terminados.`;
      }
      if (!visita) return `${quien}: todavía no tiene visitas registradas.`;
      const partes = [
        ["Motivo", visita.motivo ?? ""], ["Diagnóstico", visita.diagnostico ?? ""], ["Hecho", enLista(titulos(visita, "hecho"))],
        ["En proceso", enLista(titulos(visita, "en_proceso"))], ["Pendiente", enLista(titulos(visita, "pendiente"))],
      ].filter(([, t]) => t);
      return partes.length ? `${quien}. ${partes.map(([t, x]) => `${t}: ${frase(x)}`).join(" ")}` : `${quien}: no tiene trabajos anotados.`;
    }
    case "notas": {
      const notas = d.eventos
        .filter((e) => e.tipo === "nota" && idsOrdenes.has(e.orden_id) && dentro(e.creado_en, c.periodo))
        .sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en));
      if (!notas.length) return `${quien}: no hay notas${c.periodo ? ` ${c.periodo.nombre}` : ""}.`;
      return `${quien}. ${notas.slice(0, 3).map((e) => `${capitalizar(cuando(e.creado_en))}: ${frase(e.texto)}`).join(" ")}${notas.length > 3 ? " Hay más notas en su historial." : ""}`;
    }
    case "historial": {
      const lista = visitas.filter((o) => dentro(o.creado_en, c.periodo));
      const ultima = pedido(lista, (o) => o.creado_en);
      if (!ultima) return `${quien}: no hay visitas registradas${c.periodo ? ` ${c.periodo.nombre}` : ""}.`;
      const hechos = titulos(ultima, "hecho");
      return `${quien}: ${c.periodo ? `${c.periodo.nombre} tiene` : "tiene"} ${plural(lista.length, "visita registrada", "visitas registradas")}. La ${c.primero ? "primera" : "última"} fue ${cuando(ultima.creado_en)}.${hechos.length ? ` Se hizo: ${enLista(hechos)}.` : ""}`;
    }
    case "cliente": {
      const dueno = clienteDe(suyos?.[0]);
      return dueno ? datosCliente(dueno) : SIN_DATO;
    }
    case "vehiculo": {
      const v = suyos?.[0];
      if (!v) return SIN_DATO;
      const datos = [
        v.placa ? `patente ${placaBonita(v.placa)}` : "sin patente registrada", v.anio && `año ${v.anio}`, v.color && `color ${v.color.toLowerCase()}`,
        v.km !== null && `${miles(Number(v.km))} km`, v.motor && `motor ${v.motor}`, v.combustible?.toLowerCase(), v.vin && `VIN ${v.vin}`,
      ].filter(Boolean);
      return `${auto(v)}: ${datos.join("; ")}.`;
    }
    case "tiempo": {
      const t = visita && tiempoEnTaller(visita, ahora);
      if (!t) return `${quien}: no hay fechas para contar los días.`;
      return `${quien}: ${t.hasta ? "estuvo" : "lleva"} ${textoDias(t.dias)} en el taller. Llegó ${cuando(t.desde).replace(/ a las .*$/, "")}${t.hasta ? ` y se terminó ${cuando(t.hasta).replace(/ a las .*$/, "")}` : ""}.`;
    }
    case "etapa":
      return visita ? `${quien}: ${NOMBRE_ESTADO[visita.estado].toLowerCase()}.` : `${quien}: todavía no tiene visitas registradas.`;
    case "clientes": {
      if (c.periodo) return `${P(c.periodo)}: ${plural(d.clientes.filter((x) => dentro(x.creado_en, c.periodo)).length, "cliente registrado", "clientes registrados")}.`;
      const nuevos = d.clientes.filter((x) => tipoDeCliente(x, d.ordenes) === "nuevo").length;
      return `Tienes ${plural(d.clientes.length, "cliente registrado", "clientes registrados")}: ${plural(nuevos, "nuevo", "nuevos")} y ${plural(d.clientes.length - nuevos, "antiguo", "antiguos")}.`;
    }
    case "resumen": {
      const p = c.periodo ?? hoy;
      const cuantos = (n: number) => plural(n, "vehículo", "vehículos");
      return `${quien ? `${quien}. ` : ""}${P(p)} recibiste ${cuantos(recibidas(p).length)}, terminaste ${cuantos(terminadas(p).length)}, cobraste ${suma(cobrado(p))} y gastaste ${plata(sumaPagos(gastado(p)))}. ${deuda > 0 ? `Por cobrar hay ${plata(deuda)}.` : "No hay pagos pendientes."}`;
    }
  }
}
