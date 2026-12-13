import { normalizar } from "./texto";

/*
 * Códigos de falla OBD2 genéricos (los que empiezan con P0, P2, U0…).
 * El significado de cada código es el del estándar. Las causas y lo que conviene revisar son orientativos,
 * escritos para el taller: siempre se confirman con el escáner y los datos del fabricante.
 */

export interface Familia {
  sistema: string;
  causas: string[];
  revisar: string[];
  ojo?: string;
  /** Palabras para buscar guías relacionadas. */
  buscar: string[];
}

const SENSOR = {
  causas: ["Conector suelto, sulfatado o con pines abiertos", "Cable cortado, pelado o en corto", "El sensor dañado", "Falta la alimentación de referencia o la masa del sensor"],
  revisar: [
    "Revisar el conector y el arnés, sobre todo cerca del escape o de piezas que se mueven",
    "Con el multímetro, medir la alimentación de referencia y la masa en el conector",
    "Ver en el escáner la lectura del sensor y compararla con lo lógico (motor frío, caliente, en ralentí)",
    "Cambiar el sensor solo después de descartar cables y conector",
  ],
};

const FAMILIAS = {
  maf: {
    sistema: "Admisión de aire (sensor MAF)",
    causas: ["Sensor MAF sucio", "Entrada de aire después del MAF (manguera rota o abrazadera suelta)", "Filtro de aire tapado o mal puesto", "Conector o cables del sensor"],
    revisar: ["Revisar la manguera entre el MAF y el cuerpo de aceleración", "Limpiar el MAF con limpiador específico, sin tocar el elemento", "Ver los gramos por segundo en ralentí con el escáner y compararlos al acelerar", "Revisar conector, alimentación y masa"],
    buscar: ["maf", "flujo de aire", "admision"],
  },
  map: {
    sistema: "Admisión (sensor MAP o de presión barométrica)",
    causas: ["Manguera de vacío del sensor rota o tapada", "Fuga de vacío en el múltiple", "Sensor MAP dañado", "Conector o cables"],
    revisar: ["Revisar la manguera de vacío del sensor", "Buscar fugas de vacío", "Comparar la lectura del MAP con motor apagado (debe parecerse a la presión atmosférica)", ...SENSOR.revisar.slice(0, 2)],
    buscar: ["map", "vacio", "admision"],
  },
  temp_aire: { sistema: "Sensor de temperatura del aire de admisión", ...SENSOR, buscar: ["temperatura de aire", "iat", "admision"] },
  temp_motor: {
    sistema: "Sensor de temperatura del motor",
    causas: ["Sensor de temperatura dañado", "Conector o cables", "Nivel bajo de refrigerante (el sensor queda al aire)", "Termostato que no regula"],
    revisar: ["Revisar el nivel de refrigerante con el motor frío", "Comparar la temperatura del escáner con la real (termómetro infrarrojo)", ...SENSOR.revisar.slice(0, 2)],
    buscar: ["temperatura", "refrigeracion", "termostato"],
  },
  termostato: {
    sistema: "Refrigeración (el motor no llega a su temperatura)",
    causas: ["Termostato pegado abierto", "Sensor de temperatura marcando menos", "Electroventilador funcionando siempre", "Nivel bajo de refrigerante"],
    revisar: ["Ver en el escáner cuánto demora en calentar", "Tocar la manguera superior del radiador: si se calienta muy pronto, el termostato está abierto", "Revisar que el electroventilador no quede siempre encendido", "Revisar el nivel de refrigerante"],
    buscar: ["termostato", "refrigeracion", "temperatura"],
  },
  aceleracion: {
    sistema: "Acelerador (sensor de posición o cuerpo de aceleración)",
    causas: ["Cuerpo de aceleración sucio", "Sensor de posición del acelerador o del pedal", "Conector o cables", "Motor del acelerador electrónico"],
    revisar: ["Limpiar el cuerpo de aceleración", "Ver en el escáner que la posición suba pareja al acelerar, sin saltos", "Revisar conector, alimentación y masa", "Después de limpiar o cambiar, hacer el aprendizaje del acelerador si el modelo lo pide"],
    ojo: "Con esta falla el motor puede quedar en modo de emergencia, con poca potencia.",
    buscar: ["acelerador", "aceleracion", "mariposa"],
  },
  o2: {
    sistema: "Sensor de oxígeno (sonda lambda)",
    causas: ["Sensor de oxígeno gastado o contaminado", "Fuga de escape antes del sensor", "Cables del sensor quemados por el escape", "Mezcla muy pobre o muy rica por otra falla"],
    revisar: ["Buscar fugas de escape antes del sensor", "Revisar los cables del sensor", "Ver la señal en el escáner: con motor caliente debe oscilar", "Revisar las correcciones de combustible (fuel trim) antes de cambiar el sensor"],
    buscar: ["oxigeno", "sonda", "lambda", "o2"],
  },
  o2_calefactor: {
    sistema: "Calefactor del sensor de oxígeno",
    causas: ["Resistencia del calefactor cortada", "Fusible del calefactor quemado", "Conector o cables", "Relé o circuito de control"],
    revisar: ["Revisar el fusible del calefactor", "Medir la resistencia del calefactor y compararla con el dato del fabricante", "Revisar que llegue alimentación con el motor encendido", "Revisar conector y cables"],
    buscar: ["oxigeno", "sonda", "lambda", "calefactor"],
  },
  pobre: {
    sistema: "Mezcla de combustible pobre (falta combustible o sobra aire)",
    causas: ["Fuga de vacío o de aire en la admisión", "MAF sucio", "Presión de combustible baja (bomba, filtro o regulador)", "Inyectores tapados", "Fuga de escape antes del sensor de oxígeno"],
    revisar: ["Ver las correcciones de combustible en ralentí y a 2.500 rpm", "Buscar fugas de vacío (con humo o rociando limpiador con cuidado)", "Limpiar o revisar el MAF", "Medir la presión de combustible con manómetro"],
    buscar: ["mezcla", "vacio", "combustible", "inyectores"],
  },
  rico: {
    sistema: "Mezcla de combustible rica (sobra combustible)",
    causas: ["Inyector que gotea", "Regulador de presión de combustible", "Sensor de temperatura del motor marcando frío", "Filtro de aire tapado", "Válvula de purga del canister abierta"],
    revisar: ["Ver las correcciones de combustible", "Revisar el filtro de aire", "Comparar la temperatura del escáner con la real", "Medir la presión de combustible y revisar si baja al apagar (inyector goteando)"],
    buscar: ["mezcla", "inyectores", "combustible"],
  },
  presion_combustible: {
    sistema: "Presión de combustible",
    causas: ["Bomba de combustible débil", "Filtro de combustible tapado", "Regulador o válvula de presión", "Sensor de presión del riel", "Fuga de combustible", "En diésel: agua o aire en el combustible, o bomba de alta presión"],
    revisar: ["Medir la presión real con manómetro y compararla con la del escáner", "Cambiar o revisar el filtro de combustible", "Buscar fugas", "En diésel, purgar el filtro y revisar si tiene agua"],
    ojo: "En los diésel common rail la presión es muy alta: no soltar cañerías con el motor en marcha.",
    buscar: ["combustible", "bomba", "presion", "filtro"],
  },
  inyector: {
    sistema: "Circuito de un inyector",
    causas: ["Conector del inyector suelto o sulfatado", "Cable cortado o en corto", "Bobina del inyector abierta o en corto", "Falla en el control desde la computadora"],
    revisar: ["Revisar el conector y los cables de ese inyector", "Medir la resistencia del inyector y compararla con los otros", "Revisar el pulso con una lámpara de prueba de inyectores", "Intercambiar inyectores entre cilindros si el modelo lo permite"],
    buscar: ["inyector", "inyectores", "inyeccion"],
  },
  sobretemperatura: {
    sistema: "Refrigeración (motor recalentado)",
    causas: ["Nivel bajo de refrigerante o fuga", "Electroventilador que no parte", "Termostato pegado cerrado", "Bomba de agua", "Radiador tapado", "Empaquetadura de culata"],
    revisar: ["Con el motor frío, revisar el nivel y buscar fugas", "Revisar que el electroventilador parta (fusible, relé, motor)", "Revisar que la manguera superior se caliente", "Si hay burbujas o pérdida de refrigerante sin fuga visible, revisar la empaquetadura de culata"],
    ojo: "Nunca abrir la tapa del radiador con el motor caliente.",
    buscar: ["recalentamiento", "refrigeracion", "temperatura", "ventilador"],
  },
  turbo: {
    sistema: "Turbo (presión de sobrealimentación)",
    causas: ["Manguera del intercooler rota o abrazadera suelta", "Válvula de descarga (wastegate) o geometría variable pegada", "Solenoide de control del turbo", "Sensor de presión de sobrealimentación", "Turbo gastado"],
    revisar: ["Revisar mangueras y abrazaderas del intercooler", "Revisar que el actuador del turbo se mueva libre", "Revisar el solenoide de control y sus mangueras de vacío", "Comparar la presión pedida con la real en el escáner"],
    buscar: ["turbo", "intercooler", "sobrealimentacion"],
  },
  falla_encendido: {
    sistema: "Fallas de encendido (varios cilindros)",
    causas: ["Bujías gastadas", "Bobinas o cables de bujía", "Fuga de vacío", "Presión de combustible baja", "Inyectores sucios", "Compresión baja"],
    revisar: ["Ver en el escáner qué cilindros fallan más (contador de fallas)", "Revisar las bujías", "Buscar fugas de vacío", "Medir la presión de combustible", "Hacer prueba de compresión si sigue fallando"],
    buscar: ["bujias", "bobina", "encendido", "falla de encendido"],
  },
  falla_cilindro: {
    sistema: "Falla de encendido en un cilindro",
    causas: ["Bujía de ese cilindro", "Bobina o cable de ese cilindro", "Inyector de ese cilindro", "Compresión baja en ese cilindro (válvula o anillos)"],
    revisar: ["Intercambiar la bobina con otro cilindro: si la falla se cambia de cilindro, es la bobina", "Hacer lo mismo con la bujía", "Si sigue en el mismo cilindro, revisar el inyector", "Si todo está bien, hacer prueba de compresión o de fuga en ese cilindro"],
    buscar: ["bujias", "bobina", "encendido", "falla de encendido"],
  },
  detonacion: {
    sistema: "Sensor de detonación",
    causas: ["Sensor de detonación dañado", "Sensor mal apretado (estos sensores necesitan su torque)", "Conector o cables", "Ruido mecánico real del motor"],
    revisar: ["Revisar conector y cables del sensor", "Revisar que el sensor esté apretado al torque indicado", "Escuchar si hay ruido de motor (biela, válvulas, cadena)", "Usar el combustible con el octanaje recomendado"],
    buscar: ["detonacion", "sensor"],
  },
  ckp: {
    sistema: "Sensor de posición del cigüeñal",
    causas: ["Sensor del cigüeñal dañado", "Sensor sucio con limaduras", "Rueda dentada (fónica) dañada", "Conector o cables"],
    revisar: ["Revisar conector y cables", "Sacar el sensor y limpiarlo", "Revisar la rueda dentada si se puede ver", "Medir la señal del sensor al dar arranque"],
    ojo: "Con esta falla el motor puede no partir o apagarse andando.",
    buscar: ["cigueñal", "ckp", "no parte"],
  },
  cmp: {
    sistema: "Sensor de posición del árbol de levas",
    causas: ["Sensor del árbol de levas dañado", "Conector o cables", "Cadena o correa de distribución estirada o saltada", "Rueda del árbol de levas dañada"],
    revisar: ["Revisar conector y cables", "Medir la señal del sensor", "Si hay otros códigos de sincronización, revisar las marcas de la distribución"],
    buscar: ["arbol de levas", "cmp", "distribucion"],
  },
  distribucion: {
    sistema: "Sincronización del cigüeñal y el árbol de levas (distribución o variador)",
    causas: ["Cadena de distribución estirada o tensor gastado", "Correa saltada un diente", "Solenoide del variador de levas (VVT) tapado o dañado", "Aceite sucio, incorrecto o nivel bajo", "Filtro del solenoide tapado"],
    revisar: ["Revisar nivel y estado del aceite", "Revisar el solenoide del variador y su filtro", "Ver en el escáner el ángulo pedido y el real del árbol de levas", "Revisar las marcas de la distribución"],
    ojo: "Si hay ruido de cadena, no seguir usando el motor: se puede saltar la distribución.",
    buscar: ["distribucion", "cadena", "correa", "variador"],
  },
  bobina: {
    sistema: "Circuito de una bobina de encendido",
    causas: ["Bobina dañada", "Conector suelto o sulfatado", "Cable cortado o en corto", "Falla en la señal desde la computadora"],
    revisar: ["Intercambiar la bobina con otro cilindro y ver si el código cambia", "Revisar alimentación y masa en el conector", "Revisar la señal de disparo con lámpara de prueba o escáner"],
    buscar: ["bobina", "encendido", "bujias"],
  },
  precalentamiento: {
    sistema: "Bujías de precalentamiento (diésel)",
    causas: ["Bujía de precalentamiento cortada", "Relé o módulo de precalentamiento", "Fusible", "Conector o cable de la bujía"],
    revisar: ["Medir la resistencia de cada bujía y compararlas", "Revisar que llegue alimentación al dar contacto", "Revisar el relé o módulo y su fusible"],
    ojo: "Con esta falla el motor cuesta que parta en frío.",
    buscar: ["precalentamiento", "no parte en frio", "diesel"],
  },
  egr: {
    sistema: "Válvula EGR (recirculación de gases)",
    causas: ["Válvula EGR con carbón", "Conductos de la EGR tapados", "Sensor de posición de la EGR", "Solenoide o manguera de vacío de control"],
    revisar: ["Desmontar y limpiar la válvula y los conductos", "Actuar la válvula con el escáner y ver si se mueve", "Revisar mangueras de vacío y conector"],
    buscar: ["egr", "carbon", "admision"],
  },
  aire_secundario: {
    sistema: "Inyección de aire secundario",
    causas: ["Bomba de aire secundario", "Válvula de retención", "Mangueras rotas", "Relé o fusible de la bomba"],
    revisar: ["Escuchar si la bomba funciona en el arranque en frío", "Revisar mangueras y válvula", "Revisar relé y fusible"],
    buscar: ["aire secundario"],
  },
  catalizador: {
    sistema: "Catalizador",
    causas: ["Catalizador agotado", "Sensor de oxígeno de atrás dañado", "Fuga de escape", "Fallas de encendido o mezcla rica que dañaron el catalizador"],
    revisar: ["Corregir primero cualquier falla de encendido o de mezcla", "Buscar fugas de escape", "Comparar la señal del sensor de adelante con la de atrás: la de atrás debe ser más estable", "Revisar el sensor de atrás antes de cambiar el catalizador"],
    buscar: ["catalizador", "escape", "oxigeno"],
  },
  evap: {
    sistema: "Sistema de vapores de combustible (EVAP)",
    causas: ["Tapa del estanque mal cerrada o gastada", "Mangueras del canister rotas", "Válvula de purga", "Válvula de ventilación", "Canister dañado"],
    revisar: ["Revisar la tapa del estanque y su goma", "Revisar mangueras del canister", "Actuar las válvulas con el escáner", "Hacer prueba de humo si se puede"],
    buscar: ["evap", "canister", "estanque"],
  },
  ventilador: {
    sistema: "Electroventilador",
    causas: ["Relé del ventilador", "Fusible", "Motor del ventilador", "Conector o cables"],
    revisar: ["Revisar fusible y relé", "Probar el motor del ventilador con alimentación directa", "Actuar el ventilador con el escáner"],
    ojo: "Si el ventilador no parte, el motor se puede recalentar.",
    buscar: ["ventilador", "refrigeracion", "recalentamiento"],
  },
  velocidad: {
    sistema: "Sensor de velocidad del vehículo",
    causas: ["Sensor de velocidad dañado", "Conector o cables", "En algunos modelos, la señal viene del ABS", "Engranaje del sensor gastado"],
    revisar: ["Ver si el velocímetro funciona", "Revisar conector y cables", "Revisar si hay códigos en el ABS"],
    buscar: ["velocidad", "velocimetro"],
  },
  ralenti: {
    sistema: "Control de ralentí",
    causas: ["Cuerpo de aceleración o válvula de ralentí sucios", "Fuga de vacío", "Válvula de ralentí dañada"],
    revisar: ["Limpiar el cuerpo de aceleración y la válvula de ralentí", "Buscar fugas de vacío", "Hacer el aprendizaje de ralentí después de limpiar"],
    buscar: ["ralenti", "acelerador", "mariposa"],
  },
  presion_aceite: {
    sistema: "Presión de aceite",
    causas: ["Nivel bajo de aceite", "Aceite incorrecto o muy usado", "Sensor o interruptor de presión", "Bomba de aceite o desgaste del motor"],
    revisar: ["Revisar el nivel y el estado del aceite", "Medir la presión real con manómetro", "Revisar el sensor y su conector"],
    ojo: "Si la presión de aceite es baja, apagar el motor: se puede fundir.",
    buscar: ["aceite", "presion de aceite", "lubricacion"],
  },
  aire_acondicionado: {
    sistema: "Aire acondicionado (sensor de presión)",
    causas: ["Carga de gas baja", "Sensor de presión dañado", "Conector o cables"],
    revisar: ["Medir presiones con manómetros", "Buscar fugas", "Revisar sensor y conector"],
    buscar: ["aire acondicionado", "gas", "compresor"],
  },
  voltaje: {
    sistema: "Carga y voltaje (batería y alternador)",
    causas: ["Batería débil", "Alternador o regulador", "Bornes sulfatados o sueltos", "Masas sueltas", "Correa del alternador"],
    revisar: ["Medir el voltaje de la batería con el motor apagado", "Medir el voltaje con el motor en marcha (cargando)", "Limpiar y apretar bornes y masas", "Revisar la correa del alternador"],
    buscar: ["bateria", "alternador", "carga", "electricidad"],
  },
  computadora: {
    sistema: "Computadora del motor",
    causas: ["Alimentación o masa de la computadora", "Voltaje bajo durante el arranque", "Humedad o sulfato en el conector", "Falla interna de la computadora"],
    revisar: ["Revisar alimentaciones, fusibles y masas de la computadora", "Revisar la batería y el voltaje al dar arranque", "Revisar el conector de la computadora", "Solo al final, pensar en reprogramar o cambiar la computadora"],
    buscar: ["computadora", "ecu", "electricidad"],
  },
  transmision: {
    sistema: "Caja automática",
    causas: ["Nivel de aceite bajo o aceite quemado", "Solenoides de cambio", "Sensores de velocidad de la caja", "Conector de la caja", "Computadora de la caja"],
    revisar: ["Revisar nivel y estado del aceite de la caja", "Leer los códigos del módulo de la caja (P0700 solo avisa que hay uno)", "Revisar el conector de la caja", "Medir los solenoides"],
    buscar: ["caja", "transmision", "automatica"],
  },
  comunicacion: {
    sistema: "Comunicación entre módulos (red CAN)",
    causas: ["Batería baja o masas sueltas", "Conector del módulo suelto o sulfatado", "Fusible del módulo", "Cables de la red en corto o cortados", "Módulo dañado"],
    revisar: ["Revisar batería y masas", "Revisar fusible y alimentación del módulo que no responde", "Con la batería desconectada, medir la resistencia entre CAN alto y CAN bajo en el conector de diagnóstico", "Desconectar módulos de a uno para encontrar el que afecta la red"],
    buscar: ["can", "comunicacion", "modulo", "electricidad"],
  },
  dpf: {
    sistema: "Filtro de partículas (diésel)",
    causas: ["Filtro saturado de hollín", "Regeneraciones interrumpidas por viajes cortos", "Sensor de presión diferencial o sus mangueras", "Exceso de hollín por inyectores o EGR"],
    revisar: ["Revisar el sensor de presión diferencial y sus mangueras", "Ver en el escáner la carga de hollín", "Hacer una regeneración forzada con el escáner si corresponde", "Revisar inyectores y EGR si se llena seguido"],
    buscar: ["dpf", "filtro de particulas", "diesel", "regeneracion"],
  },
  multiple: {
    sistema: "Aletas del múltiple de admisión",
    causas: ["Aletas pegadas por carbón", "Actuador de las aletas", "Sensor de posición de las aletas", "Varilla de mando suelta"],
    revisar: ["Revisar que las aletas se muevan libres", "Actuarlas con el escáner", "Revisar conector y varillas"],
    buscar: ["multiple", "admision", "carbon"],
  },
} satisfies Record<string, Familia>;

