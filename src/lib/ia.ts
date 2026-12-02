import type { Accion, Contexto, DatosFicha, RespuestaAsistente } from "./acciones";
import { dichoComoHecho, seNombro } from "./avance";
import { SINTOMA, VERBO } from "./averias";
import { buscarModelo } from "./catalogo";
import { consultaDeIA, pideDato } from "./consultas";
import { accionesDeAvance, cuenta, datosDictados, esPregunta, ETIQUETAS, pideIngreso } from "./interprete";
import { frasesDe, pideInformacion, VALOR_TECNICO } from "./fuentes";
import { piezasEnTexto } from "./piezas";
import type { SalidaIA } from "./protocolo";
import { capitalizar, escaparRegex, nombrePropio, normalizar, placaLimpia, soloDigitos } from "./texto";
import { NOMBRE_ESTADO, type TrabajoNuevo } from "./tipos";

/*
 * Convierte lo que entendió la IA en acciones de la app.
 * La IA solo propone: aquí se descarta lo que no se dijo, y las confirmaciones las escribe la app.
 */

const AVISO_SEGURIDAD = "Si la falla afecta los frenos, la dirección, el combustible o el airbag, no muevas el vehículo hasta revisarlo.";
const AVISO_MANUAL = "Ese dato cambia según el motor y la versión. Búscalo en el manual del fabricante.";

/** Las órdenes cortas y claras se resuelven en el equipo: es más rápido y no gasta la cuota. */
export function convieneIA(texto: string, local: RespuestaAsistente): boolean {
  if (local.dudoso) return true;
  if (local.directa || local.acciones.some((a) => a.tipo === "guardar_ficha" || a.tipo === "buscar" || a.tipo === "valor" || a.tipo === "tiempo" || a.tipo === "corregir" || a.tipo === "nota")) return false;
  return texto.trim().split(/\s+/).length > 12;
}

/** El valor está escrito en el dictado, aunque lleve espacios, puntos o guiones entre medio. */
export function seDijo(dictado: string, valor: string): boolean {
  const signos = [...placaLimpia(normalizar(valor))].map((c) => escaparRegex(c.toLowerCase()));
  if (!signos.length) return false;
  return new RegExp(`(?<![a-z0-9])${signos.join("[\\s.,·-]*")}(?![a-z0-9])`).test(normalizar(dictado));
}

const VACIAS = new Set("para pero como este esta esto desde hasta sobre tiene tienen hace hacer cuando donde cliente vehiculo auto indica dice solicita reporta urgente".split(" "));
const palabras = (texto: string) => normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean);

/** La mayoría de las palabras importantes viene del dictado. Compara el comienzo para aceptar «frena» y «frenar». */
export function vieneDelDictado(dictado: string, texto: string): boolean {
  const dichas = palabras(dictado);
  const importantes = palabras(texto).filter((p) => p.length > 3 && !VACIAS.has(p) && !VERBO.test(p));
  if (!importantes.length) return palabras(texto).some((p) => p.length > 2 && dichas.includes(p));
  const raiz = (p: string) => p.slice(0, p.length > 5 ? 4 : 3);
  const halladas = importantes.filter((p) => dichas.some((d) => d.startsWith(raiz(p)))).length;
  return halladas / importantes.length >= 0.6;
}

const COMBUSTIBLES: Record<string, RegExp> = {
  Bencina: /bencin|gasolin|nafta/, Diésel: /diesel|petroler|petroleo/, Híbrido: /hibrid/, Eléctrico: /electric/, GLP: /\bglp\b|\bgas\b/, GNC: /\bgnc\b|\bgas\b/,
};
const TRANSMISIONES: Record<string, RegExp> = { Automática: /automatic/, Manual: /manual|mecanic[oa]/, CVT: /\bcvt\b/ };

