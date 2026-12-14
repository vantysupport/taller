import { MAX_TEXTO_INFORME } from "./escaner";
import { prepararFoto } from "./imagen";

/*
 * Lee un PDF en el navegador, sin enviarlo a ningún lado.
 * Si el PDF tiene texto (como el informe del ThinkDiag), se usa el texto.
 * Si es una imagen escaneada, se convierten sus primeras páginas en fotos.
 */

const MAX_PAGINAS = 30;
const PAGINAS_FOTO = 4;
/** Menos que esto es un PDF escaneado o vacío. */
const MIN_TEXTO = 40;

export interface PdfLeido {
  texto: string;
  /** Solo si el PDF no tiene texto. */
  fotos: Blob[];
  paginas: number;
}

export async function leerPdf(archivo: Blob, alAvanzar?: (pagina: number, total: number) => void): Promise<PdfLeido> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const carga = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) });
  try {
    const doc = await carga.promise;
    const total = Math.min(doc.numPages, MAX_PAGINAS);
    const paginas: string[] = [];
    for (let n = 1; n <= total; n++) {
      alAvanzar?.(n, total);
      const pagina = await doc.getPage(n);
      const contenido = await pagina.getTextContent();
      // Cada elemento con fin de línea se separa, para que las filas de la tabla no se peguen.
      paginas.push(contenido.items.map((i) => ("str" in i ? `${i.str}${i.hasEOL ? "\n" : " "}` : "")).join(""));
      pagina.cleanup();
    }
    const texto = paginas.join("\n").replace(/[^\S\n]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
    if (texto.length >= MIN_TEXTO) return { texto: texto.slice(0, MAX_TEXTO_INFORME), fotos: [], paginas: doc.numPages };

    const fotos: Blob[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, PAGINAS_FOTO); n++) {
      alAvanzar?.(n, Math.min(doc.numPages, PAGINAS_FOTO));
      const pagina = await doc.getPage(n);
      const vista = pagina.getViewport({ scale: 2 });
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.round(vista.width);
      lienzo.height = Math.round(vista.height);
      await pagina.render({ canvas: lienzo, viewport: vista }).promise;
      const png = await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/png"));
      if (png) fotos.push(await prepararFoto(png, 2000));
      pagina.cleanup();
    }
    return { texto: "", fotos, paginas: doc.numPages };
  } finally {
    await carga.destroy();
  }
}
