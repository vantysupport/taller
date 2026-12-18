import type { AnalisisEscaner, CodigoLeido, ParametroLeido } from "./escaner";
import type { RedLeida } from "@/lib/obd";
import type { Zona } from "./zonas";
export const TIPOS_VEHICULO = [
  "sedan", "hatchback", "station", "coupe", "convertible", "suv", "todoterreno", "pickup", "minivan", "furgon", "van", "camion", "tracto", "bus",
] as const;
export type TipoVehiculo = (typeof TIPOS_VEHICULO)[number];

export const NOMBRE_TIPO: Record<TipoVehiculo, string> = {
  sedan: "Sedán",
  hatchback: "Hatchback",
  station: "Station wagon",
  coupe: "Coupé",
  convertible: "Convertible",
  suv: "SUV",
  todoterreno: "Todoterreno",
  pickup: "Camioneta pickup",
  minivan: "Minivan",
  furgon: "Furgón chico",
  van: "Furgón grande / van",
  camion: "Camión",
  tracto: "Tractocamión",
  bus: "Bus",
};

/** Las únicas etapas de una orden. «Cancelado» no es una etapa: se elige aparte, en Datos. */
export const ESTADOS = ["recibido", "terminado"] as const;
export type EstadoOrden = (typeof ESTADOS)[number] | "cancelado";

export const NOMBRE_ESTADO: Record<EstadoOrden, string> = {
  recibido: "Recibido",
  terminado: "Terminado",
  cancelado: "Cancelado",
};

export const ESTADOS_TRABAJO = ["pendiente", "en_proceso", "hecho"] as const;
export type EstadoTrabajo = (typeof ESTADOS_TRABAJO)[number];
export const NOMBRE_ESTADO_TRABAJO: Record<EstadoTrabajo, string> = {
  pendiente: "Pendiente",
  en_proceso: "En proceso",
  hecho: "Hecho",
};

export interface Perfil {
  nombre_taller: string;
  telefono: string;
  direccion: string;
  moneda: string;
  decimales: number;
  prefijo_pais: string;
}

export const PERFIL_INICIAL: Perfil = {
  nombre_taller: "repar.mecanic",
  telefono: "",
  direccion: "",
  moneda: "$",
  decimales: 0,
  prefijo_pais: "56",
};

export type TipoCliente = "nuevo" | "antiguo";
export const NOMBRE_TIPO_CLIENTE: Record<TipoCliente, string> = { nuevo: "Cliente nuevo", antiguo: "Cliente antiguo" };

/** Cómo es el cliente para el taller. Se muestra con una carita y un color. */
export type Calificacion = "bueno" | "regular" | "malo";
export const CALIFICACIONES: [Calificacion, string][] = [["bueno", "Buen cliente"], ["regular", "Cliente regular"], ["malo", "Mal cliente"]];
export const NOMBRE_CALIFICACION = Object.fromEntries(CALIFICACIONES) as Record<Calificacion, string>;

