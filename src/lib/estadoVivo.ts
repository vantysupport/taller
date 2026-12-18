import { AJUSTE_CORTO, AJUSTE_LARGO, CARGA, MAF, MAP, MARIPOSA, RPM, SENSOR_VOLTAJE, SONDA, SONDA_ANTES, TEMP_REFRIGERANTE, VOLTAJE } from "@/lib/escaner";
import type { Prueba06 } from "@/lib/obd06";
import { normalizar } from "@/lib/texto";

/** Un dato en vivo: su valor ahora y los anteriores (el más nuevo al final). */
export interface DatoEnVivo {
  nombre: string;
  unidad: string;
  valor: number | null;
  serie: number[];
}

export type Semaforo = "bien" | "atencion" | "revisar" | "falta";

export interface EstadoSistema {
  sistema: string;
  estado: Semaforo;
  /** Qué se ve y qué revisar, en palabras simples. */
  detalle: string;
}

/** Lo leído del auto que ayuda a juzgar en vivo lo que el OBD2 no muestra (CKP y CMP). */
export interface ContextoVivo {
  /** Los códigos de falla leídos («P0335», «P0016-00»…). */
  codigos?: string[];
  /** Las pruebas del modo 06 (fallas de encendido por cilindro y distribución variable). */
  pruebas?: Prueba06[];
}

const AVANCE_VIVO = /avance del encendido|timing advance|ignition timing/;

const uno = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const ultimos = (s: number[], n: number) => s.slice(-n);

/**
 * El estado del vehículo, sistema por sistema, según los datos en vivo de este momento y los últimos segundos.
 * Son reglas generales (motor caliente) para orientar, no las del fabricante.
 */