export type IdFamilia = keyof typeof FAMILIAS;

/** Código → [qué significa, familia]. */
const CODIGOS = new Map<string, [string, IdFamilia]>();
const agregar = (codigo: string, titulo: string, familia: IdFamilia) => CODIGOS.set(codigo, [titulo, familia]);
/** Los números de los códigos son decimales: P0210 es el cilindro 10. */
const num = (n: number) => String(n).padStart(4, "0");

/** Sensores con su serie: circuito, rango, bajo, alto, intermitente. */
function serieSensor(inicio: number, nombre: string, familia: IdFamilia) {
  const tipos = ["falla en el circuito", "fuera de rango o rendimiento", "señal baja", "señal alta", "señal intermitente"];
  tipos.forEach((t, i) => agregar(`P${num(inicio + i)}`, `${nombre}: ${t}`, familia));
}
serieSensor(100, "Sensor de flujo de aire (MAF)", "maf");
serieSensor(105, "Sensor de presión del múltiple (MAP) o barométrico", "map");
serieSensor(110, "Sensor de temperatura del aire de admisión", "temp_aire");
serieSensor(115, "Sensor de temperatura del motor", "temp_motor");
serieSensor(120, "Sensor de posición del acelerador A", "aceleracion");
serieSensor(190, "Sensor de presión del riel de combustible", "presion_combustible");
serieSensor(220, "Sensor de posición del acelerador B", "aceleracion");
serieSensor(325, "Sensor de detonación 1 (banco 1)", "detonacion");
serieSensor(330, "Sensor de detonación 2 (banco 2)", "detonacion");
serieSensor(335, "Sensor de posición del cigüeñal A", "ckp");
serieSensor(340, "Sensor del árbol de levas A (banco 1)", "cmp");
serieSensor(520, "Sensor o interruptor de presión de aceite", "presion_aceite");
agregar("P0524", "Presión de aceite del motor muy baja", "presion_aceite");
agregar("P0125", "El motor tarda en llegar a la temperatura para controlar la mezcla", "termostato");
agregar("P0128", "Termostato: el motor queda bajo la temperatura de trabajo", "termostato");

