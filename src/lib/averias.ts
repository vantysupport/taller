import { piezasDeClaves, piezasEnTexto } from "./piezas";
import { normalizar } from "./texto";

/*
 * Reconoce trabajos y síntomas en lo que se dicta.
 * Un síntoma puede tener varias causas: sus zonas indican dónde revisar y no son un diagnóstico.
 */

export const VERBO =
  /\b(cambi(?:ar|o|e|en|arle)|reemplaz(?:ar|o|e)|repar(?:ar|acion|e)|arregl(?:ar|o|e)|revis(?:ar|ion|e|en)|ajust(?:ar|e)|limpi(?:ar|eza|e)|mantencion|mantenimiento|aline(?:ar|acion|amiento)|balance(?:ar|o)|rectificar|purgar|calibrar|escanear|instalar|soldar|pintar|engrasar|lubricar|afinar|afinamiento|desmontar|regular|medir|probar|desabollar|pulir|rellenar|recargar)\b/;
export const SINTOMA =
  /\b(fall[aoe]\w*|fuga\w*|ruidos?|suena\w*|zumba\w*|zumbido|gotea\w*|pierde|bota|vibra\w*|no (?:funciona|parte|prende|enciende|arranca|frena|carga|enfria|sube|baja|abre|cierra|entran?)|rot[oa]s?|quemad[oa]s?|gastad[oa]s?|desgastad[oa]s?|danad[oa]s?|malo|mala|chirria\w*|chilla\w*|tiembla\w*|recalienta|se calienta|se apaga|se descarga|se carga|humo|huele|olor|golpea\w*|golpe|consume|patea|patina|rechina\w*|dur[oa]|blando|floj[oa]s?|suelt[oa]s?|trizad[oa]s?|pinchad[oa]s?|bloquead[oa]s?|tirones)\b/;

/** Cada síntoma y las zonas que conviene revisar. La lista es orientativa y no está ordenada por probabilidad. */
const SINTOMAS: [RegExp, string[]][] = [
  [/\b(vibra|tiembla)\w*\b.*\bfren|\bfren\w*\b.*\b(vibra|tiembla)/, ["disco-delantero", "pastillas-delantero"]],
  [/\b(chilla|chirria|rechina|suena|ruido)\w*\b.*\bfren|\bfren\w*\b.*\b(chilla|chirria|rechina|suena|ruido)/, ["pastillas", "disco"]],
  [/\bno frena|\bfrena (?:mal|poco)|\bpedal\b.*\b(blando|largo|fondo|esponjoso)/, ["bomba-freno", "pastillas", "disco"]],
  [/\b(se|me) (?:re)?calienta|\brecalienta|\brecalentamiento|\bsobrecalienta|\bsube la temperatura|\btemperatura alta|\b(bota|pierde|fuga de|consume) (?:el |mucha? )?(agua|refrigerante|anticongelante)/, ["radiador", "ventilador", "bomba-agua"]],
  [/\bno (?:parte|prende|enciende|arranca)\b|\bcuesta (?:que )?(?:partir|parta|encender|arrancar|prender)/, ["bateria", "arranque", "bomba-combustible"]],
  [/\bno carga\b|\bse descarga|\b(luz|testigo) de (?:la )?bateria/, ["alternador", "bateria", "correa"]],
  [/\btirones|\bralenti|\bse apaga\b|\bfalla (?:un cilindro|al acelerar)/, ["bujias", "admision", "bomba-combustible"]],
  [/\b(pierde|falta de|falta|sin|perdida de|poca) (?:la )?fuerza|\bno (?:tira|desarrolla)/, ["filtro-aire", "bujias", "turbo", "catalizador"]],
  [/\bhumo (?:azul|azulado)/, ["motor", "culata", "turbo"]],
  [/\bhumo blanco/, ["culata"]],
  [/\bhumo negro/, ["filtro-aire", "bujias", "turbo"]],
  [/\b(lomos?|lomo de toro|baches?|hoyos?)\b|\b(suena|ruido|golpe|golpea|rechina)\w*\b.*\bsuspension|\bsuspension\b.*\b(suena|ruido|golpe|mala)/, ["amortiguador", "brazo", "barra"]],
  [/\b(suena|ruido|clac|golpe|golpea|cruje)\w*\b.*\b(doblar|girar|virar)/, ["palier", "brazo", "cremallera"]],
  [/\b(volante|direccion|manubrio)\b.*\b(dur[oa]|pesad[oa])/, ["cremallera"]],
  [/\bse (?:va|carga|tira) (?:hacia|para|a) (?:un|el|la)\b.*\b(lado|izquierda|derecha)|\btira (?:hacia|para) (?:un|el|la)\b/, ["llanta-delantero", "cremallera", "pastillas-delantero"]],
  [/\b(vibra|tiembla)\w*\b.*\b(velocidad|carretera|autopista|volante)/, ["llanta-delantero", "disco-delantero"]],
  [/\bzumb(?:a|ido)/, ["rodaje", "llanta"]],
  [/\bno entran? (?:el|los|la|las)? ?(?:cambios?|marchas?|primera|reversa)|\bcuesta (?:pasar|meter) (?:los )?cambios|\bpatina|\b(caja|cambios)\b.*\bpatea|\bpatea\b.*\b(caja|cambios)/, ["embrague", "caja"]],
  [/\b(fugas?|pierde|gotea|bota|mancha)\b.*\baceite\b|\baceite\b.*\b(gotea|fuga)/, ["carter", "filtro-aceite", "culata"]],
  [/\b(consume|quema|gasta)\b.*\baceite\b/, ["motor", "culata"]],
  [/\b(olor|huele) a (?:bencina|gasolina|petroleo|combustible)|\bfuga de (?:bencina|gasolina|petroleo|combustible)/, ["tanque", "bomba-combustible", "bujias"]],
  [/\bno enfria\b|\baire acondicionado\b.*\b(no|malo|caliente)\b/, ["compresor", "ventilador"]],
  [/\b(luz|testigo) (?:de |del )?motor\b|\bcheck engine/, ["computadora"]],
  [/\b(suena|ruido|ronca)\w*\b.*\bescape|\bescape\b.*\b(suena|ruido|ronco)/, ["silenciador", "catalizador"]],
];

/** Zonas para revisar según un síntoma. Incluye las piezas o sistemas que se nombren. */
export function zonasPosibles(texto: string): string[] {
  const norma = normalizar(texto);
  // "Ya no vibra" describe algo resuelto.
  if (/\bya no\b/.test(norma)) return [];
  const claves = SINTOMAS.filter(([regla]) => regla.test(norma)).flatMap(([, piezas]) => piezas);
  return [...new Set([...piezasEnTexto(texto), ...piezasDeClaves([...new Set(claves)], texto, { estricta: true })])];
}

/**
 * Piezas que se guardan con un trabajo. "Cambiar frenos" ubica los frenos, pero "suenan los frenos" es un síntoma:
 * no basta para decir qué pieza está mala.
 */
export function piezasParaTrabajo(titulo: string): string[] {
  const norma = normalizar(titulo);
  return piezasEnTexto(titulo, { generales: VERBO.test(norma) || !SINTOMA.test(norma) });
}
