import { create } from "zustand";

/** El asistente se puede abrir desde cualquier pantalla. */
interface Panel {
  abierto: boolean;
  /** Se pidió crear una orden conversando y el asistente todavía no empieza. */
  guiaPedida: boolean;
  /** Se pidió escuchar una frase. */
  escuchaPedida: boolean;
  /** Se está creando un ingreso con preguntas. */
  conversando: boolean;
  /** Lo que se pidió con la voz al llamar al asistente, todavía sin atender. */
  frasePedida: string;
  /** El asistente está escuchando, pensando o respondiendo. */
  ocupado: boolean;
}

export const usePanel = create<Panel>(() => ({ abierto: false, guiaPedida: false, escuchaPedida: false, conversando: false, frasePedida: "", ocupado: false }));

export const abrirAsistente = () => usePanel.setState({ abierto: true });
export const cerrarAsistente = () => usePanel.setState({ abierto: false, guiaPedida: false, escuchaPedida: false, frasePedida: "" });
export const pedirGuia = () => usePanel.setState({ abierto: true, guiaPedida: true, escuchaPedida: false });
export const pedirEscucha = () => usePanel.setState({ abierto: true, guiaPedida: false, escuchaPedida: true });
export const tomarGuia = () => usePanel.setState({ guiaPedida: false });
export const tomarEscucha = () => usePanel.setState({ escuchaPedida: false });
/** «Oye taller, ¿cuánto cobré hoy?»: se abre el asistente con el pedido. */
export const pedirFrase = (frase: string) => usePanel.setState({ abierto: true, guiaPedida: false, escuchaPedida: false, frasePedida: frase });
export const tomarFrase = () => usePanel.setState({ frasePedida: "" });
