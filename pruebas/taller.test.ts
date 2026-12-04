import { describe, expect, it } from "vitest";
import { buscar, tipoDeCliente } from "../src/lib/busqueda";
import { cuentaDe, detectarCobro, detectarValor, leerMonto } from "../src/lib/cuentas";
import { datosDemo } from "../src/lib/demo";
import { describirAlta, describirCambio } from "../src/lib/historial";
import { interpretar } from "../src/lib/interprete";
import { completarDatos, quitarEnCascada } from "../src/lib/repo";
import { claveResumen, comprobarResumen, datosParaResumen, leerResumen, resumenExacto } from "../src/lib/resumen";
import { diasEntre, momentoDelDia, textoDias, tiempoDeTarea, tiempoEnTaller, tiemposAlCambiar } from "../src/lib/tiempos";
import type { Datos, Evento, Orden, Pago, Trabajo } from "../src/lib/tipos";

const T = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 1, h, m)).toISOString();

describe("tiempos", () => {
  const D = (mes: number, dia: number, h = 12, m = 0, anio = 2026) => new Date(anio, mes - 1, dia, h, m).toISOString();
  const orden = { creado_en: D(11, 28, 9), iniciado_en: D(11, 30, 18), terminado_en: D(12, 2, 9), entregado_en: null, estado: "terminado" as const };

  it("cuenta solo días, con el primero y el último", () => {
    // Lunes 30 de noviembre a miércoles 2 de diciembre, sin importar las horas.
    expect(diasEntre(D(11, 30, 18), D(12, 2, 9))).toBe(3);
    expect(diasEntre(D(11, 30, 0, 1), D(12, 2, 23, 59))).toBe(3);
    expect(diasEntre(D(12, 1, 8), D(12, 1, 20))).toBe(1);
    expect(diasEntre(D(12, 1, 23, 59), D(12, 2, 0, 1))).toBe(2);
    expect(diasEntre(D(12, 31), D(1, 1, 12, 0, 2027))).toBe(2);
    expect(diasEntre(D(12, 2), D(12, 1))).toBe(1);
    expect([1, 2, 30].map(textoDias)).toEqual(["1 día", "2 días", "30 días"]);
  });

  it("no se equivoca en ningún día del año, aunque cambie la hora", () => {
    for (let n = 0; n < 365; n++) {
      const desde = new Date(2026, 0, 1 + n, 23, 30).getTime();
      expect(diasEntre(desde, new Date(2026, 0, 2 + n, 0, 30).getTime()), String(n)).toBe(2);
      expect(diasEntre(desde, new Date(2026, 0, 8 + n, 12).getTime()), String(n)).toBe(8);
    }
  });

  it("cuenta solo, desde el ingreso hasta el término, aunque no se marque un inicio", () => {
    const ahora = Date.parse(D(12, 4, 8));
    expect(tiempoEnTaller(orden, ahora)?.dias).toBe(5);
    const recibida = { ...orden, estado: "recibido" as const, terminado_en: null };
    expect(tiempoEnTaller(recibida, ahora)).toMatchObject({ desde: orden.creado_en, hasta: null, dias: 7 });
    // Un inicio guardado antes no cambia la cuenta.
    const sinInicio = { ...recibida, iniciado_en: null };
    expect(tiempoEnTaller(sinInicio, ahora)?.dias).toBe(7);
    expect(tiempoEnTaller({ ...recibida, creado_en: new Date(ahora).toISOString() }, ahora)?.dias).toBe(1);
    expect(tiempoEnTaller({ ...orden, estado: "cancelado" }, ahora)).toBeNull();
    // Una orden antigua puede tener solo la entrega, o ninguna fecha final.
    expect(tiempoEnTaller({ ...orden, terminado_en: null, entregado_en: D(11, 29) }, ahora)?.dias).toBe(2);
    expect(tiempoEnTaller({ ...orden, terminado_en: null }, ahora)).toBeNull();
    expect(tiempoDeTarea({ iniciado_en: null, hecho_en: T(12), estado: "hecho" }, 0)).toBeNull();
    expect(tiempoDeTarea({ iniciado_en: D(12, 1), hecho_en: D(12, 2), estado: "hecho" }, 0)?.dias).toBe(2);
    expect(tiemposAlCambiar({ terminado_en: null }, "terminado", T(12))).toEqual({ terminado_en: T(12) });
  });

  it("al corregir solo el día, no queda en el futuro ni fuera de orden", () => {
    expect(momentoDelDia("2026-11-20", D(12, 1, 18, 30), null, D(12, 2))).toBe(D(11, 20, 18, 30));
    expect(momentoDelDia("2026-11-20", null, null, D(12, 2))).toBe(D(11, 20, 12));
    // Hoy a las 8:00 no puede quedar a las 18:30.
    expect(momentoDelDia("2026-12-02", D(12, 1, 18, 30), null, D(12, 2, 8))).toBe(D(12, 2, 8));
    // Si empieza y termina el mismo día, el término no queda antes del inicio.
    expect(momentoDelDia("2026-12-01", D(12, 5, 7), D(12, 1, 10), D(12, 9))).toBe(D(12, 1, 10));
  });

  it("el historial muestra solo el día del inicio y del término", () => {
    const fila = { ...orden, id: "o" } as unknown as Orden;
    expect(describirCambio("ordenes", fila, { iniciado_en: D(11, 29, 10) })).not.toMatch(/\d\d:\d\d/);
    expect(describirCambio("ordenes", fila, { iniciado_en: D(11, 30, 10) })).toBeNull();
  });

  it("se detiene en Terminado y continúa al volver a Recibido", () => {
    expect(tiemposAlCambiar({ terminado_en: T(12) }, "terminado", T(14))).toEqual({});
    expect(tiemposAlCambiar({ terminado_en: T(12) }, "recibido", T(14))).toEqual({ terminado_en: null });
    expect(tiemposAlCambiar({ terminado_en: null }, "recibido", T(14))).toEqual({});
    expect(tiemposAlCambiar({ terminado_en: T(12) }, "cancelado", T(14))).toEqual({});
  });
});

