import { create } from "zustand";
import { apoyoListo, resumirConIA, useApoyo } from "./apoyo";
import { claveResumen, comprobarResumen, datosParaResumen } from "./resumen";
import { actualizar, useTaller } from "./store";

/*
 * Mantiene al día el resumen de la IA. Después de cada cambio espera unos segundos,
 * para pedir un solo resumen si se hacen varios cambios seguidos.
 */

const ESPERA_MS = 4_000;
/** Si la IA está en pausa por su límite, se vuelve a intentar. */
const REINTENTO_MS = 60_000;

/** Vehículos cuyo resumen se está escribiendo. */
export const useResumidor = create<{ escribiendo: ReadonlySet<string> }>(() => ({ escribiendo: new Set() }));

const relojes = new Map<string, ReturnType<typeof setTimeout>>();
const enCurso = new Set<string>();
/** Datos con los que la IA no dio un resumen válido. No se insiste hasta que cambien o lo pida el usuario. */
const fallidas = new Map<string, string>();

function marcar(id: string, si: boolean) {
  if (si) enCurso.add(id);
  else enCurso.delete(id);
  useResumidor.setState({ escribiendo: new Set(enCurso) });
}

export function programarResumen(vehiculoId: string, espera = ESPERA_MS) {
  clearTimeout(relojes.get(vehiculoId));
  relojes.set(vehiculoId, setTimeout(() => {
    relojes.delete(vehiculoId);
    void resumir(vehiculoId);
  }, espera));
}

/** Lo pide el usuario: vuelve a intentarlo aunque haya fallado antes. */
export function reintentarResumen(vehiculoId: string) {
  fallidas.delete(vehiculoId);
  programarResumen(vehiculoId, 0);
}

async function resumir(id: string) {
  const s = useTaller.getState();
  const vehiculo = s.vehiculos.find((v) => v.id === id);
  const peticion = datosParaResumen(id, s);
  if (!vehiculo || !peticion) return;
  const clave = claveResumen(peticion);
  if (vehiculo.resumen_clave === clave || fallidas.get(id) === clave) return;
  if (enCurso.has(id)) return programarResumen(id);
  const { disponible, activa } = useApoyo.getState();
  if (disponible === false || !activa) return;
  if (!apoyoListo("resumen")) return programarResumen(id, disponible === null ? ESPERA_MS : REINTENTO_MS);

  marcar(id, true);
  try {
    const texto = comprobarResumen(await resumirConIA(peticion, AbortSignal.timeout(25_000)), peticion);
    const ahora = useTaller.getState();
    const actual = datosParaResumen(id, ahora);
    // Si algo cambió mientras se escribía, ese resumen ya no sirve.
    if (!actual || claveResumen(actual) !== clave) programarResumen(id);
    else if (!texto) fallidas.set(id, clave);
    else if (!(await actualizar("vehiculos", id, { resumen: JSON.stringify(texto), resumen_clave: clave, resumen_en: new Date().toISOString() }))) fallidas.set(id, clave);
  } catch {
    // Queda el resumen del equipo. Se reintenta cuando la IA termine su pausa.
    programarResumen(id, REINTENTO_MS);
  } finally {
    marcar(id, false);
  }
}

/** Observa los cambios guardados y actualiza solo los vehículos afectados. Devuelve cómo dejar de observar. */
export function vigilarResumenes(): () => void {
  const dejar = useTaller.subscribe((s, antes) => {
    if (s.sesion !== "lista" || antes.sesion !== "lista") return;
    if (s.ordenes === antes.ordenes && s.trabajos === antes.trabajos && s.eventos === antes.eventos) return;
    const ordenes = new Set<string>();
    const comparar = <F extends { id: string }>(nuevas: F[], previas: F[], ordenDe: (f: F) => string) => {
      if (nuevas === previas) return;
      const a = new Map(previas.map((f) => [f.id, f]));
      const b = new Map(nuevas.map((f) => [f.id, f]));
      for (const f of nuevas) if (a.get(f.id) !== f) ordenes.add(ordenDe(f));
      for (const f of previas) if (!b.has(f.id)) ordenes.add(ordenDe(f));
    };
    comparar(s.ordenes, antes.ordenes, (o) => o.id);
    comparar(s.trabajos, antes.trabajos, (t) => t.orden_id);
    comparar(s.eventos, antes.eventos, (e) => e.orden_id);
    const vehiculos = new Set([...s.ordenes, ...antes.ordenes].filter((o) => ordenes.has(o.id)).map((o) => o.vehiculo_id));
    vehiculos.forEach((id) => programarResumen(id));
  });
  return () => {
    dejar();
    relojes.forEach((r) => clearTimeout(r));
    relojes.clear();
  };
}