// Sensores de oxígeno: banco y posición.
const O2: [number, string][] = [[130, "banco 1, sensor 1"], [136, "banco 1, sensor 2"], [142, "banco 1, sensor 3"], [150, "banco 2, sensor 1"], [156, "banco 2, sensor 2"], [162, "banco 2, sensor 3"]];
for (const [inicio, donde] of O2) {
  ["falla en el circuito", "voltaje bajo", "voltaje alto", "respuesta lenta", "sin actividad"].forEach((t, i) => agregar(`P${num(inicio + i)}`, `Sensor de oxígeno (${donde}): ${t}`, "o2"));
  agregar(`P${num(inicio + 5)}`, `Calefactor del sensor de oxígeno (${donde}): falla en el circuito`, "o2_calefactor");
}
agregar("P0030", "Calefactor del sensor de oxígeno (banco 1, sensor 1): falla en el control", "o2_calefactor");
agregar("P0031", "Calefactor del sensor de oxígeno (banco 1, sensor 1): circuito bajo", "o2_calefactor");
agregar("P0032", "Calefactor del sensor de oxígeno (banco 1, sensor 1): circuito alto", "o2_calefactor");
agregar("P0036", "Calefactor del sensor de oxígeno (banco 1, sensor 2): falla en el control", "o2_calefactor");
agregar("P0037", "Calefactor del sensor de oxígeno (banco 1, sensor 2): circuito bajo", "o2_calefactor");
agregar("P0038", "Calefactor del sensor de oxígeno (banco 1, sensor 2): circuito alto", "o2_calefactor");
agregar("P2195", "Sensor de oxígeno (banco 1, sensor 1): señal pegada en pobre", "o2");
agregar("P2196", "Sensor de oxígeno (banco 1, sensor 1): señal pegada en rico", "o2");
agregar("P2270", "Sensor de oxígeno (banco 1, sensor 2): señal pegada en pobre", "o2");
agregar("P2271", "Sensor de oxígeno (banco 1, sensor 2): señal pegada en rico", "o2");
agregar("P2A00", "Sensor de oxígeno (banco 1, sensor 1): fuera de rango o rendimiento", "o2");