describe("cobros", () => {
  const trabajos = [{ mano_obra: 30000, repuestos: 20000 }, { mano_obra: "10000.00" as unknown as number, repuestos: 0 }];
  const pago = (monto: number) => ({ monto }) as Pago;

  it("calcula el total, lo pagado y lo que falta", () => {
    expect(cuentaDe({ valor: null }, trabajos, [])).toEqual({ adicional: 0, total: 60000, pagado: 0, saldo: 60000, estado: "pendiente" });
    expect(cuentaDe({ valor: null }, trabajos, [pago(25000)])).toMatchObject({ saldo: 35000, estado: "abonado" });
    expect(cuentaDe({ valor: 50000 }, trabajos, [pago(25000), pago(25000)])).toMatchObject({ total: 50000, saldo: 0, estado: "pagado" });
    expect(cuentaDe({ valor: 50000 }, [], [pago(60000)])).toMatchObject({ saldo: -10000, estado: "pagado" });
    expect(cuentaDe({ valor: null }, [], [pago(60000)])).toMatchObject({ estado: "sin_valor", pagado: 60000 });
    expect(cuentaDe({ valor: null }, [], [pago(0.1), pago(0.2)]).pagado).toBe(0.3);
  });

  it("lee montos escritos y rechaza los dudosos", () => {
    expect(["50.000", "$ 1.250.000", "50000", "50000,5", "0"].map(leerMonto)).toEqual([50000, 1250000, 50000, 50000.5, 0]);
    for (const t of ["", "abc", "-500", "5.00.0", "50 mil", "9999999999"]) expect(leerMonto(t), t).toBeNull();
  });

  it("entiende un pago recibido y conserva el resto de la frase", () => {
    for (const [t, monto, metodo, resto] of [
      ["Me pagó 50 mil en efectivo", 50000, "efectivo", ""],
      ["El cliente abonó $120.000 por transferencia.", 120000, "transferencia", ""],
      ["Registra un cobro de 35.500 pesos con tarjeta", 35500, "tarjeta", ""],
      ["Pagaron 20 lucas", 20000, "otro", ""],
      ["Transfirió 80 mil", 80000, "transferencia", ""],
      ["Cambié las pastillas y me pagó 50 mil en efectivo", 50000, "efectivo", "Cambié las pastillas"],
      ["Me pagó 50 mil y quedan 30 mil por cobrar", 50000, "otro", "quedan 30 mil por cobrar"],
      ["No parte en frío, me pagó 50 mil con tarjeta", 50000, "tarjeta", "No parte en frío"],
      ["Me pagó 1.200.000, falta revisar la batería", 1200000, "otro", "falta revisar la batería"],
    ] as const) expect(detectarCobro(t), t).toEqual({ monto, metodo, resto });
  });

  it("no toma como pago algo futuro, pendiente u otro número", () => {
    for (const t of [
      "No ha pagado los 50 mil", "Todavía no pagó 50 mil", "Debe pagar 50 mil", "Va a pagar 50 mil mañana", "Faltan por pagar 30 mil", "Quedó de abonar 20 mil",
      "Mañana pago 50 mil", "Falta el pago de 50 mil", "Si paga 50 mil se entrega", "Cuando pagó 50 mil se fue", "Pago 50 mil mañana", "Pagó 2 cuotas", "Cambiar pastillas a los 50 mil kilómetros", "Pagó en efectivo", "Pagó todo el lunes 5", "Tiene 45 mil km",
    ]) expect(detectarCobro(t), t).toBeNull();
  });

  it("entiende el valor acordado", () => {
    expect([detectarValor("El valor total es 150 mil"), detectarValor("Precio: 85.000 pesos."), detectarValor("el total acordado es de 1 millón")]).toEqual([150000, 85000, 1000000]);
    for (const t of ["El valor es alto", "Total de 4 neumáticos", "revisar el valor de 150 mil y la batería"]) expect(detectarValor(t), t).toBeNull();
  });
});

