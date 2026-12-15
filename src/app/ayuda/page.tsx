"use client";

import { Mic, Printer } from "lucide-react";
import { Titulo } from "@/componentes/Piezas";
import { pedirGuia } from "@/lib/panel";
import { MAX_VIDEO_MB, modoDemo } from "@/lib/store";

const INGRESO = [
  ["En Inicio, toca «Nuevo ingreso hablando».", "La primera vez, permite el micrófono."],
  ["Di si el cliente es nuevo o antiguo.", "Si es antiguo, la app lo busca por su patente o su nombre y te pregunta si es él."],
  ["Di la patente.", "Por ejemplo: «BBCL 45». También puedes tocar «Foto» y tomar el vehículo de frente, con la patente visible. La app te preguntará, por ejemplo: «Parece un Toyota Hilux. ¿Es correcto?». Responde «sí», «no» o «No, es una Nissan Navara». Después confirma la patente. Si no la tienes, di «omitir»."],
  ["Di el nombre y el teléfono.", "Por ejemplo: «Ana Soto, 9 8765 4321»."],
  ["Di el vehículo y el kilometraje.", "Por ejemplo: «Suzuki Swift 2018» y después «45 mil»."],
  ["Cuenta la falla o lo que hay que hacer.", "Por ejemplo: «vibra al frenar». Cuando termines, di «nada más»."],
  ["Revisa y confirma.", "Si está bien, di «sí». Si no, di el cambio: «el teléfono es 9 1111 2222». Solo se guarda con tu «sí»."],
];

const FRASES: [string, string[]][] = [
  ["Agregar un trabajo", ["«Cambiar las pastillas delanteras»"]],
  ["Guardar lo que hiciste", ["«Cambié el aceite y limpié los inyectores»"]],
  ["Decir lo que falta", ["«Falta cambiar la bomba de agua»"]],
  ["Terminar la orden completa", ["«El auto está terminado»"]],
  ["Guardar una nota", ["«Nota: se limpió el filtro»"]],
  ["Anotar el dinero", ["«El valor total es 150 mil»", "«Me pagó 50 mil en efectivo»"]],
  ["Anotar un gasto tuyo", ["«Gasté 20 mil en repuestos»", "«Compré un filtro por 15 mil»", "«Pagué 300 mil de arriendo»"]],
  ["Agendar una cita", ["«Agenda a Ana Soto para mañana a las 10»", "«¿Qué citas tengo hoy?»"]],
  ["Corregir un dato", ["«El teléfono es 9 1234 5678»"]],
  ["Buscar", ["«Buscar BBCL 45»"]],
  ["Preguntar por tus datos", ["«¿Cuál fue el primer auto recibido?»", "«¿Cuál fue el último auto recibido?»", "«¿Cuánto cobré este mes?»", "«¿Quién me debe?»", "«¿Cuánto debe Ana Soto?»", "«¿Cuánto gasté en aceite?»", "«¿Cuánto gané este mes?»", "«¿Cuánto tiempo lleva el auto de Ana Soto?»"]],
  ["Preguntar por otros temas", ["«¿Qué significa el código P0420?»", "«¿Qué aceite lleva el auto de Ana Soto?»", "«Busca en internet cuánto cuesta un alternador para Swift»"]],
  ["Comparar el precio de un trabajo", ["«Compara lo que cobré por cambiar pastillas con internet»"]],
  ["Saber cuánto cobraste antes", ["«¿Cuánto cobré por cambiar pastillas en Toyota?»"]],
];