agregar("P0171", "Mezcla demasiado pobre (banco 1)", "pobre");
agregar("P0174", "Mezcla demasiado pobre (banco 2)", "pobre");
agregar("P2187", "Mezcla demasiado pobre en ralentí (banco 1)", "pobre");
agregar("P2177", "Mezcla demasiado pobre fuera de ralentí (banco 1)", "pobre");
agregar("P2096", "Corrección después del catalizador: demasiado pobre (banco 1)", "pobre");
agregar("P0172", "Mezcla demasiado rica (banco 1)", "rico");
agregar("P0175", "Mezcla demasiado rica (banco 2)", "rico");
agregar("P2188", "Mezcla demasiado rica en ralentí (banco 1)", "rico");
agregar("P2097", "Corrección después del catalizador: demasiado rica (banco 1)", "rico");

agregar("P0087", "Presión del riel de combustible muy baja", "presion_combustible");
agregar("P0088", "Presión del riel de combustible muy alta", "presion_combustible");
agregar("P0089", "Regulador de presión de combustible: rendimiento", "presion_combustible");
agregar("P0093", "Fuga grande en el sistema de combustible", "presion_combustible");
agregar("P0230", "Circuito de la bomba de combustible", "presion_combustible");
for (let c = 1; c <= 12; c++) agregar(`P${num(200 + c)}`, `Inyector del cilindro ${c}: falla en el circuito`, "inyector");
agregar("P0200", "Circuito de los inyectores", "inyector");
agregar("P0217", "Motor recalentado", "sobretemperatura");
agregar("P0234", "Turbo: presión de más (sobrepresión)", "turbo");
agregar("P0299", "Turbo: presión de menos (falta de presión)", "turbo");
agregar("P0045", "Solenoide de control del turbo: falla en el circuito", "turbo");
agregar("P2263", "Turbo: rendimiento del sistema de sobrealimentación", "turbo");
agregar("P2279", "Entrada de aire no medida en la admisión", "pobre");