describe("búsqueda y tipo de cliente", () => {
  const d = datosDemo();
  d.clientes.push({ ...d.clientes[0], id: "solo", nombre: "Ana Soto", telefono: "+56 9 8765 4321" });
  const ids = (q: string, f?: Parameters<typeof buscar>[2]) => buscar(q, d, f).map((r) => r.clave);

  it("encuentra por patente, vehículo, cliente o teléfono", () => {
    for (const q of ["PBCL45", "pbcl 45", "PBCL·45", "bcl4"]) expect(ids(q), q).toEqual(["demo-v3"]);
    expect(ids("hilux")).toEqual(["demo-v3"]);
    expect(ids("Toyota 2021")).toEqual(["demo-v3"]);
    expect(ids("hilux ejemplo tres")).toEqual(["demo-v3"]);
    expect(ids("ana soto")).toEqual(["solo"]);
    expect(ids("9 8765 4321")).toEqual(["solo"]);
    expect([ids(""), ids("   "), ids("zzz")]).toEqual([[], [], []]);
  });

  it("respeta el filtro y pone primero la patente exacta", () => {
    expect([ids("hilux", "patente"), ids("PBCL45", "vehiculo"), ids("ana", "vehiculo")]).toEqual([[], [], []]);
    expect(ids("ana", "cliente")).toEqual(["solo"]);
    const otro = { ...d.vehiculos[0], id: "otro", placa: "KXRT2" };
    expect(buscar("KXRT2", { ...d, vehiculos: [...d.vehiculos, otro] }, "patente").map((r) => r.clave)).toEqual(["otro", "demo-v1"]);
  });

  it("es antiguo desde la segunda visita, o si el taller lo marca", () => {
    const orden = { cliente_id: "c", estado: "terminado" } as Orden;
    expect(tipoDeCliente({ id: "c", tipo: null }, [orden])).toBe("nuevo");
    expect(tipoDeCliente({ id: "c", tipo: null }, [orden, orden])).toBe("antiguo");
    expect(tipoDeCliente({ id: "c", tipo: null }, [orden, { ...orden, estado: "cancelado" }])).toBe("nuevo");
    expect(tipoDeCliente({ id: "c", tipo: "antiguo" }, [])).toBe("antiguo");
  });
});

