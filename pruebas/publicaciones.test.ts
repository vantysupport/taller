import { describe, expect, it } from "vitest";
import { agregarTexto } from "../src/lib/borradores";
import { cuentaDe, cuentaDeOrden } from "../src/lib/cuentas";
import { describirAlta, describirBaja, esTextoDeAdjuntos, sinAnidados, textoDeAdjuntos } from "../src/lib/historial";
import { completarDatos, quitarEnCascada } from "../src/lib/repo";
import { datosParaResumen } from "../src/lib/resumen";
import type { Datos, Evento, Foto, Pago } from "../src/lib/tipos";

const nota = (id: string, mas: Partial<Evento> = {}): Evento => ({ id, orden_id: "o", tipo: "nota", texto: id, creado_en: "2026-12-01T12:00:00.000Z", ...mas });
const foto = (id: string, mas: Partial<Foto> = {}): Foto => ({ id, orden_id: "o", ruta: id, descripcion: null, creado_en: "2026-12-01T12:00:00.000Z", ...mas });

describe("precio adicional", () => {
  const trabajos = [{ mano_obra: 30000, repuestos: 45000 }];

  it("se suma a los trabajos o al precio acordado, y no es un pago", () => {
    const extra = [nota("a", { precio: 20000 }), nota("b"), nota("c", { precio: null })];
    expect(cuentaDe({ valor: null }, trabajos, [], extra)).toMatchObject({ total: 95000, adicional: 20000, pagado: 0, saldo: 95000 });
    expect(cuentaDe({ valor: 100000 }, trabajos, [{ monto: 100000 }], extra)).toMatchObject({ total: 120000, saldo: 20000, estado: "abonado" });
    expect(cuentaDe({ valor: null }, [], [], extra)).toMatchObject({ total: 20000, estado: "pendiente" });
    // Supabase puede entregar los montos como texto.
    expect(cuentaDe({ valor: null }, [], [], [{ precio: "20000.00" as unknown as number }])).toMatchObject({ total: 20000 });
  });

  it("solo cuenta los de esa orden, incluidos los de los comentarios", () => {
    const d = {
      trabajos: [], pagos: [{ id: "p", orden_id: "otra", monto: 5000 } as Pago],
      eventos: [nota("a", { precio: 10000 }), nota("b", { padre_id: "a", precio: 5000 }), nota("c", { orden_id: "otra", precio: 99000 })],
    };
    expect(cuentaDeOrden({ id: "o", valor: null }, d)).toMatchObject({ total: 15000, pagado: 0 });
  });
});

describe("notas, comentarios y archivos", () => {
  const base = {
    perfil: {}, clientes: [{ id: "c" }], vehiculos: [{ id: "v", cliente_id: "c" }], ordenes: [{ id: "o", vehiculo_id: "v" }], trabajos: [], pagos: [], gastos: [], citas: [],
    eventos: [nota("a"), nota("a1", { padre_id: "a" }), nota("b")],
    fotos: [foto("suelta"), foto("de-a", { evento_id: "a" }), foto("de-a1", { evento_id: "a1", tipo: "video" }), foto("de-b", { evento_id: "b" })],
  } as unknown as Datos;

  it("al borrar una nota se borran sus comentarios y sus archivos, y nada más", () => {
    const sin = quitarEnCascada(base, "eventos", "a");
    expect(sin.eventos.map((e) => e.id)).toEqual(["b"]);
    expect(sin.fotos.map((f) => f.id)).toEqual(["suelta", "de-b"]);
    const sinComentario = quitarEnCascada(base, "eventos", "a1");
    expect(sinComentario.eventos.map((e) => e.id)).toEqual(["a", "b"]);
    expect(sinComentario.fotos.map((f) => f.id)).toEqual(["suelta", "de-a", "de-b"]);
  });

  it("si se borra un trabajo, sus avances, fotos y precios quedan en Historial", () => {
    const d = { ...base, trabajos: [{ id: "t", orden_id: "o" }], eventos: [nota("av", { trabajo_id: "t", precio: 5000 }), nota("com", { padre_id: "av" })], fotos: [foto("f", { evento_id: "av" })] } as unknown as Datos;
    const sin = quitarEnCascada(d, "trabajos", "t");
    expect(sin.eventos).toMatchObject([{ id: "av", trabajo_id: null, precio: 5000 }, { id: "com", padre_id: "av" }]);
    expect(sin.fotos).toHaveLength(1);
    expect(quitarEnCascada(d, "pagos", "x").eventos[0].trabajo_id).toBe("t");
    // Con la orden sí se borra todo.
    expect(quitarEnCascada(d, "ordenes", "o").eventos).toEqual([]);
  });

  it("los datos anteriores, sin estos campos, se conservan igual", () => {
    const d = completarDatos({ ...base, eventos: [nota("vieja")], fotos: [foto("vieja", { ruta: "data:image/jpeg;base64,AA" })] });
    expect(d.eventos).toMatchObject([{ id: "vieja", texto: "vieja" }]);
    expect(quitarEnCascada(d, "pagos", "x").fotos).toMatchObject([{ ruta: "data:image/jpeg;base64,AA" }]);
  });

  it("un comentario va dentro de su nota, o solo si la nota no está en la lista", () => {
    expect(sinAnidados(base.eventos).map((e) => e.id)).toEqual(["a", "b"]);
    expect(sinAnidados([base.eventos[1]]).map((e) => e.id)).toEqual(["a1"]);
  });

  it("describe una nota sin texto, y ese texto no va al resumen de la IA", () => {
    const f = { tipo: "foto" as const };
    const v = { tipo: "video" as const };
    const casos: [{ tipo?: "foto" | "video" }[], string][] = [[[f], "1 foto"], [[{}, f], "2 fotos"], [[v], "1 video"], [[f, v, v], "1 foto y 2 videos"], [[], "Precio adicional"]];
    for (const [lista, texto] of casos) {
      expect(textoDeAdjuntos(lista)).toBe(texto);
      expect(esTextoDeAdjuntos(texto)).toBe(true);
    }
    expect(esTextoDeAdjuntos("2 fotos del motor")).toBe(false);
    const ordenes = [{ id: "o", vehiculo_id: "v", numero: 1, estado: "recibido", creado_en: "2026-12-01T12:00:00.000Z", diagnostico: null }];
    const peticion = datosParaResumen("v", { ...base, ordenes, eventos: [nota("x", { texto: "2 fotos" }), nota("y", { texto: "Quedó sin ruido", precio: 5000 })] } as unknown as Datos);
    expect(peticion?.actual?.notas).toHaveLength(1);
    expect(JSON.stringify(peticion)).not.toContain("5000");
  });

  it("las fotos de una nota no agregan otro registro al historial", () => {
    expect(describirAlta("fotos", [foto("x", { evento_id: "a" })])).toBeNull();
    expect(describirAlta("fotos", [foto("x")])).toBe("Foto agregada");
    expect(describirBaja("fotos", foto("x", { tipo: "video" }))).toBe("Video eliminado");
  });

  it("lo dictado se agrega después de lo escrito", () => {
    expect(agregarTexto("", "Hola")).toBe("Hola");
    expect(agregarTexto("Cambié el foco", "Quedó bien")).toBe("Cambié el foco. Quedó bien");
    expect(agregarTexto("Cambié el foco. ", "Quedó bien")).toBe("Cambié el foco. Quedó bien");
  });
});