agregar("P0300", "Fallas de encendido en varios cilindros o al azar", "falla_encendido");
for (let c = 1; c <= 12; c++) agregar(`P${num(300 + c)}`, `Falla de encendido en el cilindro ${c}`, "falla_cilindro");
for (let c = 1; c <= 12; c++) agregar(`P${num(350 + c)}`, `Bobina de encendido del cilindro ${c}: falla en el circuito`, "bobina");

agregar("P0010", "Variador del árbol de levas de admisión (banco 1): falla en el circuito", "distribucion");
agregar("P0011", "Árbol de levas de admisión (banco 1): demasiado adelantado", "distribucion");
agregar("P0012", "Árbol de levas de admisión (banco 1): demasiado atrasado", "distribucion");
agregar("P0013", "Variador del árbol de levas de escape (banco 1): falla en el circuito", "distribucion");
agregar("P0014", "Árbol de levas de escape (banco 1): demasiado adelantado", "distribucion");
agregar("P0016", "Cigüeñal y árbol de levas no coinciden (banco 1, sensor A)", "distribucion");
agregar("P0017", "Cigüeñal y árbol de levas no coinciden (banco 1, sensor B)", "distribucion");

agregar("P0380", "Bujías de precalentamiento: falla en el circuito", "precalentamiento");
agregar("P0670", "Módulo de bujías de precalentamiento: falla en el circuito", "precalentamiento");
for (let c = 1; c <= 8; c++) agregar(`P${num(670 + c)}`, `Bujía de precalentamiento del cilindro ${c}: falla en el circuito`, "precalentamiento");

