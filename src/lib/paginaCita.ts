import { enlaceGoogle, fechaChile, type CitaPublica } from "./citaCliente";

/*
 * La página que abre el cliente desde el WhatsApp: ve su cita, confirma si viene y la agrega a su calendario.
 * Es HTML simple, sin la app, para que cargue rápido en cualquier celular.
 * Las respuestas van con un formulario (POST): la vista previa de WhatsApp abre el enlace y no debe responder por el cliente.
 */

export const html = (t: string) => t.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const soloNumero = (t: string) => t.replace(/[^\d+]/g, "");

const ESTILO = `
:root{color-scheme:light;--marino:#00165c;--azul:#0f4be0;--azul-claro:#e9f0ff;--verde:#0b7a43;--verde-fuerte:#0f8a44;--verde-claro:#e4f6eb;--ambar:#8a4b00;--ambar-claro:#fff1d6;--linea:#dde4f0;--suave:#414c66}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(900px 380px at 70% -10%,#e3ebff 0%,transparent 60%) no-repeat,#f2f5fb;color:#0a1020;font:1.1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:30rem;margin:0 auto;padding:1.4rem 1rem 2.5rem;display:grid;gap:1rem}
.taller{margin:0;color:var(--azul);font-size:.95rem;font-weight:700;letter-spacing:.02em;text-transform:uppercase}
h1{margin:0;color:var(--marino);font-size:1.6rem;line-height:1.2}
.tarjeta{display:grid;gap:.9rem;padding:1.1rem;border:1px solid var(--linea);border-radius:18px;background:#fff;box-shadow:0 4px 10px rgb(16 24 64/6%),0 12px 28px rgb(16 24 64/8%)}
.cuando{display:flex;align-items:center;gap:.9rem}
.cuando .icono{display:grid;place-items:center;flex:none;width:3.2rem;height:3.2rem;border-radius:14px;background:var(--azul-claro);font-size:1.6rem}
.cuando strong{display:block;color:var(--marino);font-size:1.3rem;line-height:1.25}
.dato{display:flex;gap:.6rem;margin:0;color:var(--suave)}
.pregunta{margin:0;font-weight:700;font-size:1.15rem;text-align:center}
.botones{display:grid;gap:.6rem}
form{margin:0}
.boton{display:flex;align-items:center;justify-content:center;gap:.5rem;width:100%;min-height:3.5rem;padding:.6rem 1rem;border:2px solid transparent;border-radius:14px;background:var(--azul);color:#fff;font:inherit;font-weight:700;text-align:center;text-decoration:none;cursor:pointer}
.boton.si{background:var(--verde-fuerte);box-shadow:0 6px 16px rgb(15 138 68/28%);font-size:1.2rem;min-height:3.9rem}
.boton.no{background:#fff;color:#a3261b;border-color:#f1c4bf}
.boton.claro{background:#fff;color:var(--azul);border-color:#b9c9f0}
.estado{display:flex;gap:.8rem;align-items:flex-start;padding:1rem;border-radius:14px}
.estado.si{background:var(--verde-claro);color:var(--verde)}
.estado.no{background:var(--ambar-claro);color:var(--ambar)}
.estado strong{display:block;font-size:1.15rem}
.estado span{font-size:1.6rem;line-height:1}
.enlace{border:0;background:none;padding:.4rem;color:var(--azul);font:inherit;font-size:1rem;text-decoration:underline;cursor:pointer}
.centro{text-align:center}
h2{margin:.2rem 0 0;color:var(--marino);font-size:1.05rem}
.suave{margin:0;color:var(--suave);font-size:.95rem}
`;

export function pagina(titulo: string, cuerpo: string, extra = ""): string {
  return `<!doctype html>
<html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#f2f5fb">
<title>${html(titulo)}</title>${extra}
<style>${ESTILO}</style></head><body><main>${cuerpo}</main></body></html>`;
}

/** Un botón que guarda la respuesta del cliente. */
const responder = (valor: "confirmada" | "no_viene", texto: string, clase: string) =>
  `<form method="post"><input type="hidden" name="respuesta" value="${valor}"><button class="${clase}" type="submit">${texto}</button></form>`;

/** El HTML de la cita. `ahora` permite probarla. */
/**
 * Lo que muestra WhatsApp al recibir el enlace: el título, la fecha y una imagen con la cita.
 * Sin el nombre ni el teléfono del cliente.
 */