describe("resumen del vehículo", () => {
  const base = datosDemo();
  const nota = (texto: string, tipo: Evento["tipo"] = "nota"): Evento => ({ id: texto, orden_id: "demo-o3", tipo, texto, creado_en: T(12) });
  const con = (cambios: Partial<Datos> = {}) => ({ ...base, ...cambios });
  const pedir = (cambios: Partial<Datos> = {}) => datosParaResumen("demo-v3", con(cambios))!;

  it("a la IA nunca le llegan el cliente, los montos, el motivo ni lo que falta", () => {
    const enviado = JSON.stringify(pedir());
    for (const no of ["Cliente de ejemplo", "900000003", "PBCL", "45000", "89000", "demo-", "Pierde fuerza", "Revisar turbo", "amortiguador"]) expect(enviado, no).not.toContain(no);
    expect(pedir()).toMatchObject({ actual: { terminados: ["Cambiar filtro de aire"] }, anteriores: [] });
  });

  it("los datos exactos separan lo hecho, lo que está en proceso y lo pendiente", () => {
    const filas = Object.fromEntries(resumenExacto("demo-v3", con({ eventos: [nota("Se limpió el intercooler")] })));
    expect(filas).toMatchObject({
      Motivo: "Pierde fuerza y suena adelante", Hecho: "Cambiar filtro de aire", "En proceso": "Cambiar amortiguador delantero izquierdo", Pendiente: "Revisar turbo",
    });
    expect(filas["Última nota"]).toContain("Se limpió el intercooler");
    expect(resumenExacto("no-existe", base)).toEqual([]);
  });

  it("separa la visita actual de las anteriores", () => {
    const otra = { ...base.ordenes[2], id: "o9", numero: 9 };
    const p = pedir({ ordenes: [...base.ordenes, otra] });
    expect([p.actual, p.anteriores.length]).toEqual([null, 1]);
    expect(Object.fromEntries(resumenExacto("demo-v3", con({ ordenes: [...base.ordenes, otra] })))).toMatchObject({ "Hecho en visitas anteriores": "Cambiar filtro de aire" });
  });

  it("queda desactualizado solo si cambia algo que redacta la IA", () => {
    const clave = claveResumen(pedir());
    expect(claveResumen(pedir())).toBe(clave);
    expect(claveResumen(pedir({ eventos: [...base.eventos, nota("Nueva nota")] }))).not.toBe(clave);
    expect(claveResumen(pedir({ trabajos: base.trabajos.map((t) => ({ ...t, estado: "hecho" as const })) }))).not.toBe(clave);
    // Un trabajo pendiente más, los cobros y los dictados no gastan cuota.
    expect(claveResumen(pedir({ trabajos: [...base.trabajos, { ...base.trabajos[0], id: "n", orden_id: "demo-o3", estado: "pendiente" }] }))).toBe(clave);
    expect(claveResumen(pedir({ eventos: [...base.eventos, nota("x", "voz"), nota("y", "cambio"), nota("z", "cobro")] }))).toBe(clave);
  });

  it("no le pide nada a la IA si no hay nada terminado ni anotado", () => {
    expect(datosParaResumen("demo-v6", base)).toBeNull();
    expect(datosParaResumen("no-existe", base)).toBeNull();
    expect(datosParaResumen("demo-v3", con({ ordenes: base.ordenes.map((o) => ({ ...o, estado: "cancelado" as const })) }))).toBeNull();
  });

  it("descarta lo que la IA inventa", () => {
    const p = pedir({ eventos: [nota("El disco derecho estaba rayado y quedó a 32 libras")] });
    const revisar = (actual: string, anteriores = "") => comprobarResumen({ actual, anteriores }, p);
    const bueno = "Se cambió el filtro de aire. El disco derecho estaba rayado y quedó a 32 libras.";
    expect(revisar(bueno)).toEqual({ actual: bueno, anteriores: "" });
    // No hay visitas anteriores: lo que diga de ellas se elimina.
    expect(revisar(bueno, "Antes se cambió el filtro de aire.")).toEqual({ actual: bueno, anteriores: "" });
    for (const malo of [
      "Se cambió el filtro de aire y costó 45.000 pesos.", "El disco se apretó a 110 Nm.", "En visitas anteriores el disco derecho estaba rayado.",
      "Se cambió el filtro de aire. Recomendamos reemplazar completamente la transmisión y el embrague.", "Todo perfecto.", "",
    ]) expect(revisar(malo), malo).toBeNull();
  });

  it("lee el resumen guardado y descarta lo que no sirve", () => {
    expect(leerResumen('{"actual":"Hola","anteriores":""}')).toEqual({ actual: "Hola", anteriores: "" });
    for (const x of [null, "", "texto antiguo", "{}", "[]"]) expect(leerResumen(x)).toBeNull();
  });
});

