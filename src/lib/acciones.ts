import type { Consulta } from "./consultas";
import type { CategoriaGasto, EstadoOrden, EstadoTrabajo, MetodoPago, TipoVehiculo, TrabajoNuevo } from "./tipos";

type Texto = string | null;

export interface DatosFicha {
  nombre: Texto;
  telefono: Texto;
  /** Pista del dictado o del modelo. La app la compara con la nómina del SII antes de usarla. */
  tipo: TipoVehiculo | null;
  /** La carrocería se dijo en el dictado. */
  tipoDicho?: boolean;
  marca: Texto;
  modelo: Texto;
  anio: Texto;
  placa: Texto;
  vin: Texto;
  color: Texto;
  km: Texto;
  combustible: Texto;
  transmision: Texto;
  motor: Texto;
  motivo: Texto;
}

/** Datos del cliente o del vehículo que se pueden corregir desde una orden. */
export type Correccion = Partial<Record<"nombre" | "telefono" | "placa" | "color" | "km" | "anio" | "vin", string>>;

/** Lo único que el asistente de voz puede hacer. No incluye borrar: eso se hace a mano. */
export type Accion =
  | { tipo: "completar_ficha"; datos: DatosFicha; trabajos: TrabajoNuevo[] }
  | { tipo: "guardar_ficha" }
  | { tipo: "agregar_trabajos"; trabajos: TrabajoNuevo[] }
  | { tipo: "estado_trabajos"; ids: string[]; estado: EstadoTrabajo }
  | { tipo: "cambiar_estado"; estado: EstadoOrden }
  | { tipo: "cobro"; monto: number; metodo: MetodoPago }
  /** Lo que gastó el taller. `orden_id` solo si es para un vehículo. */
  | { tipo: "gasto"; monto: number; detalle: string; categoria: CategoriaGasto; fecha: string | null; orden_id: string | null }
  | { tipo: "valor"; monto: number }
  | { tipo: "tiempo"; iniciar: boolean }
  | { tipo: "corregir"; datos: Correccion }
  | { tipo: "diagnostico"; texto: string }
  | { tipo: "nota"; texto: string }
  | { tipo: "buscar"; consulta: string }
  /** Lo que el taller cobró antes por un trabajo. */
  | { tipo: "precio"; consulta: string }
  /** Una pregunta sobre los datos del taller. No cambia nada. */
  | { tipo: "consulta"; consulta: Consulta };

export interface RespuestaAsistente {
  respuesta: string;
  acciones: Accion[];
  /** El modo básico no entendió bien: conviene preguntarle a la IA. */
  dudoso?: true;
  /** Se respondió con los datos de la app, así que la IA no hace falta. */
  directa?: true;
  /** La respuesta usó la IA. */
  ia?: true;
  /** Lo que falta responder con información de afuera del taller. */
  afuera?: string;
}

export interface Contexto {
  pantalla: "ficha" | "orden" | "otra";
  orden: {
    numero: number;
    vehiculo: string;
    estado: string;
    motivo?: string | null;
    trabajos: { id: string; titulo: string; estado: EstadoTrabajo; piezas: string[] }[];
  } | null;
  faltantes: string[];
  taller: { numero: number; vehiculo: string; estado: string }[];
}