export function estadoVehiculo(datos: DatoEnVivo[], combustible = "", contexto: ContextoVivo = {}): EstadoSistema[] {
  const diesel = /diesel|petroleo/.test(normalizar(combustible));
  const buscar = (re: RegExp, unidad?: RegExp, no?: RegExp) =>
    datos.find((d) => d.valor !== null && re.test(normalizar(d.nombre)) && (!unidad || unidad.test(normalizar(d.unidad))) && (!no || !no.test(normalizar(d.nombre))));
  const rpm = buscar(RPM, /rpm/);
  const temp = buscar(TEMP_REFRIGERANTE, /c/);
  const largo = buscar(AJUSTE_LARGO, /%/);
  const corto = buscar(AJUSTE_CORTO, /%/);
  const maf = buscar(MAF, /g\/s/);
  const map = buscar(MAP, /kpa/);
  const carga = buscar(CARGA, /%/);
  const mariposa = buscar(MARIPOSA, /%/);
  const sonda = datos.find((d) => d.valor !== null && SONDA.test(normalizar(d.nombre)) && SONDA_ANTES.test(normalizar(d.nombre)) && /^v$/.test(normalizar(d.unidad)));
  const voltaje = buscar(VOLTAJE, /^v$/, SENSOR_VOLTAJE);
  const avance = buscar(AVANCE_VIVO, /°|grado/);

  const vueltas = rpm?.valor ?? null;
  const andando = vueltas !== null && vueltas > 400;
  const ralenti = vueltas !== null && vueltas > 400 && vueltas <= 1100;
  const caliente = temp?.valor != null && temp.valor >= 80;
  const filas: EstadoSistema[] = [];
  const agregar = (sistema: string, estado: Semaforo, detalle: string) => filas.push({ sistema, estado, detalle });

  // Temperatura del motor
  if (!temp) agregar("Temperatura del motor", "falta", "El auto no entrega la temperatura.");
  else if (temp.valor! > 105) agregar("Temperatura del motor", "revisar", `Muy caliente (${uno(temp.valor!)} °C). Revisar nivel de refrigerante, electroventilador, termostato y bomba de agua.`);
  else if (temp.valor! < 80) agregar("Temperatura del motor", "atencion", `Aún frío (${uno(temp.valor!)} °C). Espera que llegue a 85-105 °C para juzgar bien la mezcla y el ralentí.${temp.serie.length > 30 && Math.max(...ultimos(temp.serie, 60)) - Math.min(...ultimos(temp.serie, 60)) < 1 && andando ? " No está subiendo: revisar el termostato (puede estar abierto)." : ""}`);
  else agregar("Temperatura del motor", "bien", `Normal (${uno(temp.valor!)} °C).`);

  // Ralentí
  if (vueltas === null) agregar("Ralentí", "falta", "El auto no entrega las RPM.");
  else if (!andando) agregar("Ralentí", "falta", "Motor apagado: enciéndelo para revisar el ralentí y lo demás.");
  else if (!ralenti) agregar("Ralentí", "falta", `Acelerado (${Math.round(vueltas)} rpm). Suelta el acelerador para revisar el ralentí.`);
  else {
    const enRalenti = ultimos(rpm!.serie, 20).filter((n) => n > 400 && n <= 1100);
    const vaiven = enRalenti.length >= 8 ? Math.max(...enRalenti) - Math.min(...enRalenti) : 0;
    if (vueltas < 600 || vueltas > 1000) agregar("Ralentí", caliente ? "revisar" : "atencion", `${Math.round(vueltas)} rpm (normal 600 a 1000 con el motor caliente).${caliente ? " Revisar cuerpo de aceleración, válvula de ralentí y tomas de aire." : " En frío es normal que esté más alto."}`);
    else if (vaiven > 200) agregar("Ralentí", "revisar", `Inestable: sube y baja ${Math.round(vaiven)} rpm. Revisar tomas de aire, cuerpo de aceleración sucio, bujías y bobinas.`);
    else agregar("Ralentí", "bien", `Estable en ${Math.round(vueltas)} rpm.`);
  }

  // Sensores del cigüeñal y del árbol de levas: el OBD2 no los entrega, se deducen.
  filas.push(ciguenalYLevas(rpm ?? null, avance ?? null, ralenti, contexto));

  // Mezcla de combustible
  if (!largo && !corto) agregar("Mezcla de combustible", "falta", "El auto no entrega los ajustes de combustible.");
  else {
    const l = largo?.valor ?? 0;
    const total = l + (corto?.valor ?? 0);
    const pobre = "Revisar tomas de aire (mangueras, junta del múltiple), presión de combustible, inyectores tapados y el MAF.";
    const rica = "Revisar inyectores que goteen, presión de combustible alta, sonda de oxígeno y aceite con combustible.";
    if (l > 10 || total > 15) agregar("Mezcla de combustible", "revisar", `Pobre: el computador agrega ${uno(Math.max(l, total))} % de combustible. ${pobre}`);
    else if (l < -10 || total < -15) agregar("Mezcla de combustible", "revisar", `Rica: el computador quita ${uno(-Math.min(l, total))} % de combustible. ${rica}`);
    else if (Math.abs(l) > 5) agregar("Mezcla de combustible", "atencion", `Algo ${l > 0 ? "pobre" : "rica"} (${uno(l)} %). Dentro de lo aceptable, pero vigílalo.`);
    else agregar("Mezcla de combustible", "bien", `Correcta (ajuste largo ${uno(l)} %${corto ? `, corto ${uno(corto.valor!)} %` : ""}).`);
  }

  // Entrada de aire
  if (!maf && !map) agregar("Entrada de aire (MAF / MAP)", "falta", "El auto no entrega el MAF ni el MAP por OBD2.");
  else if (!ralenti) agregar("Entrada de aire (MAF / MAP)", "falta", `${maf ? `MAF ${uno(maf.valor!)} g/s` : `MAP ${uno(map!.valor!)} kPa`}. Se juzga en ralentí con el motor caliente.`);
  else if (maf && (maf.valor! < 1.5 || maf.valor! > 9)) agregar("Entrada de aire (MAF / MAP)", "revisar", `MAF ${uno(maf.valor!)} g/s en ralentí (normal 2 a 7). ${maf.valor! < 1.5 ? "Bajo: sensor sucio o entra aire después del sensor." : "Alto: carga extra en el motor o sensor dañado."}`);
  else if (!diesel && map && (map.valor! < 25 || map.valor! > 45)) agregar("Entrada de aire (MAF / MAP)", "revisar", `MAP ${uno(map.valor!)} kPa en ralentí (normal 25 a 45). ${map.valor! > 45 ? "Poco vacío: tomas de aire, válvulas o escape tapado." : "Vacío muy alto: revisar el sensor."}`);
  else agregar("Entrada de aire (MAF / MAP)", "bien", [maf && `MAF ${uno(maf.valor!)} g/s`, map && `MAP ${uno(map.valor!)} kPa`].filter(Boolean).join(" · ") + ": normal en ralentí.");

  // Sonda de oxígeno delantera
  if (!diesel) {
    if (!sonda) agregar("Sonda de oxígeno", "falta", "El auto no entrega el voltaje de la sonda delantera (o es de banda ancha).");
    else if (!andando || !caliente) agregar("Sonda de oxígeno", "falta", "Se revisa con el motor caliente y andando.");
    else {
      const s = ultimos(sonda.serie, 30);
      if (s.length < 12) agregar("Sonda de oxígeno", "falta", "Juntando datos… mantén 2500 rpm unos segundos.");
      else {
        const cruces = s.slice(1).filter((n, i) => (n - 0.45) * (s[i] - 0.45) < 0).length;
        const amplitud = Math.max(...s) - Math.min(...s);
        if (amplitud < 0.3) agregar("Sonda de oxígeno", "revisar", `No oscila (se queda en ${uno(s[s.length - 1])} V). Sonda lenta o mezcla muy ${s[s.length - 1] > 0.45 ? "rica" : "pobre"}.`);
        else if (cruces < 2) agregar("Sonda de oxígeno", "atencion", "Oscila poco. A 2500 rpm debería cruzar 0,45 V varias veces por segundo.");
        else agregar("Sonda de oxígeno", "bien", `Oscila bien entre ${uno(Math.min(...s))} y ${uno(Math.max(...s))} V.`);
      }
    }
  }

  // Carga del motor y mariposa en ralentí
  if (ralenti && (carga || mariposa)) {
    if (carga && carga.valor! > 45) agregar("Carga del motor", "revisar", `${uno(carga.valor!)} % en ralentí (normal 15 a 40). Motor forzado: aire acondicionado, alternador frenado, o MAF que mide de más.`);
    else if (!diesel && mariposa && mariposa.valor! > 25) agregar("Carga del motor", "revisar", `Mariposa en ${uno(mariposa.valor!)} % sin acelerar. Revisar el sensor de la mariposa o el cable del acelerador.`);
    else agregar("Carga del motor", "bien", [carga && `Carga ${uno(carga.valor!)} %`, mariposa && `mariposa ${uno(mariposa.valor!)} %`].filter(Boolean).join(", ") + " en ralentí.");
  }

  // Batería y carga
  if (!voltaje) agregar("Batería y alternador", "falta", "El auto no entrega el voltaje.");
  else if (andando) {
    const v = voltaje.valor!;
    if (v < 13.2) agregar("Batería y alternador", "revisar", `${uno(v)} V con el motor andando: el alternador no está cargando bien (normal 13,2 a 14,8 V). Revisar correa, alternador y masas.`);
    else if (v > 14.8) agregar("Batería y alternador", "revisar", `${uno(v)} V: sobrecarga. Revisar el regulador del alternador.`);
    else agregar("Batería y alternador", "bien", `Carga bien (${uno(v)} V).`);
  } else if (vueltas !== null) {
    const v = voltaje.valor!;
    if (v < 12.4) agregar("Batería y alternador", "atencion", `${uno(v)} V con el motor apagado: batería baja (normal 12,4 a 12,8 V).`);
    else agregar("Batería y alternador", "bien", `Batería con buena carga (${uno(v)} V). Enciende el motor para revisar el alternador.`);
  }
  return filas;
}