export const METODOS_PAGO = ["efectivo", "transferencia", "tarjeta", "otro"] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];
export const NOMBRE_METODO: Record<MetodoPago, string> = { efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta", otro: "Otro medio" };

/** nota: la escribió o dictó el mecánico. voz: sus palabras exactas al asistente. cambio: lo anotó la app. */
export const TIPOS_EVENTO = ["nota", "trabajo", "cobro", "voz", "cambio"] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

export interface Cliente {
  id: string;
  /** null: se calcula según sus visitas. */
  tipo: TipoCliente | null;
  /** null o sin dato: sin calificar. */
  calificacion?: Calificacion | null;
  nombre: string;
  telefono: string;
  correo: string | null;
  documento: string | null;
  notas: string | null;
  creado_en: string;
}

export interface Vehiculo {
  id: string;
  cliente_id: string;
  tipo: TipoVehiculo;
  marca: string;
  modelo: string;
  version: string | null;
  codigo_sii: string | null;
  puertas: number | null;
  anio: number | null;
  placa: string | null;
  vin: string | null;
  color: string | null;
  km: number | null;
  combustible: string | null;
  transmision: string | null;
  traccion: string | null;
  motor: string | null;
  cilindros: number | null;
  potencia: string | null;
  aceite: string | null;
  refrigerante: string | null;
  neumaticos: string | null;
  bateria: string | null;
  /** Id de la foto de una orden elegida como portada. */
  foto: string | null;
  notas: string | null;
  /** Resumen escrito por la IA. Solo vale si `resumen_clave` corresponde a los datos actuales. */
  resumen: string | null;
  resumen_clave: string | null;
  resumen_en: string | null;
  creado_en: string;
}

export interface Orden {
  id: string;
  numero: number;
  cliente_id: string;
  vehiculo_id: string;
  estado: EstadoOrden;
  motivo: string | null;
  diagnostico: string | null;
  notas: string | null;
  km_ingreso: number | null;
  nivel_combustible: number | null;
  fecha_prometida: string | null;
  /** Valor acordado. null: se suman los trabajos. */
  valor: number | null;
  /** Ya no se usa: los días se cuentan desde `creado_en`. Se conserva por los datos anteriores. */
  iniciado_en: string | null;
  terminado_en: string | null;
  entregado_en: string | null;
  creado_en: string;
}

export interface Trabajo {
  id: string;
  orden_id: string;
  titulo: string;
  detalle: string | null;
  piezas: string[];
  estado: EstadoTrabajo;
  urgente: boolean;
  mano_obra: number;
  repuestos: number;
  iniciado_en: string | null;
  /** Cuándo se terminó. Se puede corregir a mano. */
  hecho_en: string | null;
  creado_en: string;
}

export interface Evento {
  id: string;
  orden_id: string;
  tipo: TipoEvento;
  texto: string;
  /** Fecha del registro. Se puede corregir. */
  creado_en: string;
  /** Cuándo se editó a mano, para que se note. */
  editado_en?: string | null;
  /** Precio adicional. Se suma al total de la orden. No es un pago recibido. */
  precio?: number | null;
  /** Es un comentario de este registro. */
  padre_id?: string | null;
  /** Es un avance de este trabajo. También se ve en Historial. Si se borra el trabajo, el avance se conserva. */
  trabajo_id?: string | null;
}

export interface Pago {
  id: string;
  orden_id: string;
  monto: number;
  metodo: MetodoPago;
  nota: string | null;
  creado_en: string;
}

export const CATEGORIAS_GASTO = ["repuestos", "insumos", "herramientas", "arriendo", "servicios", "sueldos", "otro"] as const;
export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number];
export const NOMBRE_CATEGORIA: Record<CategoriaGasto, string> = {
  repuestos: "Repuestos", insumos: "Insumos", herramientas: "Herramientas", arriendo: "Arriendo", servicios: "Luz, agua e internet", sueldos: "Sueldos", otro: "Otro gasto",
};

/** Dinero que gastó el taller. No cambia lo que debe el cliente. */
export interface Gasto {
  id: string;
  /** La visita para la que se compró. Si se borra, el gasto se conserva sin ella. */
  orden_id: string | null;
  monto: number;
  categoria: CategoriaGasto;
  detalle: string;
  creado_en: string;
}

/** Visita programada. */
export interface Cita {
  id: string;
  /** Día y hora de la cita. */
  fecha: string;
  /** null si todavía no está registrado. Al borrar el cliente, se borran sus citas. */
  cliente_id: string | null;
  vehiculo_id: string | null;
  nombre: string;
  telefono: string;
  /** Escrito a mano, o el registrado cuando se guardó. */
  vehiculo: string;
  motivo: string;
  /** Minutos antes de la cita. null: sin aviso. */
  aviso_min: number | null;
  estado: "pendiente" | "atendida" | "cancelada";
  creado_en: string;
  /** Cuándo se cambió la fecha o el aviso. */
  editado_en: string | null;
  /** Enlace secreto con el que el cliente agrega la cita a su calendario. */
  enlace?: string;
  /** WhatsApp al cliente ya enviados u omitidos. Ver `claveRecordatorio`. */
  recordados?: string[];
  /** Lo que respondió el cliente desde su enlace. Se borra si cambia el día o la hora. */
  respuesta?: RespuestaCita | null;
  respondida_en?: string | null;
}

export type RespuestaCita = "confirmada" | "no_viene";

export interface Foto {
  id: string;
  orden_id: string;
  ruta: string;
  descripcion: string | null;
  creado_en: string;
  /** La nota o el comentario donde se publicó. Sin nota, es una foto de la visita. */
  evento_id?: string | null;
  /** Sin dato, es una foto. */
  tipo?: "foto" | "video";
}

/** Foto o video elegido, que todavía no se guarda. */
export interface Adjunto {
  id: string;
  archivo: Blob;
  tipo: "foto" | "video";
  url: string;
}

export const CATEGORIAS_GUIA = [
  "mantencion", "motor", "inyeccion", "refrigeracion", "transmision", "frenos", "suspension", "direccion", "electricidad", "aire", "carroceria", "datos", "ubicacion", "otro",
] as const;
export type CategoriaGuia = (typeof CATEGORIAS_GUIA)[number];
export const NOMBRE_CATEGORIA_GUIA: Record<CategoriaGuia, string> = {
  mantencion: "Mantención",
  motor: "Motor",
  inyeccion: "Inyección y encendido",
  refrigeracion: "Refrigeración",
  transmision: "Caja y embrague",
  frenos: "Frenos",
  suspension: "Suspensión",
  direccion: "Dirección",
  electricidad: "Electricidad",
  aire: "Aire acondicionado",
  carroceria: "Carrocería",
  datos: "Datos técnicos",
  ubicacion: "Ubicación de piezas",
  otro: "Otro",
};

