/*
 * Fotos y videos guardados en este navegador (IndexedDB), sin costo. Solo se usa sin Supabase.
 * localStorage tiene unos 5 MB y guarda solo texto: no alcanza para videos.
 */

const BASE = "repar-mecanic-archivos";
const TIENDA = "archivos";
const PREFIJO = "local:";

let abierta: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  abierta ??= new Promise<IDBDatabase>((resolver, rechazar) => {
    const pedido = indexedDB.open(BASE, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(TIENDA);
    pedido.onsuccess = () => {
      pedido.result.onclose = () => (abierta = null);
      resolver(pedido.result);
    };
    pedido.onerror = () => rechazar(pedido.error);
  }).catch((e: unknown) => {
    abierta = null;
    throw e;
  });
  return abierta;
}

async function usar<T>(modo: IDBTransactionMode, accion: (tienda: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await abrir();
  return new Promise<T>((resolver, rechazar) => {
    const cambio = base.transaction(TIENDA, modo);
    const pedido = accion(cambio.objectStore(TIENDA));
    // Se espera a que termine todo: sin espacio, la falla puede llegar al final.
    cambio.oncomplete = () => resolver(pedido.result);
    cambio.onabort = cambio.onerror = () => rechazar(cambio.error ?? pedido.error);
  });
}

/** Cada archivo usa siempre la misma dirección, para no repetirlo en la memoria. */
const direcciones = new Map<string, string>();

export async function guardarArchivo(id: string, archivo: Blob): Promise<string> {
  // Pide al navegador que no borre los archivos si le falta espacio. Puede negarse.
  void navigator.storage?.persist?.().catch(() => false);
  try {
    await usar("readwrite", (t) => t.put(archivo, id));
  } catch (e) {
    if (e instanceof DOMException && e.name === "QuotaExceededError") throw new Error("No queda espacio para guardar el archivo. Elimina videos que ya no necesites.");
    throw new Error("Este navegador no pudo guardar el archivo.");
  }
  return PREFIJO + id;
}

/** Las fotos antiguas traen la imagen en la misma ruta. */
export async function direccionDe(ruta: string): Promise<string> {
  if (!ruta.startsWith(PREFIJO)) return ruta;
  const lista = direcciones.get(ruta);
  if (lista) return lista;
  const archivo = await usar<unknown>("readonly", (t) => t.get(ruta.slice(PREFIJO.length)));
  if (!(archivo instanceof Blob)) throw new Error("El archivo ya no está en este navegador.");
  const url = direcciones.get(ruta) ?? URL.createObjectURL(archivo);
  direcciones.set(ruta, url);
  return url;
}

export async function borrarArchivo(ruta: string): Promise<void> {
  if (!ruta.startsWith(PREFIJO)) return;
  await usar("readwrite", (t) => t.delete(ruta.slice(PREFIJO.length)));
  const url = direcciones.get(ruta);
  if (url) URL.revokeObjectURL(url);
  direcciones.delete(ruta);
}