export default function Pagina() {
  return (
    <>
      <Titulo acciones={<button type="button" className="boton claro solo-pantalla" onClick={() => window.print()}><Printer size={22} /> Imprimir</button>}>Cómo se usa</Titulo>

      <section className="panel ayuda">
        <h2>Dónde está cada cosa</h2>
        <ul className="lista-ayuda">
          <li><strong>Inicio:</strong> crear un ingreso, buscar y ver las citas y lo de hoy.</li>
          <li><strong>Vehículos:</strong> los recibidos, los terminados y todos los que han venido.</li>
          <li><strong>Hablar:</strong> el micrófono principal. En el celular está abajo, al centro. En el computador, arriba del menú.</li>
          <li><strong>Historial:</strong> todo lo registrado, por día. Es solo para ver: lo nuevo se agrega en Trabajo.</li>
          <li><strong>Citas, Cobros y gastos, Precios, Clientes, Guías, Escáner y códigos, App de Android:</strong> en el computador están en el menú. En el celular, en «Más».</li>
          <li><strong>Más:</strong> también tiene todas las órdenes, esta ayuda y los ajustes.</li>
        </ul>
        <p>Al tocar un vehículo verás cuatro partes: <strong>Trabajo</strong>, <strong>Historial</strong>, <strong>Cobros</strong> y <strong>Datos</strong>. Todo lo que haces se agrega en <strong>Trabajo</strong>; en <strong>Historial</strong> solo se ve.</p>
      </section>

      <section className="panel ayuda">
        <h2>Crear un ingreso hablando</h2>
        <button type="button" className="boton grande solo-pantalla" onClick={pedirGuia}><Mic size={26} /> Probar ahora</button>
        <ol className="pasos-ayuda">
          {INGRESO.map(([paso, detalle]) => <li key={paso}><div><strong>{paso}</strong><p>{detalle}</p></div></li>)}
        </ol>
        <p className="nota">Responde cuando diga <strong>«Escuchando»</strong>. También puedes escribir o tocar una respuesta. Si lo necesitas, di <strong>«repite»</strong>, <strong>«omitir»</strong> o <strong>«cancelar»</strong>.</p>
      </section>

      <section className="panel ayuda">
        <h2>Crear un ingreso escribiendo</h2>
        <p>En Inicio, toca <strong>«Nuevo ingreso escribiendo»</strong>. Son cuatro pasos: cliente, vehículo, trabajo y revisar. Avanza con <strong>Siguiente</strong> y vuelve con <strong>Atrás</strong>. Al final, toca <strong>Guardar ingreso</strong>.</p>
      </section>

      <section className="panel ayuda">
        <h2>Agregar trabajos con fotos y avances</h2>
        <ol className="pasos-ayuda">
          <li><div><strong>En «Trabajo», toca «Agregar un trabajo».</strong><p>Escribe o dicta qué trabajo es, y elige «Por hacer» o «Ya lo hice».</p></div></li>
          <li><div><strong>Cuenta lo que se hizo y agrega fotos o videos, si quieres.</strong><p>Solo es obligatorio el nombre. Revisa la fecha y toca «Agregar trabajo».</p></div></li>
          <li><div><strong>Para seguir agregando, toca «Agregar foto o avance» en ese trabajo.</strong><p>Después el botón se llamará «Agregar más». Cada avance puede tener texto, fotos, videos, un precio adicional y comentarios.</p></div></li>
        </ol>
        <p className="nota">Los avances también aparecen en <strong>Historial</strong>, pero no se guardan ni se cobran dos veces. Si eliminas un trabajo, sus avances, fotos y precios adicionales quedan en Historial.</p>
      </section>

      <section className="panel ayuda">
        <h2>Anotar lo que se hizo</h2>
        <ol className="pasos-ayuda">
          <li><div><strong>Abre el vehículo. El cuadro para anotar está en «Trabajo».</strong><p>También puedes tocar «Anotar lo que hice hoy» en Inicio y elegir el vehículo después.</p></div></li>
          <li><div><strong>Escribe o toca «Dictar lo que se hizo».</strong><p>Puedes hacer pausas cortas.</p></div></li>
          <li><div><strong>Revisa la fecha y la hora.</strong><p>Si no las cambias, se usan las del momento en que guardas. No se aceptan fechas futuras.</p></div></li>
          <li><div><strong>Agrega fotos, videos o un precio, si quieres.</strong><p>Puedes poner hasta 10 fotos y videos. También puedes guardar solo una foto.</p></div></li>
          <li><div><strong>Revisa el texto y toca «Guardar nota».</strong><p>No se guarda hasta que tocas ese botón. Si nombraste un pago, marca la casilla para registrarlo también.</p></div></li>
          <li><div><strong>Para agregar algo después, toca «Comentar».</strong><p>El comentario queda dentro de la nota y también puede llevar fotos, videos y precio. Toca una foto para verla en grande.</p></div></li>
          <li><div><strong>Para corregir algo, usa «Cambiar fecha» o «Editar» en Trabajo.</strong><p>Si estás en Historial, toca «Ver en Trabajo» y se abrirá esa nota. Si cambias la fecha, pasará al día que elijas. Si te equivocas, toca «Deshacer» en el aviso «Fecha cambiada».</p></div></li>
        </ol>
        <p className="nota"><strong>El precio adicional</strong> se suma a lo que debe el cliente, aunque ya haya un precio acordado. No es un pago recibido: los pagos se anotan en «Cobros». No lo pongas si ese trabajo ya está incluido en otro precio.</p>
        <p>Cada video puede pesar hasta {MAX_VIDEO_MB} MB. {modoDemo ? "Las fotos y los videos se guardan solo en este navegador. Si borras sus datos de navegación, se pierden." : "Se guardan en la cuenta del taller."}</p>
      </section>

      <section className="panel ayuda">
        <h2>Qué puedes decir dentro de un vehículo</h2>
        <p>Abre un vehículo, toca <strong>Hablar</strong> y después <strong>Tocar y hablar</strong>. Se guarda enseguida. Si entendió mal, toca <strong>Deshacer</strong> en el aviso.</p>
        <p>El micrófono <strong>se apaga solo</strong> cuando dejas de hablar. También puedes tocar el botón para terminar. Si no entiende una frase completa, la guarda como nota para que no se pierda.</p>
        <p className="nota"><strong>Desde Inicio:</strong> nombra al cliente con su apellido o di la patente. Por ejemplo: «Cambié las pastillas al Suzuki de Ana Soto». Si no está claro de qué vehículo hablas, el texto queda en <strong>Anotar lo que hice</strong>. Elige el vehículo y toca <strong>Guardar nota</strong>.</p>
        <dl className="frases">
          {FRASES.map(([para, frases]) => <div key={para}><dt>{para}</dt>{frases.map((f) => <dd key={f}>{f}</dd>)}</div>)}
        </dl>
      </section>

      <section className="panel ayuda">
        <h2>Preguntar por tu taller o por otros temas</h2>
        <p><strong>Tu taller:</strong> puedes preguntar desde cualquier pantalla por vehículos, clientes, trabajos, cobros, deudas, gastos y ganancia. También puedes nombrar una fecha, como «ayer», «el mes pasado» o «en noviembre». La app busca y suma lo que está anotado, y responde en pesos chilenos.</p>
        <p><strong>Otros temas:</strong> puedes preguntar por fallas, repuestos, precios, trámites y más. Para eso, la IA debe estar disponible. La app busca en internet cuando puede y responde en pocas frases.</p>
        <ul className="lista-ayuda">
          <li><strong>«Fuente: datos de tu taller»:</strong> la respuesta sale de lo que tienes anotado.</li>
          <li><strong>«Fuente en internet»:</strong> es la página que abrió la IA. Toca el enlace para revisarla.</li>
          <li><strong>«Sin fuentes»:</strong> la IA respondió sin buscar. Puede pasar si llegó al límite, la búsqueda falló o la desactivaste en Ajustes.</li>
        </ul>
        <p className="nota"><strong>La IA y las páginas pueden equivocarse.</strong> Revisa la fuente antes de decidir. Compara las medidas, los torques y las capacidades con el manual de ese motor y versión.</p>
        <p className="nota"><strong>La ganancia</strong> es lo cobrado menos los gastos anotados. Si falta anotar un cobro o un gasto, el resultado también cambia. No calcula impuestos.</p>
      </section>

      <section className="panel ayuda">
        <h2>Agendar citas y recibir avisos</h2>
        <ol className="pasos-ayuda">
          <li><div><strong>Abre «Citas» y toca «Agendar una cita».</strong><p>En el celular, «Citas» está en «Más». También puedes decir «agenda a Ana Soto para mañana a las 10» con el botón Hablar. La app pregunta lo que falta y confirma antes de guardar.</p></div></li>
          <li><div><strong>Revisa quién viene, el día y la hora.</strong><p>Elige cuándo quieres el aviso. Si ya tienes otra cita a esa hora, la app lo muestra.</p></div></li>
          <li><div><strong>Toca «Activar avisos» y acepta el permiso.</strong><p>Hazlo una vez en cada equipo. Después toca «Probar aviso» para confirmar que aparece.</p></div></li>
          <li><div><strong>Cuando llegue el vehículo, toca «Llegó: crear ingreso».</strong><p>Revisa y completa los datos. Al guardar el ingreso, la cita queda atendida. Si no vino, cambia o cancela la cita.</p></div></li>
        </ol>
        <p className="nota"><strong>La app debe estar abierta para avisarte.</strong> Si la cierras, apagas el equipo o el celular la detiene, el aviso puede no llegar. Para no depender de la app, toca «Agregar al calendario» y abre el archivo descargado. Si cambias o cancelas la cita, cámbiala también en el calendario.</p>
      </section>

      <section className="panel ayuda">
        <h2>Recordatorios al cliente por WhatsApp</h2>
        <ol className="pasos-ayuda">
          <li><div><strong>Al guardar la cita, toca «Enviar por WhatsApp» en el aviso verde.</strong><p>Se abre WhatsApp con el mensaje listo. Toca Enviar. El mensaje trae un enlace para que el cliente agregue la cita a su calendario: así su celular le avisa solo 1 día antes y 1 hora antes.</p></div></li>
          <li><div><strong>1 día antes y 1 hora antes, la app te vuelve a avisar.</strong><p>Toca «Enviar por WhatsApp» otra vez. Si no quieres enviarlo, toca «No enviar».</p></div></li>
          <li><div><strong>En cada cita ves qué mensajes salieron.</strong><p>Si cambias la fecha, la app te pide avisar al cliente del cambio.</p></div></li>
        </ol>
        <p className="nota"><strong>WhatsApp no deja que una app envíe mensajes sola:</strong> el último toque en Enviar es tuyo. Activa los avisos del equipo para que no se te pase. El cliente necesita un teléfono guardado en la cita o en su ficha.</p>
      </section>

      <section className="panel ayuda">
        <h2>Anotar los gastos del taller</h2>
        <ol className="pasos-ayuda">
          <li><div><strong>Abre «Cobros y gastos» y toca «Anotar un gasto».</strong><p>En el celular, está en «Más». También puedes decir «gasté 20 mil en repuestos» con el botón Hablar.</p></div></li>
          <li><div><strong>Escribe cuánto gastaste y en qué.</strong><p>La app propone el tipo de gasto. Puedes cambiarlo, elegir otra fecha o indicar para qué vehículo fue.</p></div></li>
          <li><div><strong>Toca «Guardar gasto».</strong><p>Arriba verás lo cobrado, lo gastado y cuánto te queda en el mes. En «Todo» están los cobros y gastos juntos. También puedes ver cada uno por separado y lo que te deben. Para corregir o eliminar un cobro o un gasto, toca «Editar».</p></div></li>
        </ol>
        <p className="nota"><strong>Un gasto es lo que pagas tú.</strong> No cambia lo que debe el cliente ni aparece en su hoja impresa. Si también se lo vas a cobrar, pon el precio en el trabajo o en la nota.</p>
        <p>Al hablar, di el total y un gasto a la vez. Si el monto no está claro, la app te avisa y no guarda nada. Si tienes un vehículo abierto, los repuestos e insumos quedan en ese vehículo. El arriendo, los sueldos y las cuentas quedan en el taller, salvo que nombres un vehículo.</p>
      </section>

      <section className="panel ayuda">
        <h2>Guardar precios y usarlos de referencia</h2>
        <ol className="pasos-ayuda">
          <li><div><strong>En «Trabajo», toca «Poner precio».</strong><p>Si ya cobraste por el mismo trabajo, verás cuánto, en qué vehículo y cuándo. Puedes tocar «Usar este precio» o escribir otro.</p></div></li>
          <li><div><strong>Toca «Guardar precio».</strong><p>Anota aparte la mano de obra y los repuestos.</p></div></li>
          <li><div><strong>Al terminar el trabajo, toca «Ya está hecho».</strong><p>Desde ese momento queda en Precios, con su marca, modelo, año y fecha.</p></div></li>
        </ol>
        <p className="nota">Pon lo que hiciste, no la falla: en vez de «vibra al frenar», usa «cambiar pastillas delanteras». Puedes corregir el nombre en «Editar o eliminar». Sé claro: «cambiar pastillas delanteras» es distinto de «cambiar pastillas traseras». La app primero busca el mismo modelo, después la marca y luego otras. Revisa siempre la fecha.</p>
      </section>

      <section className="panel ayuda">
        <h2>Guías de reparación</h2>
        <ol className="pasos-ayuda">
          <li><div><strong>Abre «Guías» y toca «Nueva guía».</strong><p>Escribe qué trabajo es. El vehículo es opcional: viene marcado «Todos los vehículos». Solo si la guía es para una marca, un modelo o una carrocería, toca «Uno en particular».</p></div></li>
          <li><div><strong>Escribe o dicta los pasos.</strong><p>Un paso por línea. Al dictar, cada oración queda como un paso. Si una línea empieza con «Ojo:», se destaca como aviso.</p></div></li>
          <li><div><strong>Agrega datos y fotos.</strong><p>Torques, capacidades, medidas, repuestos, herramientas y el tiempo que toma. Las fotos sirven para recordar cómo va armado.</p></div></li>
        </ol>
        <p className="nota">Mientras trabajas, toca cada paso al terminarlo o usa «Leer en voz alta». En la ficha de cada vehículo aparecen las guías de su marca y modelo. Fija arriba las que más usas.</p>
        <p>También puedes preguntarle al asistente, por ejemplo: «¿cómo purgo los frenos?», «¿cuál es el torque de la pinza?» o «abre la guía de embrague». Responde con lo que escribiste en tus guías y la abre en pantalla. Si no tienes una guía de eso, responde como siempre.</p>
      </section>

      <section className="panel ayuda">
        <h2>Datos técnicos de internet</h2>
        <p>Pregúntale al asistente un torque, una capacidad o una medida, por ejemplo «busca en internet el torque de los pernos de rueda de la Toyota Hilux 2021». Si la respuesta trae su fuente, aparece el botón «Guardar este dato».</p>
        <p>Revisa el dato con la página de la fuente, corrige lo que haga falta y toca «Guardar dato». Queda en Guías, en la ficha «Datos técnicos» de ese vehículo, con el enlace a la página. La próxima vez que preguntes, el asistente te responde desde tu ficha, sin buscar en internet.</p>
        <p className="nota">El dato se usa solo para ese modelo y año. Para cambiarlo o borrarlo, abre la ficha en Guías y toca «Editar».</p>
      </section>

      <section className="panel ayuda">
        <h2>Escáner automotriz (ThinkDiag)</h2>
        <p>Conecta el ThinkDiag y haz el diagnóstico en su app. Al terminar, abre el informe y guárdalo o compártelo en PDF. Después abre «Escáner» aquí, busca el vehículo y toca «Informe en PDF». Si no tienes el PDF, toma fotos o capturas de la lista de códigos y de los datos en vivo.</p>
        <p>La IA lee los códigos y los datos. Revisa la lista: puedes quitar un código o escribir uno que falte. Después toca «Analizar con IA»: te dice las causas probables, qué revisar en orden y de dónde sale cada cosa (la base de códigos, tus guías y campañas, o páginas de internet con su enlace).</p>
        <p><strong>Lo más rápido, en Android:</strong> instala la app de Android de repar.mecanic: abre <a href="/android">App de Android</a> (en «Más») y sigue los pasos. En el computador te muestra un código QR para abrirlo con la cámara de la tablet. Después, en la app del escáner, abre el informe, toca «Compartir» y elige repar.mecanic. Se abre el Escáner, la IA lo lee, lo analiza y lo guarda solo.</p>
        <p>El escaneo queda guardado en la ficha del vehículo. Si el informe trae el VIN de un vehículo registrado, se reconoce solo; si no, la app te sugiere los que coinciden con la marca, el modelo y el año. La IA considera los escaneos anteriores y los trabajos recientes de ese vehículo: si un código vuelve a aparecer, te lo dice. En cada causa, la app muestra <strong>dónde está la pieza</strong> en un dibujo del vehículo. Cuando la encuentres, toca «Guardar la ubicación real» y sácale una foto: queda en Guías como «Ubicación de piezas», y la próxima vez que llegue ese modelo se muestra tu ubicación, marcada «Confirmado por el taller». Si el vehículo tiene una visita abierta, puedes anotarlo en ella.</p>
        <p className="nota">El análisis son posibilidades para revisar, no un diagnóstico seguro. La app no muestra medidas que no vengan del escáner o de una página: compara con el manual del fabricante antes de cambiar piezas.</p>
      </section>

      <section className="panel ayuda">
        <h2>Buscar un código de falla</h2>
        <p>Abre «Escáner y códigos», toca la pestaña «Buscar un código» y escribe o dicta el código del escáner, por ejemplo P0301. Verás qué significa, las causas más comunes, qué revisar en orden y tus guías relacionadas. También puedes preguntarle al asistente: «¿qué significa P0420?».</p>
        <p className="nota">Los códigos genéricos (P0…, P2…, U0…) significan lo mismo en todas las marcas. Los que empiezan con P1 los define cada fabricante. Es una orientación para empezar a revisar: confirma siempre con el escáner y las mediciones.</p>
      </section>

      <section className="panel ayuda">
        <h2>Tiempo, cobros y resumen</h2>
        <ul className="lista-ayuda">
          <li><strong>Etapas:</strong> son solo dos. El vehículo entra como «Recibido». Cuando esté todo listo, abre «Trabajo» y toca «Terminado».</li>
          <li><strong>Días en el taller:</strong> se cuentan solos desde que se crea el ingreso hasta que tocas «Terminado». Se incluyen el primer día, el último y los fines de semana: de lunes a miércoles son 3 días, y llegar y terminar el mismo día es 1. Si hace falta, toca «Corregir las fechas».</li>
          <li><strong>Cobros:</strong> anota cada pago en la pestaña «Cobros» del vehículo. La app calcula cuánto falta.</li>
          <li><strong>Cliente nuevo o antiguo:</strong> desde la segunda visita pasa solo a antiguo.</li>
          <li><strong>Resumen:</strong> lo hecho y lo pendiente se actualizan al instante. La IA redacta lo terminado, los diagnósticos y las notas unos segundos después. Puede equivocarse: compáralo con el historial.</li>
          <li><strong>Editar o eliminar:</strong> toca «Editar» en el trabajo, la nota o el cobro. Ahí mismo puedes eliminarlo.</li>
        </ul>
      </section>

      <section className="panel ayuda">
        <h2>Si algo no funciona</h2>
        <ul className="lista-ayuda">
          <li><strong>La letra es chica o grande:</strong> en Ajustes, elige Normal, Grande o Muy grande. La pantalla se ajusta sola en celular, tablet y computador, también al girarla.</li>
          <li><strong>No habla:</strong> revisa que en Hablar diga «Voz: sí». Después entra en Ajustes y toca «Escuchar» en una voz instalada. Funciona en Chrome, Edge y otros navegadores actuales. Si no la oyes, revisa el volumen, que la pestaña no esté silenciada y si hay audífonos conectados.</li>
          <li><strong>La voz no te gusta:</strong> en Ajustes puedes escuchar cada voz y tocar «Usar esta voz». La elección se guarda en cada navegador. En Edge también puede aparecer Lorenzo.</li>
          <li><strong>Llamarlo sin tocar:</strong> en Ajustes, enciende «Oye taller». Después di «Oye taller» o «Oye taller, ¿cuánto cobré hoy?». Escucha solo con la app abierta en la pantalla.</li>
          <li><strong>No te escucha:</strong> mira la barra mientras hablas. Si no se mueve, revisa que el micrófono no esté silenciado y que sea el elegido en tu equipo. Si el navegador pregunta, toca «Permitir».</li>
          <li><strong>Hay mucho ruido:</strong> acerca el micrófono y toca el botón cuando termines de hablar.</li>
          <li><strong>Entendió mal:</strong> toca Deshacer o edita el dato.</li>
        </ul>
      </section>
    </>
  );
}