agregar("P0400", "EGR: falla en el flujo", "egr");
agregar("P0401", "EGR: flujo insuficiente", "egr");
agregar("P0402", "EGR: flujo excesivo", "egr");
agregar("P0403", "EGR: falla en el circuito de control", "egr");
agregar("P0404", "EGR: fuera de rango o rendimiento", "egr");
agregar("P0405", "Sensor de posición de la EGR: señal baja", "egr");
agregar("P0406", "Sensor de posición de la EGR: señal alta", "egr");
agregar("P2413", "EGR: rendimiento del sistema", "egr");
agregar("P0410", "Inyección de aire secundario: falla", "aire_secundario");
agregar("P0411", "Inyección de aire secundario: flujo incorrecto", "aire_secundario");
agregar("P0420", "Catalizador con eficiencia bajo lo mínimo (banco 1)", "catalizador");
agregar("P0430", "Catalizador con eficiencia bajo lo mínimo (banco 2)", "catalizador");

agregar("P0440", "Sistema de vapores (EVAP): falla", "evap");
agregar("P0441", "Sistema de vapores (EVAP): flujo de purga incorrecto", "evap");
agregar("P0442", "Sistema de vapores (EVAP): fuga pequeña", "evap");
agregar("P0443", "Válvula de purga del canister: falla en el circuito", "evap");
agregar("P0446", "Válvula de ventilación del canister: falla en el circuito", "evap");
agregar("P0455", "Sistema de vapores (EVAP): fuga grande", "evap");
agregar("P0456", "Sistema de vapores (EVAP): fuga muy pequeña", "evap");
agregar("P0457", "Sistema de vapores (EVAP): fuga, tapa del estanque suelta o sin tapa", "evap");

agregar("P0480", "Electroventilador 1: falla en el circuito de control", "ventilador");
agregar("P0481", "Electroventilador 2: falla en el circuito de control", "ventilador");
agregar("P0500", "Sensor de velocidad del vehículo", "velocidad");
agregar("P0505", "Control de ralentí: falla", "ralenti");
agregar("P0506", "Ralentí más bajo de lo esperado", "ralenti");
agregar("P0507", "Ralentí más alto de lo esperado", "ralenti");
agregar("P0530", "Sensor de presión del aire acondicionado: falla en el circuito", "aire_acondicionado");
agregar("P0560", "Voltaje del sistema: falla", "voltaje");
agregar("P0562", "Voltaje del sistema bajo", "voltaje");
agregar("P0563", "Voltaje del sistema alto", "voltaje");
agregar("P0620", "Alternador: falla en el circuito de control", "voltaje");
agregar("P0622", "Alternador: falla en el circuito del campo", "voltaje");
agregar("P0600", "Computadora: falla en la comunicación interna", "computadora");
agregar("P0601", "Computadora: error en la memoria", "computadora");
agregar("P0603", "Computadora: error en la memoria de adaptación", "computadora");
agregar("P0604", "Computadora: error en la memoria RAM", "computadora");
agregar("P0605", "Computadora: error en la memoria ROM", "computadora");
agregar("P0606", "Computadora: falla del procesador", "computadora");