export function vistaPrevia(cita: CitaPublica, origen: string): string {
  if (!origen) return "";
  const titulo = `Tu cita en ${cita.nombre_taller}`;
  const texto = `${mayuscula(fechaChile(cita.fecha))}. Toca para confirmar si vienes.`;
  const imagen = `${origen}/cita/${cita.enlace}/imagen`;
  return [
    `<meta property="og:type" content="website">`, `<meta property="og:site_name" content="${html(cita.nombre_taller)}">`,
    `<meta property="og:title" content="${html(titulo)}">`, `<meta property="og:description" content="${html(texto)}">`,
    `<meta property="og:url" content="${html(`${origen}/cita/${cita.enlace}`)}">`,
    `<meta property="og:image" content="${html(imagen)}">`, `<meta property="og:image:type" content="image/png">`,
    `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`, `<meta name="description" content="${html(texto)}">`,
  ].join("");
}

export function paginaCita(cita: CitaPublica, ahora = Date.now(), origen = ""): string {
  const taller = html(cita.nombre_taller);
  const tel = cita.telefono_taller && soloNumero(cita.telefono_taller).length >= 7 ? soloNumero(cita.telefono_taller) : "";
  const datos = [
    `<div class="cuando"><span class="icono" aria-hidden="true">📅</span><div><strong>${html(mayuscula(fechaChile(cita.fecha)))}</strong></div></div>`,
    cita.motivo && `<p class="dato"><span aria-hidden="true">🔧</span><span>${html(cita.motivo)}</span></p>`,
    cita.direccion && `<p class="dato"><span aria-hidden="true">📍</span><span>${html(cita.direccion)}</span></p>`,
  ].filter(Boolean).join("");
  const contacto = [
    tel && `<a class="boton claro" href="tel:${html(tel)}">📞 Llamar al taller</a>`,
    cita.direccion && `<a class="boton claro" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(cita.direccion)}" target="_blank" rel="noopener noreferrer">🗺️ Cómo llegar</a>`,
  ].filter(Boolean).join("");
  const titulo = `Cita en ${cita.nombre_taller}`;
  const meta = vistaPrevia(cita, origen);
  const cabecera = `<p class="taller">${taller}</p>`;

  if (cita.estado === "cancelada") return pagina(titulo, `${cabecera}<h1>Esta cita fue cancelada</h1><section class="tarjeta">${datos}</section><div class="botones">${contacto}</div>`, meta);
  if (cita.estado !== "pendiente" || Date.parse(cita.fecha) <= ahora) return pagina(titulo, `${cabecera}<h1>Esta cita ya pasó</h1><section class="tarjeta">${datos}</section><div class="botones">${contacto}</div>`, meta);

  let respuesta: string;
  if (cita.respuesta === "confirmada") {
    respuesta = `<div class="estado si" role="status"><span aria-hidden="true">✅</span><div><strong>Confirmaste que vienes</strong>¡Gracias! Te esperamos.</div></div>
<div class="centro">${responder("no_viene", "¿Ya no puedes venir? Avísanos aquí", "enlace")}</div>`;
  } else if (cita.respuesta === "no_viene") {
    respuesta = `<div class="estado no" role="status"><span aria-hidden="true">📌</span><div><strong>Avisaste que no podrás venir</strong>El taller se comunicará contigo para buscar otro día.</div></div>
<div class="centro">${responder("confirmada", "¿Al final sí puedes? Confírmalo aquí", "enlace")}</div>`;
  } else {
    respuesta = `<p class="pregunta">¿Vienes a tu cita?</p>
<div class="botones">${responder("confirmada", "✅ Sí, voy", "boton si")}${responder("no_viene", "No podré ir", "boton no")}</div>`;
  }

  return pagina(titulo, `
${cabecera}
<h1>Tu cita</h1>
<section class="tarjeta">${datos}${respuesta}</section>
${cita.respuesta === "no_viene" ? "" : `<section class="tarjeta">
  <h2>Que tu celular te lo recuerde</h2>
  <div class="botones">
    <a class="boton" href="?formato=ics">📲 Agregar a mi calendario</a>
    <a class="boton claro" href="${html(enlaceGoogle(cita))}" target="_blank" rel="noopener noreferrer">Agregar a Google Calendar</a>
  </div>
  <p class="suave">Con «Agregar a mi calendario», tu celular te avisará 1 día antes y 1 hora antes.</p>
</section>`}
${contacto ? `<div class="botones">${contacto}</div>` : ""}
<p class="suave centro">Si la cita cambia, te enviaremos un enlace nuevo.</p>`, meta);
}