/** Un dato para tener a mano: torque, capacidad, medida o código. */
export interface DatoGuia {
  nombre: string;
  valor: string;
  /** Dirección de la página de donde salió, si se guardó desde internet. */
  fuente?: string;
}

/** Un manual o diagrama en PDF. */
export interface ArchivoGuia {
  ruta: string;
  nombre: string;
}

/** Apunte del taller sobre cómo hacer un trabajo. El vehículo es opcional: sin marca, sirve para todos. */
export interface Guia {
  id: string;
  titulo: string;
  categoria: CategoriaGuia | null;
  marca: string | null;
  modelo: string | null;
  anio_desde: number | null;
  anio_hasta: number | null;
  tipo: TipoVehiculo | null;
  motor: string | null;
  /** Un paso por línea. */
  pasos: string;
  datos: DatoGuia[];
  repuestos: string | null;
  herramientas: string | null;
  tiempo_min: number | null;
  /** Rutas de las fotos. */
  fotos: string[];
  /** Manuales y diagramas en PDF. */
  archivos: ArchivoGuia[];
  /** En las ubicaciones de piezas: la zona del vehículo. */
  zona: Zona | null;
  fijada: boolean;
  creado_en: string;
  editado_en: string | null;
}

/** Lo que se leyó con el escáner y su análisis. */
export interface Escaneo {
  id: string;
  /** null si el vehículo no está registrado o se borró. */
  vehiculo_id: string | null;
  orden_id: string | null;
  marca: string | null;
  modelo: string | null;
  anio: number | null;
  km: number | null;
  /** El motor y el combustible que eligió el mecánico o que dio el VIN (para el análisis). */
  motor?: string | null;
  combustible?: string | null;
  codigos: CodigoLeido[];
  parametros: ParametroLeido[];
  analisis: AnalisisEscaner | null;
  /** La red y sus módulos, si se leyó directo con el ELM327. */
  red?: RedLeida | null;
  creado_en: string;
}

export interface Datos {
  perfil: Perfil;
  clientes: Cliente[];
  vehiculos: Vehiculo[];
  ordenes: Orden[];
  trabajos: Trabajo[];
  eventos: Evento[];
  fotos: Foto[];
  pagos: Pago[];
  gastos: Gasto[];
  citas: Cita[];
  guias: Guia[];
  escaneos: Escaneo[];
}

export const TABLAS = ["clientes", "vehiculos", "ordenes", "trabajos", "eventos", "fotos", "pagos", "gastos", "citas", "guias", "escaneos"] as const;
export type Tabla = (typeof TABLAS)[number];
export type Fila<T extends Tabla> = Datos[T][number];

export interface TrabajoNuevo {
  titulo: string;
  detalle: string | null;
  piezas: string[];
  urgente: boolean;
  /** Se contó como terminado: se guarda como hecho. Solo se usa al agregarlo a una orden. */
  hecho?: boolean;
}

/** Borrador del ingreso. Lo comparten el formulario y el asistente de voz. */
export interface Ficha {
  cliente_id: string | null;
  /** Vacío hasta que se indique. */
  cliente_tipo: TipoCliente | "";
  nombre: string;
  telefono: string;
  vehiculo_id: string | null;
  /** Vacío hasta que se conozca. */
  tipo: TipoVehiculo | "";
  marca: string;
  modelo: string;
  version: string;
  codigo_sii: string | null;
  puertas: number | null;
  anio: string;
  placa: string;
  vin: string;
  color: string;
  km: string;
  combustible: string;
  transmision: string;
  traccion: string;
  motor: string;
  cilindros: string;
  potencia: string;
  motivo: string;
  fecha_prometida: string;
  nivel_combustible: number | null;
  trabajos: TrabajoNuevo[];
}

export const FICHA_VACIA: Ficha = {
  cliente_id: null,
  cliente_tipo: "",
  nombre: "",
  telefono: "",
  vehiculo_id: null,
  tipo: "",
  marca: "",
  modelo: "",
  version: "",
  codigo_sii: null,
  puertas: null,
  anio: "",
  placa: "",
  vin: "",
  color: "",
  km: "",
  combustible: "",
  transmision: "",
  traccion: "",
  motor: "",
  cilindros: "",
  potencia: "",
  motivo: "",
  fecha_prometida: "",
  nivel_combustible: null,
  trabajos: [],
};
