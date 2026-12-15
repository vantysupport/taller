import {
  PERFIL_INICIAL,
  type Datos, type EstadoOrden, type EstadoTrabajo, type Guia, type TipoVehiculo, type Vehiculo,
} from "./tipos";

/** Datos ficticios para probar la app sin base de datos. */
export function datosDemo(): Datos {
  const datos: Datos = {
    perfil: { ...PERFIL_INICIAL },
    clientes: [], vehiculos: [], ordenes: [], trabajos: [], eventos: [], fotos: [], pagos: [], gastos: [], citas: [], guias: guiasDemo(), escaneos: [],
  };
  const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString();

  const agregar = (
    n: number,
    horas: number,
    cliente: string,
    vehiculo: Pick<Vehiculo, "marca" | "modelo" | "anio" | "placa" | "color" | "km"> & { tipo: TipoVehiculo } & Partial<Vehiculo>,
    estado: EstadoOrden,
    motivo: string,
    trabajos: [titulo: string, piezas: string[], estado: EstadoTrabajo, manoObra: number, repuestos: number, urgente?: boolean][],
    pagado = 0,
  ) => {
    const creado_en = hace(horas);
    const ids = { cliente: `demo-c${n}`, vehiculo: `demo-v${n}`, orden: `demo-o${n}` };
    datos.clientes.push({ id: ids.cliente, tipo: null, calificacion: n === 1 ? "bueno" : n === 3 ? "regular" : n === 5 ? "malo" : null, nombre: cliente, telefono: `90000000${n}`, correo: null, documento: null, notas: null, creado_en });
    datos.vehiculos.push({
      version: null, codigo_sii: null, puertas: null, vin: null, combustible: "Bencina", transmision: "Manual", traccion: null, motor: null, cilindros: 4, potencia: null,
      aceite: null, refrigerante: null, neumaticos: null, bateria: null, foto: null, notas: null, resumen: null, resumen_clave: null, resumen_en: null,
      ...vehiculo, id: ids.vehiculo, cliente_id: ids.cliente, creado_en,
    });
    datos.ordenes.push({
      id: ids.orden, numero: n, cliente_id: ids.cliente, vehiculo_id: ids.vehiculo, estado, motivo, diagnostico: null, notas: null,
      km_ingreso: vehiculo.km, nivel_combustible: 2, fecha_prometida: null, valor: null,
      iniciado_en: null,
      terminado_en: estado === "terminado" ? hace(2) : null,
      entregado_en: null, creado_en,
    });
    trabajos.forEach(([titulo, piezas, est, mano_obra, repuestos, urgente = false], i) =>
      datos.trabajos.push({ id: `demo-t${n}-${i}`, orden_id: ids.orden, titulo, detalle: null, piezas, estado: est, urgente, mano_obra, repuestos, iniciado_en: null, hecho_en: est === "hecho" ? hace(Math.max(2, horas - 4)) : null, creado_en }),
    );
    datos.eventos.push({ id: `demo-e${n}`, orden_id: ids.orden, tipo: "cambio", texto: "Vehículo recibido", creado_en });
    if (pagado) datos.pagos.push({ id: `demo-p${n}`, orden_id: ids.orden, monto: pagado, metodo: "transferencia", nota: null, creado_en: hace(1) });
  };

  agregar(1, 96, "Cliente de ejemplo Uno", { tipo: "suv", marca: "Suzuki", modelo: "Vitara", anio: 2019, placa: "KXRT21", color: "Blanco", km: 68400 }, "terminado", "Mantención de 70.000 km", [
    ["Cambiar aceite de motor", ["carter"], "hecho", 25000, 38000],
    ["Cambiar filtro de aceite", ["filtro-aceite"], "hecho", 0, 9500],
  ], 72500);
  agregar(2, 52, "Cliente de ejemplo Dos", { tipo: "sedan", marca: "Hyundai", modelo: "Accent", anio: 2016, placa: "HJWL84", color: "Gris", km: 121300 }, "terminado", "Vibra al frenar", [
    ["Cambiar pastillas de freno delanteras", ["pastillas-di", "pastillas-dd"], "hecho", 30000, 32000],
    ["Rectificar discos delanteros", ["disco-di", "disco-dd"], "hecho", 28000, 0],
  ], 40000);
  agregar(3, 27, "Cliente de ejemplo Tres", { tipo: "pickup", marca: "Toyota", modelo: "Hilux", anio: 2021, placa: "PBCL45", color: "Plata", km: 94800, combustible: "Diésel", traccion: "4x4 / AWD", motor: "2.4 L", potencia: "148 HP", puertas: 4 }, "recibido", "Pierde fuerza y suena adelante", [
    ["Cambiar amortiguador delantero izquierdo", ["amortiguador-di"], "en_proceso", 45000, 89000],
    ["Revisar turbo", ["turbo"], "pendiente", 35000, 0, true],
    ["Cambiar filtro de aire", ["filtro-aire"], "hecho", 8000, 18000],
  ]);
  agregar(4, 20, "Cliente de ejemplo Cuatro", { tipo: "hatchback", marca: "Kia", modelo: "Morning", anio: 2018, placa: "JTYZ30", color: "Rojo", km: 77200 }, "recibido", "Se calienta en el taco", [
    ["Cambiar radiador", ["radiador"], "pendiente", 55000, 95000, true],
    ["Revisar electroventilador", ["ventilador"], "pendiente", 15000, 0],
  ]);
  agregar(5, 5, "Cliente de ejemplo Cinco", { tipo: "camion", marca: "Isuzu", modelo: "NPR", anio: 2017, placa: "HXPV62", color: "Blanco", km: 248900, combustible: "Diésel", traccion: "4x2" }, "recibido", "No parte en frío", [
    ["Revisar batería", ["bateria"], "pendiente", 10000, 0],
    ["Revisar motor de partida", ["arranque"], "pendiente", 30000, 0],
  ]);
  agregar(6, 1, "Cliente de ejemplo Seis", { tipo: "van", marca: "Peugeot", modelo: "Boxer", anio: 2020, placa: "LFRS17", color: "Blanco", km: 133500, combustible: "Diésel" }, "recibido", "Ruido atrás al pasar lomos de toro", []);

  // Citas de los próximos días: una confirmada, una sin respuesta y una que avisó que no viene.
  const el = (dias: number, hora: number, minutos = 0) => {
    const f = new Date();
    f.setDate(f.getDate() + dias);
    f.setHours(hora, minutos, 0, 0);
    return f.toISOString();
  };
  const cita = (n: number, fecha: string, cliente: number | null, nombre: string, vehiculo: string, motivo: string, respuesta: "confirmada" | "no_viene" | null) =>
    datos.citas.push({
      id: `demo-cita${n}`, fecha, cliente_id: cliente ? `demo-c${cliente}` : null, vehiculo_id: cliente ? `demo-v${cliente}` : null, nombre, telefono: cliente ? "" : "900000009",
      vehiculo, motivo, aviso_min: 60, estado: "pendiente", creado_en: hace(30), editado_en: null, enlace: `demo-enlace-${n}`,
      // El aviso al agendar ya se envió; a la confirmada también el de 1 día antes.
      recordados: [`agendada|${Date.parse(fecha)}`, ...(respuesta === "confirmada" ? [`1440|${Date.parse(fecha)}`] : [])],
      respuesta, respondida_en: respuesta ? hace(2) : null,
    });
  cita(1, el(1, 10), 1, "Cliente de ejemplo Uno", "", "Mantención de 80.000 km", "confirmada");
  cita(2, el(1, 16, 30), 2, "Cliente de ejemplo Dos", "", "Revisión de frenos", null);
  cita(3, el(2, 12), null, "Cliente de ejemplo Siete", "Chevrolet Sail", "Cambio de embrague", "no_viene");
  return datos;
}