function datosDe(s: SalidaIA, dictado: string): { datos: DatosFicha; descartados: string[]; revisar: boolean } {
  const local = datosDictados(dictado);
  const norma = normalizar(dictado);
  const f = s.ficha;
  const descartados: string[] = [];
  const si = (ok: boolean, valor: string, nombre: string): string | null => {
    if (!valor) return null;
    if (!ok) descartados.push(nombre);
    return ok ? valor : null;
  };

  // Si la IA agrega el prefijo +56, se usa solo lo que se dijo.
  const digitos = soloDigitos(f.telefono);
  const telefono = seDijo(dictado, digitos) ? digitos : digitos.replace(/^56/, "");
  const km = soloDigitos(f.km);
  const milesDichos = km.endsWith("000") && new RegExp(`\\b${km.slice(0, -3)}\\s*mil\\b`).test(norma);

  const datos: DatosFicha = {
    ...local,
    nombre: si(palabras(f.nombre).every((p) => palabras(dictado).includes(p)), nombrePropio(f.nombre), "el nombre") ?? local.nombre,
    telefono: local.telefono ?? si(telefono.length >= 7 && telefono.length <= 13 && seDijo(dictado, telefono), telefono, "el teléfono"),
    placa: local.placa ?? si(placaLimpia(f.placa).length >= 5 && seDijo(dictado, f.placa), placaLimpia(f.placa), "la patente"),
    vin: local.vin ?? si(/^[A-HJ-NPR-Z0-9]{17}$/.test(placaLimpia(f.vin)) && seDijo(dictado, f.vin), placaLimpia(f.vin), "el VIN"),
    anio: local.anio ?? si(/^(?:19|20)\d\d$/.test(f.anio) && seDijo(dictado, f.anio), f.anio, "el año"),
    km: local.km ?? si(km !== "" && Number(km) < 5_000_000 && (seDijo(dictado, km) || milesDichos), km, "el kilometraje"),
    color: local.color ?? si(vieneDelDictado(dictado, f.color), capitalizar(f.color), "el color"),
    combustible: local.combustible ?? si(COMBUSTIBLES[f.combustible]?.test(norma) ?? false, f.combustible, "el combustible"),
    transmision: local.transmision ?? si(TRANSMISIONES[f.transmision]?.test(norma) ?? false, f.transmision, "la transmisión"),
    motor: local.motor ?? si(/\d/.test(f.motor) && seDijo(dictado, f.motor.replace(/[^\d.,]/g, "")), f.motor, "el motor"),
    motivo: si(vieneDelDictado(dictado, f.motivo), capitalizar(f.motivo), "el motivo"),
  };

  // Marca y modelo son lo único que la IA puede corregir, y siempre se pide revisarlos.
  let revisar = false;
  const conocido = local.marca && local.modelo && buscarModelo(local.marca, local.modelo);
  if (!conocido && (f.marca || f.modelo)) {
    datos.marca = local.marca ?? (f.marca || null);
    const mismaMarca = !local.marca || normalizar(local.marca) === normalizar(f.marca);
    datos.modelo = mismaMarca && f.modelo ? f.modelo : local.modelo;
    const catalogo = datos.marca && datos.modelo ? buscarModelo(datos.marca, datos.modelo) : undefined;
    if (catalogo) {
      datos.marca = catalogo.marca;
      datos.modelo = catalogo.modelo;
    }
    revisar = [datos.marca, datos.modelo].some((v) => v && !seDijo(dictado, v));
  }
  // La IA no define la carrocería: se usa la que se dijo o la del modelo.
  if (datos.modelo !== local.modelo && !local.tipoDicho && datos.marca && datos.modelo) datos.tipo = buscarModelo(datos.marca, datos.modelo)?.tipo ?? null;
  return { datos, descartados, revisar };
}

function trabajosDe(s: SalidaIA, dictado: string, existentes: string[]): { trabajos: TrabajoNuevo[]; repetidos: number; descartados: number } {
  const dichas = new Set(piezasEnTexto(dictado));
  const vistos = new Set(existentes.map((t) => normalizar(t)));
  const trabajos: TrabajoNuevo[] = [];
  let repetidos = 0;
  let descartados = 0;
  for (const t of s.trabajos) {
    const titulo = capitalizar(t.titulo);
    if (titulo.length < 3) continue;
    if (!vieneDelDictado(dictado, titulo)) {
      descartados++;
      continue;
    }
    if (vistos.has(normalizar(titulo))) {
      repetidos++;
      continue;
    }
    vistos.add(normalizar(titulo));
    trabajos.push({
      titulo,
      detalle: t.detalle && normalizar(t.detalle) !== normalizar(titulo) && vieneDelDictado(dictado, t.detalle) ? capitalizar(t.detalle) : null,
      // Solo se anota una pieza que se nombró.
      piezas: piezasEnTexto(titulo, { generales: VERBO.test(normalizar(titulo)) }).filter((p) => dichas.has(p)),
      urgente: t.urgente && /\b(urgente|grave|peligros[oa]|inmediat[oa]|apurad[oa]|rapido)\b/.test(normalizar(dictado)),
    });
  }
  return { trabajos, repetidos, descartados };
}

/** La etapa y los avisos generales no responden lo que se preguntó. */
const SOBRA =
  /\betapa\b|\b(?:esta|sigue|quedo|figura|aparece) (?:(?:como|en|la|el|orden|estado|de) )*(?:recibid[oa]|terminad[oa])\b|\borden (?:recibida|terminada)\b|\binteligencia artificial\b|\b(?:soy|orientacion de) (?:una|la) ia\b|\bconfirma\w* antes de reparar\b/;