const CKP: [number, number][] = [[335, 339], [385, 389]];
const CMP: [number, number][] = [[340, 349], [365, 369], [390, 394]];
const SINCRONIA: [number, number][] = [[8, 9], [16, 19]];
const VARIADOR: [number, number][] = [[10, 15], [20, 25]];

/** Los códigos P0 leídos que caen en alguno de los rangos. */
function codigosEn(codigos: string[], rangos: [number, number][]): string[] {
  const hallados = codigos.flatMap((c) => {
    const m = /^P0(\d{3})/i.exec(c.trim());
    if (!m) return [];
    const n = Number(m[1]);
    return rangos.some(([a, b]) => n >= a && n <= b) ? [m[0].toUpperCase()] : [];
  });
  return [...new Set(hallados)];
}

/**
 * Sensor del cigüeñal (CKP) y del árbol de levas (CMP). El OBD2 no entrega su señal:
 * el CKP se juzga por las RPM (el computador las calcula con él) y el avance; el CMP por los códigos y el modo 06.
 */
export function ciguenalYLevas(rpm: DatoEnVivo | null, avance: DatoEnVivo | null, ralenti: boolean, contexto: ContextoVivo = {}): EstadoSistema {
  const sistema = "Cigüeñal y levas (CKP / CMP)";
  const fila = (estado: Semaforo, detalle: string): EstadoSistema => ({ sistema, estado, detalle });
  const codigos = contexto.codigos ?? [];
  const ckp = codigosEn(codigos, CKP);
  const cmp = codigosEn(codigos, CMP);
  const sincronia = codigosEn(codigos, SINCRONIA);
  const variador = codigosEn(codigos, VARIADOR);
  if (ckp.length) return fila("revisar", `Código del sensor del cigüeñal (${ckp.join(", ")}). Revisar el sensor, su conector y cables, y la rueda dentada (dientes dañados o sucia).`);
  if (sincronia.length) return fila("revisar", `El cigüeñal y el árbol de levas no coinciden (${sincronia.join(", ")}). Revisar la distribución (cadena o correa estirada o saltada), el variador y el aceite.`);
  if (cmp.length) return fila("revisar", `Código del sensor del árbol de levas (${cmp.join(", ")}). Revisar el sensor, su conector y cables, y la rueda del árbol de levas.`);

  const pruebas = contexto.pruebas ?? [];
  const variadorMalo = pruebas.some((p) => (p.mid === 0x35 || p.mid === 0x36) && !p.pasa);
  const cilindros = new Set(pruebas.filter((p) => p.mid >= 0xa2 && p.mid <= 0xad && (!p.pasa || p.valor > 0)).map((p) => p.mid));
  const avisos = [
    variador.length ? `hay códigos del variador de levas (${variador.join(", ")})` : "",
    variadorMalo ? "la prueba de distribución variable del modo 06 no pasa" : "",
    cilindros.size >= 2 ? `hay fallas de encendido en ${cilindros.size} cilindros (puede ser la señal del cigüeñal, el encendido o el combustible)` : "",
  ].filter(Boolean);
  const cmpTexto = contexto.codigos || pruebas.length
    ? " Sin códigos del árbol de levas ni de sincronización."
    : " El CMP no se ve por OBD2: lee los códigos para revisarlo.";

  if (!rpm || rpm.valor === null) {
    if (avisos.length) return fila("atencion", `Atención: ${avisos.join("; ")}.`);
    return fila("falta", "El auto no entrega las RPM, y sin ellas no se puede juzgar el CKP.");
  }
  const v = rpm.valor;
  const s = ultimos(rpm.serie, 30);
  // Las RPM caen a cero y vuelven sin que el motor se haya apagado: la señal del CKP se corta.
  const corte = s.some((n, i) => n < 100 && s.slice(0, i).some((a) => a > 400) && s.slice(i + 1).some((b) => b > 400));
  if (corte && v > 400) return fila("revisar", "Las RPM caen a 0 y vuelven con el motor andando: la señal del cigüeñal se corta. Revisar el sensor, el conector, los cables (roces, calor) y la rueda dentada.");
  if (avisos.length) return fila("atencion", `El CKP da señal (${Math.round(v)} rpm), pero ${avisos.join("; ")}.`);
  if (v < 50) return fila("falta", `Motor detenido. Al dar arranque deben aparecer unas 150 a 300 rpm: si el motor gira y marca 0 rpm, el sensor del cigüeñal no da señal.${cmpTexto}`);
  if (v <= 400) return fila("bien", `Dando arranque: el CKP da señal (${Math.round(v)} rpm).${cmpTexto}`);
  const av = avance && avance.valor !== null && ralenti ? ultimos(avance.serie, 20) : [];
  if (av.length >= 8 && Math.max(...av) - Math.min(...av) > 20) return fila("atencion", `El avance del encendido salta mucho en ralentí (entre ${uno(Math.min(...av))} y ${uno(Math.max(...av))}°). Puede ser la señal del cigüeñal o su rueda dentada; revisa también las tomas de aire.`);
  return fila("bien", `El CKP da señal: las RPM llegan sin cortes (${Math.round(v)} rpm).${cmpTexto} Se deduce de las RPM y los códigos: el OBD2 no entrega la señal directa.`);
}

/** El resumen en una frase. */
export function resumenEstado(filas: EstadoSistema[]): { estado: Semaforo; texto: string } {
  const malos = filas.filter((f) => f.estado === "revisar");
  const ojo = filas.filter((f) => f.estado === "atencion");
  if (malos.length) return { estado: "revisar", texto: `Revisar: ${malos.map((f) => f.sistema.toLowerCase()).join(", ")}.` };
  if (ojo.length) return { estado: "atencion", texto: `Atención: ${ojo.map((f) => f.sistema.toLowerCase()).join(", ")}.` };
  if (filas.some((f) => f.estado === "bien")) return { estado: "bien", texto: "Lo que se puede revisar está normal." };
  return { estado: "falta", texto: "Juntando datos…" };
}
