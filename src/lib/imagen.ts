const MAX_LADO = 1400;

/** Los formatos de video que graban los celulares, y la extensión con que se guardan. */
export const VIDEOS: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
const ESPERA_VIDEO_MS = 15_000;

/** Revisa el tamaño y que este equipo pueda mostrar el video. No lo comprime ni le quita los datos ocultos. */
export async function revisarVideo(archivo: Blob, maximoMB: number): Promise<void> {
  if (!VIDEOS[archivo.type]) throw new Error("Ese formato de video no es compatible. Usa MP4, MOV o WebM.");
  if (archivo.size > maximoMB * 1024 * 1024) throw new Error(`El video pesa más de ${maximoMB} MB. Graba uno más corto o con menor calidad.`);
  const url = URL.createObjectURL(archivo);
  const video = document.createElement("video");
  try {
    const sirve = await new Promise<boolean>((resolver) => {
      const reloj = setTimeout(() => resolver(false), ESPERA_VIDEO_MS);
      const terminar = (bien: boolean) => {
        clearTimeout(reloj);
        resolver(bien);
      };
      // Si falta el formato de la imagen, se abre solo el sonido y el ancho queda en cero.
      video.onloadedmetadata = () => terminar(video.videoWidth > 0);
      video.onerror = () => terminar(false);
      video.muted = true;
      video.preload = "metadata";
      video.src = url;
    });
    if (!sirve) throw new Error("Este equipo no puede mostrar ese video. En el iPhone, elige Ajustes > Cámara > Formatos > Más compatible, y vuelve a grabarlo.");
  } finally {
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

/**
 * Reduce la foto y la convierte a JPG. Al redibujarla se pierden los datos ocultos del archivo, como la ubicación.
 * Falla con DOMException si el archivo no es una imagen.
 */
export async function prepararFoto(archivo: Blob, maxLado = MAX_LADO): Promise<Blob> {
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, maxLado / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  lienzo.getContext("2d")!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  const jpg = await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/jpeg", 0.75));
  if (!jpg) throw new Error("No se pudo preparar la foto.");
  return jpg;
}