/** Pregunta por una falla. «¿Cuál es la dirección del cliente?» no lo es. */
/** «Qué hora es»: una pregunta dicha sin signos. «Cambié el aceite» no lo es. */
const PREGUNTA_SIN_SIGNOS = /^(?:(?:oye|y|ya|bueno|hola)\s+)*(?:que|cual|cuales|cuanto|cuanta|cuantos|cuantas|como|donde|cuando|quien|quienes|por que|sabes|me (?:puedes|podrias) (?:decir|explicar)|dime|explicame)\b/;
const POR_FALLA = /\b(?:por que|a que se debe|puede (?:ser|deberse)|podria (?:ser|deberse)|que (?:sera|le pasa)|problemas?|grave|peligros[oa]|manejar|andar asi|seguir andando)\b/;

/** Devuelve "" si no queda nada que responder. Con fuentes, las cifras ya se comprobaron en la página. */
export function respuestaSegura(respuesta: string, dictado: string, conFuentes = false): string {
  // Aunque se le pide no dar valores técnicos, aquí se quitan las frases que los traigan.
  const frases = frasesDe(respuesta);
  const utiles = frases.filter((f) => !SOBRA.test(normalizar(f)));
  const limpias = utiles.filter((f) => conFuentes || !VALOR_TECNICO.test(normalizar(f)));
  const partes = [...limpias, ...(limpias.length < utiles.length ? [AVISO_MANUAL] : [])];
  const pregunta = normalizar(dictado);
  const falla = SINTOMA.test(pregunta) || POR_FALLA.test(pregunta);
  if (partes.length && falla && !/\bno (?:lo )?(?:muev|mover|manej|conduzc)/.test(normalizar(partes.join(" "))) && /\b(fren\w*|direccion|volante|bencina|gasolina|petroleo|combustible|airbags?)\b/.test(normalizar(`${dictado} ${respuesta}`))) partes.push(AVISO_SEGURIDAD);
  return partes.join(" ");
}