/** Guías de ejemplo: una general, una de un modelo y una de una carrocería. */
function guiasDemo(): Guia[] {
  const creado_en = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const base = { categoria: null, marca: null, modelo: null, anio_desde: null, anio_hasta: null, tipo: null, motor: null, datos: [], repuestos: null, herramientas: null, tiempo_min: null, fotos: [], archivos: [], zona: null, fijada: false, creado_en, editado_en: null };
  return [
    {
      ...base, id: "demo-g1", titulo: "Purga de frenos", categoria: "frenos", fijada: true, tiempo_min: 40,
      pasos: [
        "Revisar el nivel del depósito y completar con líquido nuevo.",
        "Empezar por la rueda más lejana al depósito: trasera derecha, trasera izquierda, delantera derecha y delantera izquierda.",
        "Poner una manguera en el purgador, con la otra punta dentro de una botella con líquido.",
        "Pisar el pedal varias veces y mantenerlo abajo. Abrir el purgador, cerrar y soltar el pedal.",
        "Repetir hasta que salga líquido limpio y sin burbujas.",
        "Ojo: no dejar que el depósito se vacíe, porque entra aire otra vez.",
        "Probar el pedal con el motor encendido antes de entregar.",
      ].join("\n"),
      datos: [{ nombre: "Líquido", valor: "El que indica la tapa del depósito (DOT 3 o DOT 4)" }],
      herramientas: "Llave de purgador, manguera transparente, botella.",
    },
    {
      ...base, id: "demo-g2", titulo: "Revisión de recalentamiento (ejemplo)", categoria: "refrigeracion", marca: "Kia", modelo: "Morning", anio_desde: 2011, anio_hasta: 2020, tiempo_min: 60,
      pasos: [
        "Con el motor frío, revisar el nivel del refrigerante y buscar fugas.",
        "Encender y esperar que llegue a temperatura: el electroventilador debe partir.",
        "Si no parte, revisar el fusible, el relé y el sensor de temperatura.",
        "Revisar que la manguera superior se caliente: si no, puede ser el termostato.",
        "Ojo: nunca abrir la tapa del radiador con el motor caliente.",
      ].join("\n"),
      datos: [{ nombre: "Dato de ejemplo", valor: "Anota aquí la capacidad y el refrigerante que usas" }],
    },
    {
      ...base, id: "demo-g3", titulo: "Cuando no parte en frío (diésel)", categoria: "inyeccion", tipo: "camion",
      pasos: [
        "Medir la batería: con menos de 12,4 V, cargarla primero.",
        "Revisar que funcionen las bujías de precalentamiento.",
        "Purgar el filtro de combustible y revisar si tiene agua.",
        "Revisar si entra aire por las mangueras de combustible.",
      ].join("\n"),
    },
    {
      ...base, id: "demo-g4", titulo: "Ubicación: Sensor de oxígeno después del catalizador", categoria: "ubicacion", marca: "Suzuki", modelo: "Vitara", zona: "bajo_escape",
      pasos: "Ejemplo: bajo el auto, en el tubo de escape justo después del catalizador. El conector está sujeto al piso del auto.",
    },
  ];
}