agregar("P0700", "Caja automática: hay una falla guardada en el módulo de la caja", "transmision");
agregar("P0705", "Sensor de posición de la palanca de cambios: falla en el circuito", "transmision");
agregar("P0715", "Sensor de velocidad de entrada de la caja: falla en el circuito", "transmision");
agregar("P0720", "Sensor de velocidad de salida de la caja: falla en el circuito", "transmision");
agregar("P0730", "Caja automática: relación de cambio incorrecta", "transmision");
agregar("P0740", "Embrague del convertidor de torque: falla en el circuito", "transmision");
agregar("P0741", "Embrague del convertidor de torque: no engancha", "transmision");
agregar("P0750", "Solenoide de cambio A: falla", "transmision");
agregar("P0755", "Solenoide de cambio B: falla", "transmision");
agregar("P0760", "Solenoide de cambio C: falla", "transmision");
agregar("P0765", "Solenoide de cambio D: falla", "transmision");

agregar("P2101", "Motor del acelerador electrónico: fuera de rango o rendimiento", "aceleracion");
agregar("P2111", "Acelerador electrónico pegado abierto", "aceleracion");
agregar("P2112", "Acelerador electrónico pegado cerrado", "aceleracion");
agregar("P2119", "Cuerpo de aceleración electrónico: fuera de rango o rendimiento", "aceleracion");
agregar("P2135", "Sensores de posición del acelerador A y B no coinciden", "aceleracion");
agregar("P2138", "Sensores del pedal del acelerador D y E no coinciden", "aceleracion");
agregar("P2002", "Filtro de partículas: eficiencia bajo lo mínimo (banco 1)", "dpf");
agregar("P2463", "Filtro de partículas: demasiado hollín acumulado", "dpf");
agregar("P2004", "Aletas del múltiple de admisión pegadas abiertas (banco 1)", "multiple");
agregar("P2008", "Aletas del múltiple de admisión: circuito abierto (banco 1)", "multiple");
agregar("P2015", "Sensor de posición de las aletas del múltiple: fuera de rango (banco 1)", "multiple");

agregar("U0001", "Red CAN de alta velocidad: falla de comunicación", "comunicacion");
agregar("U0100", "Sin comunicación con la computadora del motor", "comunicacion");
agregar("U0101", "Sin comunicación con el módulo de la caja", "comunicacion");
agregar("U0121", "Sin comunicación con el módulo del ABS", "comunicacion");
agregar("U0140", "Sin comunicación con el módulo de carrocería", "comunicacion");
agregar("U0155", "Sin comunicación con el tablero de instrumentos", "comunicacion");

// --- Leer y explicar ---