/** Devuelve null si no queda nada válido. En ese caso se usa el modo básico. */
export function convertir(s: SalidaIA, dictado: string, contexto: Contexto): RespuestaAsistente | null {
  const norma = normalizar(dictado);
  // Los datos del taller los busca la app, aunque la IA también haya escrito una respuesta.
  if (s.consulta.tema && pideDato(dictado)) {
    return { respuesta: "", acciones: [{ tipo: "consulta", consulta: consultaDeIA(s.consulta.tema, s.consulta.sobre, dictado) }] };
  }
  if (s.internet && (esPregunta(dictado) || pideDato(dictado) || pideInformacion(dictado) !== null)) return { respuesta: "", acciones: [], afuera: s.internet };
  if (esPregunta(dictado)) {
    // Una pregunta nunca cambia datos. Si la IA no la clasificó, se responde tal como se hizo.
    if (!s.respuesta && !s.consulta.tema) return { respuesta: "", acciones: [], afuera: dictado };
    const respuesta = respuestaSegura(s.respuesta, dictado);
    return respuesta ? { respuesta, acciones: [], ia: true } : null;
  }

  const acciones: Accion[] = [];
  const frases: string[] = [];
  const avisos: string[] = [];
  const orden = contexto.pantalla === "orden" && !pideIngreso(norma) ? contexto.orden : null;
  const { trabajos, repetidos, descartados: trabajosDescartados } = trabajosDe(s, dictado, orden?.trabajos.map((t) => t.titulo) ?? []);

  if (orden) {
    const negado = /\b(no esta|no estan|no quedo|no quedaron|todavia no|aun no)\b/.test(norma);
    const falta = negado || /\bfaltan?\b/.test(norma);
    const ids = (lista: number[]) => [...new Set(lista.map((n) => orden.trabajos[n - 1]?.id).filter((id): id is string => Boolean(id)))];
    // La IA a veces marca un trabajo que no se nombró.
    const nombrado = (id: string) => {
      const t = orden.trabajos.find((x) => x.id === id)!;
      const piezas = piezasEnTexto(dictado);
      return seNombro(t.titulo, dictado) || t.piezas.some((p) => piezas.includes(p));
    };
    const hechos = negado ? [] : ids(s.hechos).filter(nombrado);
    const empezando = /\b(estoy|estamos|sigo|seguimos|empec\w*|empiezo|comenc\w*|comienzo|parti|viendo|en proceso)\b/.test(norma);
    const enProceso = empezando ? ids(s.en_proceso).filter((id) => !hechos.includes(id) && nombrado(id)) : [];
    if (hechos.length) {
      acciones.push({ tipo: "estado_trabajos", ids: hechos, estado: "hecho" });
      frases.push(`${capitalizar(cuenta(hechos.length))} ${hechos.length === 1 ? "marcado como hecho" : "marcados como hechos"}.`);
    }
    if (enProceso.length) {
      acciones.push({ tipo: "estado_trabajos", ids: enProceso, estado: "en_proceso" });
      frases.push(`${capitalizar(cuenta(enProceso.length))} en proceso.`);
    }
    if (trabajos.length) {
      const conEstado = trabajos.map((t) => (dichoComoHecho(t.titulo, dictado) ? { ...t, hecho: true } : t));
      const sinMarcar = { ...orden, trabajos: orden.trabajos.filter((t) => !hechos.includes(t.id)) };
      const avance = accionesDeAvance(conEstado, sinMarcar);
      acciones.push(...avance.acciones);
      frases.push(...avance.frases);
    }
    if (repetidos) avisos.push(repetidos === 1 ? "Un trabajo ya estaba en la orden." : `${repetidos} trabajos ya estaban en la orden.`);

    // Sin un diagnóstico confirmado por el mecánico, el texto queda como nota.
    const confirmado = /\b(diagnostic|determin|confirm|comprob|encontr|detect)/.test(norma);
    const diagnostico = s.diagnostico && vieneDelDictado(dictado, s.diagnostico) ? capitalizar(s.diagnostico) : "";
    const nota = s.nota && vieneDelDictado(dictado, s.nota) ? capitalizar(s.nota) : "";
    if (diagnostico && confirmado) {
      acciones.push({ tipo: "diagnostico", texto: diagnostico });
      frases.push("Diagnóstico guardado.");
    }
    const notas = [...new Set([nota, confirmado ? "" : diagnostico].filter(Boolean))];
    if (notas.length) {
      // Si todo lo dicho es la nota, se guardan las palabras exactas y no el resumen de la IA.
      acciones.push({ tipo: "nota", texto: acciones.length || s.estado_orden ? notas.join("\n") : capitalizar(dictado.trim()) });
      frases.push("Nota guardada.");
    }
    if (s.estado_orden && s.estado_orden !== orden.estado && (s.estado_orden === "terminado" ? !falta : /\b(orden|auto|vehiculo|estado|etapa)\b.*\brecibid[oa]\b/.test(norma))) {
      acciones.push({ tipo: "cambiar_estado", estado: s.estado_orden });
      frases.push(`Orden ${orden.numero}: ${NOMBRE_ESTADO[s.estado_orden].toLowerCase()}.`);
    }
  } else {
    const { datos, descartados, revisar } = datosDe(s, dictado);
    const campos = ETIQUETAS.filter(([clave]) => datos[clave]).map(([, etiqueta]) => etiqueta);
    const enFicha = contexto.pantalla === "ficha";
    if ((enFicha || pideIngreso(norma) || campos.length >= 2) && (campos.length || trabajos.length || datos.motivo || datos.tipo)) {
      acciones.push({ tipo: "completar_ficha", datos, trabajos });
      const partes = [campos.join(", "), datos.motivo ? "el motivo" : "", trabajos.length ? cuenta(trabajos.length) : ""].filter(Boolean);
      frases.push(partes.length ? `Anoté ${partes.join(" y ")}.` : "Anoté la carrocería.");
      if (revisar) avisos.push(`Revisa la marca y el modelo: entendí ${[datos.marca, datos.modelo].filter(Boolean).join(" ")}.`);
      if (descartados.length) avisos.push(`No pude confirmar ${descartados.join(", ")} en lo que dijiste. Escríbelo a mano.`);
    }
  }
  if (trabajosDescartados && acciones.length) avisos.push("Dejé fuera un trabajo que no coincidía con lo que dijiste.");

  // Buscar cambia de pantalla, así que nunca se mezcla con otros cambios.
  if (!acciones.length && !repetidos && s.buscar && (seDijo(dictado, s.buscar) || vieneDelDictado(dictado, s.buscar))) {
    return { respuesta: `Buscando ${s.buscar}.`, acciones: [{ tipo: "buscar", consulta: s.buscar }], ia: true };
  }
  if (!acciones.length && !avisos.length) {
    // Una pregunta dicha sin signos, como «qué hora es»: se responde como cualquier otra.
    if (s.internet && !repetidos && PREGUNTA_SIN_SIGNOS.test(norma)) return { respuesta: "", acciones: [], afuera: s.internet };
    const charla = s.respuesta && !repetidos ? respuestaSegura(s.respuesta, dictado) : "";
    return charla ? { respuesta: charla, acciones: [], ia: true } : null;
  }
  return { respuesta: [...frases, ...avisos].join(" "), acciones, ia: true };
}