describe("datos guardados antes de esta versión", () => {
  it("se completan sin perder nada", () => {
    const antiguos = {
      perfil: { nombre_taller: "Mi taller" },
      clientes: [{ id: "c", nombre: "Ana" }], vehiculos: [{ id: "v", cliente_id: "c", marca: "Kia" }],
      ordenes: [{ id: "o", vehiculo_id: "v", notas: "Mi nota" }], trabajos: [{ id: "t", orden_id: "o", titulo: "Revisar" }],
      eventos: [{ id: "e1", orden_id: "o", texto: "Vehículo recibido" }, { id: "e2", orden_id: "o", texto: "Trabajo agregado: Revisar" }],
      fotos: [{ id: "f", orden_id: "o" }], ubicaciones: [{ id: "u" }],
    } as unknown as Datos;
    const d = completarDatos(antiguos);
    expect(d.clientes[0]).toEqual({ id: "c", nombre: "Ana", tipo: null, calificacion: null });
    expect(d.ordenes[0]).toMatchObject({ notas: "Mi nota", valor: null, iniciado_en: null, terminado_en: null });
    expect(d.trabajos[0]).toMatchObject({ titulo: "Revisar", iniciado_en: null, hecho_en: null });
    expect(d.eventos.map((e) => e.tipo)).toEqual(["cambio", "trabajo"]);
    expect([d.perfil.nombre_taller, d.perfil.moneda, d.fotos.length, d.pagos]).toEqual(["Mi taller", "$", 1, []]);
    expect(completarDatos(d)).toEqual(d);
  });

  it("las etapas anteriores pasan a Recibido o Terminado sin perder datos", () => {
    const ver = (estado: string, extra: Partial<Orden> = {}) => {
      const base = datosDemo();
      const d = completarDatos({ ...base, ordenes: [{ ...base.ordenes[5], ...extra, estado } as unknown as Orden] });
      expect(completarDatos(d)).toEqual(d);
      return d.ordenes[0];
    };
    expect(["recibido", "diagnostico", "aprobacion", "repuestos", "reparacion", "listo", "entregado", "cancelado"].map((e) => ver(e).estado))
      .toEqual(["recibido", "recibido", "recibido", "recibido", "recibido", "terminado", "terminado", "cancelado"]);
    expect(ver("repuestos", { notas: "Dejó la llave" }).notas).toBe("Dejó la llave\nEtapa anterior: Esperando repuestos.");
    expect(ver("reparacion", { notas: null }).notas).toBeNull();
    // Si ya se había tocado «Terminar trabajo», queda terminada. Las fechas no cambian.
    expect(ver("reparacion", { iniciado_en: T(9), terminado_en: T(12) })).toMatchObject({ estado: "terminado", iniciado_en: T(9), terminado_en: T(12) });
    expect(ver("entregado", { entregado_en: T(13) })).toMatchObject({ estado: "terminado", entregado_en: T(13), terminado_en: null });
  });

  it("al eliminar una orden también se eliminan sus cobros", () => {
    const d = datosDemo();
    expect(d.pagos.map((p) => p.orden_id)).toEqual(["demo-o1", "demo-o2"]);
    expect(quitarEnCascada(d, "ordenes", "demo-o1").pagos.map((p) => p.orden_id)).toEqual(["demo-o2"]);
    expect(quitarEnCascada(d, "pagos", "demo-p1").ordenes).toHaveLength(6);
  });
});

