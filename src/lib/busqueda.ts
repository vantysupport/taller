import { normalizar, placaLimpia, soloDigitos } from "./texto";
import type { Cliente, Datos, Orden, TipoCliente, Vehiculo } from "./tipos";

/* Búsqueda de vehículos y clientes, y datos derivados de sus visitas. */

/** Lo que marcó el taller o, si no, según sus visitas: con dos o más ya es antiguo. */
export function tipoDeCliente(c: Pick<Cliente, "id" | "tipo">, ordenes: Pick<Orden, "cliente_id" | "estado">[]): TipoCliente {
  return c.tipo ?? (ordenes.filter((o) => o.cliente_id === c.id && o.estado !== "cancelado").length > 1 ? "antiguo" : "nuevo");
}

/** Recibida y sin terminar. */
export const estaActiva = (o: Pick<Orden, "estado">) => o.estado === "recibido";

/** Las órdenes del vehículo, de la más nueva a la más antigua. */
export const ordenesDe = (vehiculoId: string, ordenes: Orden[]) => ordenes.filter((o) => o.vehiculo_id === vehiculoId).sort((a, b) => b.numero - a.numero);

/** La orden recibida que sigue sin terminar. */
export const ordenActiva = (vehiculoId: string, ordenes: Orden[]) => ordenesDe(vehiculoId, ordenes).find(estaActiva) ?? null;

export type Filtro = "todo" | "patente" | "vehiculo" | "cliente";

export interface Resultado {
  clave: string;
  vehiculo: Vehiculo | null;
  cliente: Cliente;
}

/** Cada palabra debe aparecer. Los resultados que empiezan con lo escrito van primero. */
export function buscar(consulta: string, d: Pick<Datos, "vehiculos" | "clientes" | "ordenes">, filtro: Filtro = "todo"): Resultado[] {
  const palabras = normalizar(consulta).split(/[^a-z0-9]+/).filter(Boolean);
  if (!palabras.length) return [];
  const placa = placaLimpia(consulta);
  const digitos = soloDigitos(consulta);
  // «9 8765 4321» es un teléfono, pero «BBCL 45» no.
  const telefono = digitos.length >= 4 && /^[\d\s+()-]+$/.test(consulta.trim()) ? digitos : "";
  const clientes = new Map(d.clientes.map((c) => [c.id, c]));
  const ultima = new Map<string, number>();
  for (const o of d.ordenes) ultima.set(o.vehiculo_id, Math.max(ultima.get(o.vehiculo_id) ?? 0, o.numero));

  const coincide = (texto: string) => {
    const norma = normalizar(texto);
    if (!palabras.every((p) => norma.includes(p))) return 0;
    return norma.startsWith(palabras[0]) ? 3 : norma.split(/\s+/).some((x) => x.startsWith(palabras[0])) ? 2 : 1;
  };
  const esSuTelefono = (c: Cliente) => (telefono && soloDigitos(c.telefono).includes(telefono) ? 4 : 0);

  const conPuntos: { r: Resultado; puntos: number; reciente: number }[] = [];
  for (const v of d.vehiculos) {
    const c = clientes.get(v.cliente_id);
    if (!c) continue;
    const suPlaca = v.placa ?? "";
    const auto = [v.marca, v.modelo, v.version, v.anio, v.color].filter(Boolean).join(" ");
    const puntosPlaca = placa.length >= 2 && suPlaca ? (suPlaca === placa ? 10 : suPlaca.startsWith(placa) ? 8 : suPlaca.includes(placa) ? 5 : 0) : 0;
    const puntos =
      filtro === "patente" ? puntosPlaca
      : filtro === "vehiculo" ? coincide(auto)
      : filtro === "cliente" ? Math.max(coincide(c.nombre), esSuTelefono(c))
      : Math.max(puntosPlaca, coincide(auto), coincide(c.nombre), esSuTelefono(c), coincide(`${auto} ${c.nombre} ${suPlaca}`) ? 1 : 0);
    if (puntos) conPuntos.push({ r: { clave: v.id, vehiculo: v, cliente: c }, puntos, reciente: ultima.get(v.id) ?? 0 });
  }
  if (filtro === "todo" || filtro === "cliente") {
    const conAuto = new Set(d.vehiculos.map((v) => v.cliente_id));
    for (const c of d.clientes) {
      const puntos = conAuto.has(c.id) ? 0 : Math.max(coincide(c.nombre), esSuTelefono(c));
      if (puntos) conPuntos.push({ r: { clave: c.id, vehiculo: null, cliente: c }, puntos, reciente: 0 });
    }
  }
  return conPuntos.sort((a, b) => b.puntos - a.puntos || b.reciente - a.reciente).map((x) => x.r);
}
