import { estaActiva, ordenesDe } from "./busqueda";
import { escaparRegex, normalizar, placaLimpia } from "./texto";
import type { Cliente, Datos, Orden, Vehiculo } from "./tipos";

/* Encuentra de qué vehículo se habla cuando no hay ninguno abierto. Ante la duda, no elige: se le pregunta a la persona. */

/** Pasado este tiempo, una visita terminada ya no es a la que se refiere. */
const RECIENTE_MS = 30 * 86_400_000;

export interface Destino {
  orden: Orden;
  vehiculo: Vehiculo;
  cliente: Cliente;
  /** Lo dicho, sin el nombre ni el vehículo: «Cambié las pastillas». */
  pedido: string;
}

const palabra = (texto: string) => `(?<![a-z0-9])${escaparRegex(normalizar(texto)).replace(/\s+/g, "\\s+")}(?![a-z0-9])`;

/** El nombre completo o, si tiene más, el nombre y el primer apellido. Un nombre solo no basta: puede haber varias personas. */
function nombresDe(c: Cliente): string[] {
  const partes = c.nombre.trim().split(/\s+/);
  return partes.length < 2 ? [] : [...new Set([partes.join(" "), partes.slice(0, 2).join(" ")])];
}

const patronPlaca = (placa: string) => `(?<![a-z0-9])${[...placaLimpia(placa).toLowerCase()].join("[\\s.,·-]*")}(?![a-z0-9])`;

/** El vehículo que se nombra, por su patente o su dueño. Si puede ser más de uno, devuelve null. */
export function vehiculoNombrado(dictado: string, d: Pick<Datos, "clientes" | "vehiculos">): Vehiculo | null {
  const norma = normalizar(dictado.normalize("NFC"));
  const dice = (texto: string) => new RegExp(palabra(texto)).test(norma);
  // «BBCL 45» y «B.B.C.L.45» son la misma patente.
  let posibles = d.vehiculos.filter((v) => v.placa && new RegExp(patronPlaca(v.placa)).test(norma));
  if (!posibles.length) {
    const clientes = d.clientes.filter((c) => nombresDe(c).some(dice));
    if (clientes.length !== 1) return null;
    const suyos = d.vehiculos.filter((v) => v.cliente_id === clientes[0].id);
    // Si nombra la marca o el modelo, debe ser uno de sus vehículos.
    const otros = d.vehiculos.some((v) => dice(v.marca) || dice(v.modelo));
    posibles = otros ? suyos.filter((v) => dice(v.marca) || dice(v.modelo)) : suyos;
  }
  return posibles.length === 1 ? posibles[0] : null;
}

export function destinoDe(dictado: string, d: Pick<Datos, "clientes" | "vehiculos" | "ordenes">, ahora = Date.now()): Destino | null {
  const original = dictado.normalize("NFC");
  const norma = normalizar(original);
  const vehiculo = vehiculoNombrado(dictado, d);
  if (!vehiculo) return null;
  const cliente = d.clientes.find((c) => c.id === vehiculo.cliente_id);
  const visitas = ordenesDe(vehiculo.id, d.ordenes).filter((o) => o.estado !== "cancelado");
  const ultima = visitas[0];
  const reciente = ultima && ahora - Date.parse(ultima.terminado_en ?? ultima.entregado_en ?? ultima.creado_en) <= RECIENTE_MS;
  const orden = visitas.find(estaActiva) ?? (reciente ? ultima : undefined);
  if (!cliente || !orden) return null;

  const menciones = [
    ...(vehiculo.placa ? [patronPlaca(vehiculo.placa)] : []),
    palabra(`${vehiculo.marca} ${vehiculo.modelo}`), ...nombresDe(cliente).map(palabra), palabra(vehiculo.marca), palabra(vehiculo.modelo),
  ];
  // Se quita junto con lo que la une a la frase: «al Suzuki de Ana Soto», «en el auto patente BBCL 45».
  const union = "(?:(?:al?|del?|en|para|el|la|auto|carro|vehiculo|camion|camioneta|patente|placa|cliente|clienta)\\s+)*";
  const regla = new RegExp(`(?:^|\\s+)${union}(?:${menciones.join("|")})`);
  let pedido = original;
  for (let m = regla.exec(normalizar(pedido)); m; m = regla.exec(normalizar(pedido))) pedido = pedido.slice(0, m.index) + pedido.slice(m.index + m[0].length);
  pedido = pedido.replace(/\s+([,.;:])/g, "$1").replace(/^[\s,.;:]+/, "").replace(/\s+/g, " ").trim();
  return { orden, vehiculo, cliente, pedido: pedido.split(" ").length >= 2 ? pedido : original.trim() };
}