describe("registros y órdenes por voz", () => {
  const orden = {
    pantalla: "orden" as const, faltantes: [], taller: [],
    orden: { numero: 3, vehiculo: "Toyota Hilux", estado: "recibido", motivo: null, trabajos: [{ id: "t1", titulo: "Revisar batería", estado: "pendiente" as const, piezas: ["bateria"] }] },
  };
  const acciones = (t: string) => interpretar(t, orden).acciones;

  it("los cobros y los tiempos quedan en el historial", () => {
    const pago = { id: "p", orden_id: "o", monto: 50000, metodo: "efectivo", nota: "Abono", creado_en: T(9) } as Pago;
    expect(describirAlta("pagos", [pago])).toBe("Cobro de $50.000, efectivo (Abono)");
    expect(describirCambio("pagos", pago, { monto: 60000 })).toBe("Cobro corregido. Monto: 50.000 → 60.000");
    expect(describirCambio("ordenes", { iniciado_en: null } as Orden, { iniciado_en: T(9) })).toMatch(/^Inicio del trabajo: sin dato → /);
    expect(describirCambio("trabajos", { titulo: "X", estado: "pendiente", iniciado_en: null } as Trabajo, { estado: "en_proceso", iniciado_en: T(9) })).toBe("Trabajo «X». Estado: Pendiente → En proceso");
  });

  it("maneja el tiempo, el valor y las notas", () => {
    for (const t of ["Inicia el tiempo", "Empieza el reloj.", "ok, continúa el tiempo"]) expect(acciones(t), t).toEqual([{ tipo: "tiempo", iniciar: true }]);
    for (const t of ["Termina el tiempo", "Para el reloj", "Detén el cronómetro."]) expect(acciones(t), t).toEqual([{ tipo: "tiempo", iniciar: false }]);
    expect(acciones("El valor total es 150 mil")).toEqual([{ tipo: "valor", monto: 150000 }]);
    for (const t of ["Nota: se limpió el filtro", "Agrega una nota: se limpió el filtro", "Anota que se limpió el filtro"]) expect(acciones(t), t).toEqual([{ tipo: "nota", texto: "Se limpió el filtro" }]);
  });

  it("corrige los datos del cliente y del vehículo", () => {
    expect(acciones("El teléfono es 9 1234 5678")).toEqual([{ tipo: "corregir", datos: { telefono: "912345678" } }]);
    expect(acciones("Corrige la patente por BBCL 45.")).toEqual([{ tipo: "corregir", datos: { placa: "BBCL45" } }]);
    expect(acciones("El kilometraje es 98.000")).toEqual([{ tipo: "corregir", datos: { km: "98000" } }]);
    expect(acciones("El nombre del cliente es Ana Soto")).toEqual([{ tipo: "corregir", datos: { nombre: "Ana Soto" } }]);
    expect(acciones("Cambia el color a rojo")).toEqual([{ tipo: "corregir", datos: { color: "Rojo" } }]);
    // Un trabajo no es una corrección.
    expect(acciones("Cambiar la batería").map((a) => a.tipo)).toEqual(["agregar_trabajos"]);
  });

  it("pedir que muestre algo busca el historial o explica, pero nunca crea un trabajo", () => {
    expect(acciones("Muéstrame el alternador")).toEqual([]);
    expect(acciones("Dónde está la falla")).toEqual([]);
    expect(acciones("Muéstrame el historial de Ana Soto")).toEqual([{ tipo: "buscar", consulta: "Ana Soto" }]);
    expect(acciones("Busca el historial de BBCL 45")).toEqual([{ tipo: "buscar", consulta: "BBCL 45" }]);
  });
});