const PALABRAS_NUMERO: Record<string, string> = { cero: "0", uno: "1", una: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9" };

/** Encuentra los códigos escritos o dictados: «P0301», «p 0 3 0 1», «pe cero tres cero uno». */
export function leerCodigos(texto: string): string[] {
  const norma = normalizar(texto)
    .replace(/\b(?:cero|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g, (p) => PALABRAS_NUMERO[p])
    .replace(/\b(?:pe)\b/g, "p")
    .replace(/\b(?:be)\b/g, "b")
    .replace(/\b(?:ce|se)\b(?=\s*[0-3](?:\s*[0-9a-f]){3}\b)/g, "c");
  const hallados: string[] = [];
  for (const m of norma.matchAll(/\b([pbcu])\s*-?\s*([0-3])\s*([0-9a-f])\s*([0-9a-f])\s*([0-9a-f])(?![0-9a-z])/g)) {
    const codigo = `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}`.toUpperCase();
    if (!hallados.includes(codigo)) hallados.push(codigo);
  }
  return hallados;
}

/** P0, P2, P34–P39, U0, U3, B0, B3, C0 y C3 son del estándar. Los demás los define cada marca. */
export function esGenerico(codigo: string): boolean {
  const [letra, a, b] = codigo;
  if (letra === "P") return a === "0" || a === "2" || (a === "3" && b >= "4");
  return a === "0" || a === "3";
}

const SISTEMA_LETRA: Record<string, string> = { P: "motor o caja", B: "carrocería (airbag, cierres, luces, climatización)", C: "chasis (ABS, control de tracción, dirección, suspensión)", U: "comunicación entre módulos" };
/** Para los códigos P0 que no están en la lista, el sistema según el tercer dígito. */
const SISTEMA_P0: Record<string, string> = {
  "0": "aire, combustible y emisiones", "1": "aire y combustible", "2": "aire y combustible (inyectores)", "3": "encendido y fallas de encendido", "4": "control de emisiones",
  "5": "velocidad, ralentí y entradas", "6": "computadora y salidas", "7": "caja de cambios", "8": "caja de cambios", "9": "caja de cambios", A: "sistema híbrido",
};

export interface InfoCodigo {
  codigo: string;
  generico: boolean;
  /** null si no está en la lista. */
  titulo: string | null;
  sistema: string;
  familia: Familia | null;
}

export function explicarCodigo(codigo: string): InfoCodigo {
  const c = codigo.toUpperCase();
  const generico = esGenerico(c);
  const hallado = CODIGOS.get(c);
  if (hallado) {
    const familia = FAMILIAS[hallado[1]];
    return { codigo: c, generico, titulo: hallado[0], sistema: familia.sistema, familia };
  }
  const sistema = c[0] === "P" && c[1] === "0" ? SISTEMA_P0[c[2]] ?? SISTEMA_LETRA.P : SISTEMA_LETRA[c[0]] ?? "otro";
  return { codigo: c, generico, titulo: null, sistema, familia: null };
}

export const cuantosCodigos = () => CODIGOS.size;

/** Busca por código o por palabras del significado: «P0301», «oxígeno», «cilindro 3». */
export function buscarCodigos(texto: string): InfoCodigo[] {
  const codigos = leerCodigos(texto);
  if (codigos.length) return codigos.map(explicarCodigo);
  const palabras = normalizar(texto).split(/\s+/).filter((p) => p.length >= 2 || /^\d$/.test(p));
  if (!palabras.length) return [];
  const prefijo = /^[pbcu][0-3][0-9a-f]{0,3}$/i.test(texto.trim()) ? texto.trim().toUpperCase() : null;
  return [...CODIGOS.keys()]
    .filter((c) => {
      if (prefijo) return c.startsWith(prefijo);
      const [titulo, familia] = CODIGOS.get(c)!;
      const del = normalizar(`${titulo} ${FAMILIAS[familia].sistema}`).split(/[^a-z0-9]+/);
      // Los números se comparan completos: «cilindro 3» no es «cilindro 12».
      return palabras.every((p) => del.some((d) => (/^\d+$/.test(p) ? d === p : d.startsWith(p))));
    })
    .sort()
    .map(explicarCodigo);
}

/** Lo que dice el asistente. Corto: el detalle queda en pantalla. */
export function respuestaCodigo(info: InfoCodigo): string {
  if (!info.generico) return `${info.codigo} es un código propio de cada marca: su significado depende del fabricante. Búscalo en el manual o pregúntame «¿qué significa ${info.codigo} en Toyota?», con la marca.`;
  if (!info.familia || !info.titulo) return `${info.codigo} es un código genérico de ${info.sistema}, pero no lo tengo en mi lista. Revisa el detalle con el escáner.`;
  const causas = info.familia.causas.slice(0, 3).map((c) => c.charAt(0).toLowerCase() + c.slice(1)).join("; ");
  return `${info.codigo}: ${info.titulo}. Lo más común: ${causas}. Primero: ${info.familia.revisar[0].charAt(0).toLowerCase()}${info.familia.revisar[0].slice(1)}.${info.familia.ojo ? ` Ojo: ${info.familia.ojo.charAt(0).toLowerCase()}${info.familia.ojo.slice(1)}` : ""}`;
}

const QUITAR_CODIGO = /\b([pbcu])\s*-?\s*([0-3])\s*([0-9a-f])\s*([0-9a-f])\s*([0-9a-f])(?![0-9a-z])/g;
const RELLENO = /\b(?:oye|el|la|los|las|un|una|de|del|y|e|o|que|es|son|significa|significan|quiere|quieren|decir|codigo|codigos|falla|fallas|error|dtc|obd|obd2|escaner|me|marca|marco|salio|aparece|dime|explica|explicame|busca|buscar|abre|abrir|ver|muestrame|por|favor|tengo|tiene|hay)\b/g;
const PREGUNTA = /^(?:que (?:significa|es|quiere decir)|explica|explicame|busca|buscar|abre|abrir|muestrame|dime|ver)\b/;

/**
 * Los códigos por los que se pregunta. Vacío si solo se nombran dentro de algo que se cuenta,
 * como «le salió P0301 y cambié la bobina»: eso es una nota.
 * Un código de marca con más palabras («¿qué significa P1234 en Toyota?») se deja al asistente de siempre.
 */
export function codigosPedidos(texto: string): string[] {
  const codigos = leerCodigos(texto);
  if (!codigos.length) return [];
  const norma = normalizar(texto)
    .replace(/\b(?:cero|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g, (p) => PALABRAS_NUMERO[p])
    .replace(/\b(?:pe|be|ce|se)\b(?=\s*[0-3](?:\s*[0-9a-f]){3}\b)/g, (p) => p[0])
    .replace(/[¿?¡!.,;:"«»]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const resto = norma.replace(QUITAR_CODIGO, " ").replace(RELLENO, " ").replace(/\s+/g, " ").trim();
  if (!resto) return codigos;
  const pregunta = PREGUNTA.test(norma) || /\?\s*$/.test(texto.trim());
  if (!pregunta) return [];
  return codigos.every(esGenerico) ? codigos : [];
}
