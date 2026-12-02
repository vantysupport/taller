# repar.mecanic

Web para el taller, centrada en el **historial de cada vehículo**: clientes, órdenes, trabajos, precios de referencia, tiempos, cobros, gastos, citas con avisos, notas, fotos y asistente por voz con IA opcional. Las instrucciones para el mecánico están en la app, en **Cómo se usa**, y se pueden imprimir.

## Usarla en este equipo

```powershell
npm install
npm run dev
```

Se abre en http://localhost:3100 y funciona mientras esa ventana siga abierta. Sin Supabase funciona en **modo demo**: los datos son de ejemplo y quedan solo en ese navegador.

Con `localhost` solo se puede abrir en este equipo. Para usarla también en un celular real, hay que publicarla con HTTPS, que el micrófono necesita. Para ver los mismos datos en el celular y en el PC, hay que conectar Supabase.

## Pantallas

- **Celular:** abajo están Inicio, Vehículos, **Hablar**, Historial y Más. «Más» reúne Citas, Cobros y gastos, Precios, Clientes, Todas las órdenes, Cómo se usa y Ajustes.
- **Computador:** las mismas secciones están en el menú de la izquierda, y las menos usadas dentro de «Más».
- **Ficha del vehículo:** tiene cuatro pestañas: Trabajo, Historial, Cobros y Datos. Las visitas y las órdenes abren esta misma pantalla.
- **Nuevo ingreso escribiendo:** son cuatro pasos: cliente, vehículo, trabajo y revisión.
- **Tamaño de la letra:** en **Ajustes** se elige Normal, Grande o Muy grande. Se guarda en cada equipo.

## Conectar Supabase

1. Crea un proyecto **nuevo** en Supabase, solo para esta app.
2. En **SQL Editor**, ejecuta completo `supabase/migrations/0001_inicial.sql`, una sola vez.
3. Copia `.env.example` como `.env.local` y completa la URL y la clave pública del proyecto (`anon` o `publishable`). Nunca uses `service_role` ni una clave secreta: todo lo que empieza con `NEXT_PUBLIC_` queda visible en el navegador.
4. En **Authentication > URL Configuration**, pon la dirección de la web publicada en *Site URL* y agrégala a *Redirect URLs*. Agrega también `http://localhost:3100` si la usarás en este equipo.
5. Crea la cuenta del taller en **Authentication > Users > Add user > Create new user** y marca **Auto Confirm User**, para no depender del correo de confirmación. Luego desactiva los registros nuevos en **Authentication > Sign In / Providers**.
6. Entra con esa cuenta una vez en cada celular o computador. La sesión se guarda y se renueva sola en ese navegador, salvo que se cierre, se revoque o se borren sus datos. «Cerrar sesión» solo afecta a ese equipo.

Cada cuenta es un taller y, por las reglas de seguridad (RLS), solo ve sus propios datos. Para compartir los mismos datos, hoy hay que usar la misma cuenta. Los datos del modo demo no pasan a Supabase.

## IA de apoyo con Groq (opcional)

1. Crea una clave en https://console.groq.com/keys. Para no pagar, mantén la cuenta en el plan gratis y revisa sus límites en https://console.groq.com/settings/limits.
2. En este equipo, ponla en `.env.local` como `GROQ_API_KEY=...` y reinicia `npm run dev`.
3. En Vercel, agrégala en las variables de entorno con el mismo nombre y vuelve a publicar. Usa una clave nueva, distinta de la de prueba.

La clave es privada: **nunca** le agregues `NEXT_PUBLIC_`, la compartas por chat ni la subas a GitHub. Git ignora `.env.local`. Si se filtra, elimínala en Groq y crea otra.

| Uso | Modelo |
|---|---|
| Pasar la voz a texto | `whisper-large-v3-turbo` |
| Leer fotos | `qwen/qwen3.8-27b` |
| Redactar el resumen de cada vehículo | `openai/gpt-oss-20b` |
| Entender frases largas y responder sin buscar en internet | `openai/gpt-oss-120b`, y `openai/gpt-oss-20b` si el primero falla o llega a su límite |
| Buscar en internet y responder | `openai/gpt-oss-20b` con `browser_search`, que usa [Exa](https://console.groq.com/docs/browser-search) |

- **Quién puede usarla:** con Supabase, solo quien inició sesión. Si los registros están abiertos, cualquiera que cree una cuenta podría gastar la cuota, así que desactívalos. Sin Supabase, solo funciona con `npm run dev` en este equipo. La demo publicada usa el modo básico.
- **Límites:** hay un máximo de 15 solicitudes de voz, 15 de texto, 15 de fotos, 15 de resúmenes y 15 preguntas generales por minuto y usuario. Groq puede permitir menos: con la clave de prueba informó 8.000 tokens por minuto para fotos, unas 4 fotos. Se cuentan en la memoria de cada servidor, así que en Vercel es una protección parcial. Si Groq llega a su límite, la app espera el tiempo que indica.
- **Si falla:** las frases se interpretan con el modo básico. Si falla la voz, hay que repetir lo dictado con el reconocimiento del navegador o escribirlo.
- **Qué puede hacer:** completar la ficha, agregar trabajos y notas, y cambiar estados. No puede crear, borrar ni cancelar órdenes. Los cobros, los gastos, el valor, las consultas de precios, los tiempos y las correcciones de datos los interpreta la app, sin la IA. Los datos como teléfono, patente y VIN se descartan si no están en lo dictado. Puede corregir la marca y el modelo, y la app pide revisarlos. Las preguntas no cambian datos. La orden se crea solo cuando el mecánico toca «Guardar ingreso» o lo confirma.
- **Preguntas sobre el taller:** la app busca y suma los datos, y escribe la respuesta (`src/lib/consultas.ts`). Las preguntas comunes no usan la IA para buscar la respuesta. Con las demás, la IA solo identifica el tema y lo que se nombró: no recibe la lista de clientes, los montos ni la etapa. Si no hay datos, el nombre no existe o la fecha no está clara, la app lo dice. Los montos siempre están en pesos chilenos. La ganancia es lo cobrado menos los gastos anotados, sin impuestos. Si no hay gastos en ese período, no se calcula. El «primero» y el «último» siempre los distingue la app, aunque la IA elija otro tema. Si se pide algo que no calcula, como el penúltimo o un promedio, lo dice en vez de responder otra cosa.
- **Preguntas generales:** la app decide si la respuesta sale del taller o de afuera, y siempre muestra el origen. Los datos del taller no se buscan en internet.
  - **Fuentes:** los enlaces salen de las páginas que Groq informa como abiertas, no del texto que escribe la IA. Si no se abrió ninguna, la app responde sin buscar y lo muestra como «Sin fuentes». La app no comprueba que el sitio sea oficial ni confiable.
  - **Cifras:** con fuentes, la app quita las frases con precios, medidas u otras cifras que no aparecen en las páginas abiertas o en la pregunta. Esto no confirma que se usen en el contexto correcto. Los números de una sola cifra que no son medidas ni precios no se comprueban. Sin fuentes, quita las medidas técnicas.
  - **Comparar:** solo compara precios de trabajos. Primero busca el precio propio en el taller y después pregunta por el precio de ese trabajo en Chile, sin enviar el monto propio.
  - **Límites:** en las pruebas, una búsqueda usó entre 4.000 y 8.000 tokens. El plan gratuito permite 8.000 por minuto y 200.000 al día para cada modelo. La app hace hasta 25 búsquedas en 24 horas, para dejar una parte a los resúmenes. Este conteo está en la memoria de cada servidor y se reinicia con él. Las preguntas iguales se guardan en la memoria hasta 30 minutos. Si no se puede buscar, se responde sin internet.
  - **Costo:** la clave de prueba mostró los [límites del plan gratuito](https://console.groq.com/docs/rate-limits) el 1 de diciembre de 2026. Los límites no prueban qué plan tiene la cuenta: revísalo en Groq. Según [Groq](https://console.groq.com/docs/billing-faqs), para pasar al plan Developer hay que agregar un medio de pago, y ahí se cobra por uso. **Antes de cambiar de plan, revisa el precio de la búsqueda.**
- **Preguntas de mecánica:** pueden tener errores y no reemplazan el diagnóstico. Sin fuentes, la app quita las medidas técnicas y recomienda el manual. Este filtro puede no detectar todos los casos. No menciona la etapa ni agrega avisos generales. Si se pregunta por una falla de frenos, dirección, combustible o airbag, recomienda no mover el vehículo.
- **Fotos:** se leen si se agregan desde el asistente o con «Llenar con una foto» en el ingreso escrito. Las demás solo se guardan.
  - **Vehículo:** la IA propone hasta 3 modelos y su carrocería. `reconocer.ts` usa los nombres del catálogo chileno cuando los encuentra y pregunta, por ejemplo: «Parece un Toyota Hilux, camioneta pickup. ¿Es correcto?». Se puede responder sí, no o «No, es una Nissan Navara». **La IA puede equivocarse de marca o modelo, así que nada se anota sin confirmarlo.** El año no se adivina.
  - **Patente y otros datos:** la patente, el color, los kilómetros, el VIN y los posibles daños se confirman aparte. Solo se proponen patentes chilenas completas. Al hablar, también se puede corregir: «No, la patente es BBCL 46». Si la patente ya está registrada, primero se pregunta si es ese vehículo.
  - No reemplaza datos escritos ni señala piezas, porque una foto no basta para diagnosticar. Dentro de una orden solo propone posibles daños.
- **Resúmenes:** se envían a Groq las fechas, los diagnósticos, los trabajos terminados y las notas. Los datos del cliente y la patente no se envían, salvo que estén escritos en esos textos.
- **Preguntas en internet:** se envía la pregunta a Groq, que usa Exa para buscar. Antes, el navegador y el servidor quitan las patentes, los VIN, los teléfonos, los correos y los RUT que reconocen. El navegador también quita los nombres completos de los clientes registrados. Para clasificar algunas preguntas, la frase completa se envía antes a Groq. **Este filtro puede no detectar todo.** Si se pregunta por un vehículo registrado, se agregan su marca, modelo, año, motor y combustible, pero no su dueño ni su patente. La búsqueda se puede desactivar en Ajustes.
- **Privacidad:** se envían a Groq el audio dictado y las fotos que se agregan desde el asistente o con «Llenar con una foto». Las fotos se reducen y pierden los datos ocultos, como la ubicación, pero pueden mostrar patentes o personas. Si hace falta entender una frase, también se envían su texto y, dentro de una orden, el vehículo, el motivo y los trabajos con su avance. Pueden incluir nombres o teléfonos si se dictaron o escribieron ahí. La lista de clientes no se envía. Groq [procesa los datos en Estados Unidos](https://console.groq.com/docs/your-data) y puede conservarlos hasta 30 días para investigar fallas o abusos. Se puede cambiar en [Data Controls](https://console.groq.com/settings/data-controls).

Se puede desactivar en **Ajustes**.

## Crear un ingreso hablando

Toca **Nuevo ingreso hablando** en Inicio, **Prefiero hacerlo hablando** en el ingreso escrito o **Crear un ingreso** en Hablar. También puedes decir «nueva orden».

- La app pregunta primero si el cliente es **nuevo o antiguo**, y después solo lo que falta. A los antiguos los busca por patente o nombre, y pregunta antes de usar sus datos.
- El micrófono se abre solo después de cada pregunta. También se puede escribir, tocar una respuesta o agregar fotos.
- Las preguntas las decide la app, así que funcionan sin la IA. Groq transcribe la voz y ayuda con las respuestas difíciles.
- Al final lee un resumen y crea la orden solo con un «sí» claro. Lo que se dictó queda en el historial.
- Se puede decir «omitir», «repite» o «cancelar». Tras dos silencios o tres respuestas que no entiende, deja de escuchar hasta que se toque el micrófono. Al cambiar de pantalla, las preguntas se detienen.
- Las fotos de una orden nueva quedan en la memoria hasta guardarla, con un máximo de 10. Si se recarga la página antes, se pierden junto con la ficha.

## Contar lo que se hizo hablando

Con un vehículo abierto, la app separa lo que se dice:

- **Hecho:** «le cambié el aceite y limpié los inyectores» guarda dos trabajos hechos. Si un trabajo ya estaba pendiente, lo marca como hecho y no lo repite.
- **Pendiente:** «falta cambiar la bomba de agua» o «cambiar los discos».
- **Nota:** las observaciones, lo que no se hizo y las frases completas que no entiende. Los saludos y las palabras sueltas no se guardan. Siempre se puede tocar Deshacer.
- **Con la IA:** solo puede marcar trabajos que se nombraron. Si toda la frase es una nota, se guardan las palabras exactas y no un resumen.

Sin un vehículo abierto, la app busca la patente o el nombre y apellido del cliente. Solo guarda si hay un único vehículo posible, sin terminar o terminado hace menos de 30 días. Si no está claro, un trabajo hecho, un pago o una nota quedan escritos en **Anotar lo que hice**, para elegir el vehículo y guardarlos. Ese texto se pierde si se recarga la página antes de guardar.

## Citas y avisos

- **Agenda:** cada cita guarda quién viene, el día y la hora. El teléfono, el vehículo y el motivo son opcionales. Se puede cambiar, cancelar o dejar pendiente otra vez. La app muestra si ya hay otra cita a la misma hora, pero permite guardarla. «Llegó: crear ingreso» lleva los datos al ingreso, y la cita queda atendida al guardarlo con ese cliente. Al borrar un cliente también se borran sus citas.
- **Por voz:** `src/lib/cuando.ts` lee la fecha y la hora, y `src/lib/citas.ts` lee el resto. Las frases que reconoce como citas no usan la IA; al dictar, el audio se puede enviar a Groq para pasarlo a texto. Si la fecha no está clara, pregunta. Si no se dice mañana o tarde, las horas de 1 a 7 se toman como de la tarde. Antes de guardar por el asistente, siempre muestra la fecha completa y pide un sí. Para cambiar o cancelar una cita por voz, solo abre Citas.
- **Avisos:** aparecen dentro de la app y, con permiso, como notificación del equipo (`public/avisos.js`). Si la hora del aviso ya pasó al guardar la cita, se avisa a la hora de la cita. Cada equipo recuerda cuáles ya mostró. **No usan servicios externos ni tienen costo, pero la app debe estar abierta.** El navegador puede demorarlos en segundo plano, y un celular puede detener la página. Fuera de este PC, las notificaciones del equipo necesitan HTTPS. Avisar con la app cerrada requiere un servidor de notificaciones, que no está incluido.
- **Con la app cerrada:** «Agregar al calendario» descarga un archivo `.ics` con la alarma elegida. Es una copia: los cambios posteriores no se pasan solos al calendario.
- **WhatsApp al cliente:** al agendar o cambiar la cita, 1 día antes y 1 hora antes, la app muestra un aviso verde (y una notificación del equipo) con «Enviar por WhatsApp», que abre `wa.me` con el mensaje listo. WhatsApp normal no permite enviar mensajes automáticos gratis, así que el último toque es de la persona. Lo enviado u omitido se guarda en `citas.recordados`, para que ningún equipo lo pida de nuevo; si cambia la fecha, se pide otra vez. Si una cita se agendó dentro de un plazo, ese recordatorio se omite, y si se olvidó uno, solo se pide el más reciente.
- **Calendario del cliente:** el primer mensaje trae `/cita/<enlace>`, una página pública sin inicio de sesión (`src/app/cita/[enlace]/route.ts`). Lee la cita con la función `cita_publica` de Supabase, que solo entrega la fecha, el motivo, el estado y los datos del taller, nunca el nombre ni el teléfono del cliente. Ofrece un archivo de calendario con avisos 1 día antes y 1 hora antes, y un enlace a Google Calendar. Cada cita tiene un enlace secreto propio (`citas.enlace`). En modo demo no hay enlace.

## Historial del vehículo

La pestaña Historial reúne todas las visitas del vehículo, con sus trabajos, tiempos, notas y registros. Primero muestra lo importante; los cambios menores y los dictados están en «Ver detalles». Se abre desde la búsqueda de Inicio, el historial, las órdenes o los clientes.

- **Búsqueda:** por patente, vehículo, cliente o teléfono, escribiendo o hablando.
- **Por fecha:** al tocar una fecha se ve lo que se registró ese día.
- **Trabajo agrega, Historial muestra:** las notas, fotos, videos, comentarios y precios adicionales se agregan y corrigen en Trabajo. El Historial del vehículo y el general son solo para ver; «Ver en Trabajo» abre la misma nota. Los registros que crea la app no están en Trabajo, por eso su texto y fecha se pueden corregir en Historial, donde también se pueden eliminar. Para anotar sin abrir antes un vehículo se usa `/anotar`.
- **Notas del día:** se dictan o escriben, se revisan y se guardan con un botón. Si mencionan un pago ya recibido, la app ofrece registrarlo. Lo que no se ha guardado se pierde al recargar la página.
- **Publicaciones:** cada nota puede llevar texto, fotos, videos y un precio adicional. Los comentarios se guardan dentro de la nota y pueden llevar lo mismo. Todo se guarda junto: si falla un archivo, no se guarda nada y el borrador se conserva. Al eliminar una nota también se eliminan sus comentarios, archivos y precios.
- **Trabajos con avances:** un trabajo nuevo puede guardarse junto con lo que se hizo, sus fotos y sus videos; si algo falla, no se guarda nada. Después se pueden agregar más avances. Son notas con `trabajo_id`, así que se ven en Trabajo y en Historial sin duplicarse ni sumar dos veces su precio. Si se borra el trabajo, sus avances se conservan en Historial.
- **Fecha de las notas:** cada nota y comentario muestra su fecha y hora. Se pueden elegir antes de guardar o corregir después con «Cambiar fecha», que se puede deshacer. No se aceptan fechas futuras. Si no se cambia la fecha al crear una nota, se usa el momento exacto en que se guarda. Las fotos y los videos de la nota muestran la fecha de ella.
- **Tamaño y pantallas:** la letra Normal mide 16 px y crece de a poco en monitores grandes. Con Grande y Muy grande aumenta un 18 % y un 44 %. El menú, los márgenes y el panel Hablar se ajustan solos. En pantallas de hasta 1000 px de ancho, los botones y campos principales miden al menos 44 px de alto. Con un mouse, en pantallas más anchas, son más bajos. Los tamaños están en `src/app/globals.css`.
- **Gastos:** guardan monto, detalle, tipo, fecha y, si corresponde, la visita para la que se compró. No cambian la cuenta del cliente ni salen en la hoja impresa. Si se borra la visita, el vehículo o el cliente, el gasto se conserva. También se pueden dictar (`src/lib/gastos.ts`): si hay varios montos, un precio por unidad o falta el detalle, la app avisa y no guarda nada. Con un vehículo abierto, solo los repuestos e insumos quedan en esa visita; si se nombra otro vehículo, se usa ese. Los gastos no se dictan mientras se crea un ingreso con preguntas.
- **Precio adicional:** se suma al precio acordado o, si no hay, a los trabajos. No es un pago ni aparece en **Precios**. En la orden impresa solo aparecen la fecha y el monto, porque las notas son internas.
- **Fotos y videos:** las fotos se reducen y pierden sus datos ocultos. Los videos (MP4, MOV o WebM) no se comprimen y **pueden conservar datos como la ubicación**. Sin Supabase, se guardan en IndexedDB, solo en ese navegador, con un máximo de 200 MB por video. Con Supabase, el límite es de 50 MB por archivo. Revisa el espacio total de tu plan, porque los videos lo llenan rápido. Las fotos guardadas antes siguen funcionando. Los archivos de las notas no se envían a la IA.
- **Registro automático:** los cambios en órdenes, trabajos, estados, tiempos, cobros, fotos, clientes y vehículos quedan con fecha, hora, valor anterior y valor nuevo. Los del cliente o del vehículo quedan en su orden más reciente. La portada, los resúmenes y los ajustes no se registran.
- **Dictados:** se guarda el texto de lo que se dijo para crear o cambiar una orden, no el audio.
- **Editar y eliminar:** los registros editados muestran cuándo se corrigieron. Eliminar un registro no deshace el cambio. Al eliminar una orden se borran sus trabajos, precios de referencia, fotos, cobros e historial.
- Como es editable, sirve para el control del taller, pero no como prueba inalterable.

## Tiempos, cobros y clientes

- **Etapas:** una orden está en **Recibido** o en **Terminado**. Volver a Recibido quita la hora de término, y por eso pide confirmación. Terminar la orden no marca sus trabajos como hechos: la app avisa cuántos quedan. «Cancelado» no es una etapa: se elige aparte, en Datos.
- **Órdenes con etapas anteriores:** al abrir la app en modo demo, «Listo para entregar» y «Entregado» pasan a Terminado, igual que las que ya tenían hora de término. Las demás pasan a Recibido. Las fechas se conservan, y «En diagnóstico», «Por aprobar» o «Esperando repuestos» quedan en las notas internas. Si se dicta que faltan repuestos o aprobación, queda como nota.
- **Días en el taller:** se cuentan solos, en días del calendario, desde que se crea el ingreso hasta que la orden se marca como Terminado. Incluyen el primer día, el último y los fines de semana, sin horas ni minutos. «Empezar» en un trabajo no cambia la cuenta. `ordenes.iniciado_en` se conserva por los datos anteriores, pero ya no se usa. El ingreso y el término se corrigen sin hora; por dentro se guarda una para mantener el orden de los registros.
- **Cobros:** son solo un registro; la app no mueve dinero. El total es el valor acordado o, si está vacío, la suma de los trabajos. Cada orden muestra lo pagado y lo que falta. **Cobros y gastos** reúne en una pantalla lo cobrado, lo gastado y lo que queda en el mes, además de todas las deudas. Se puede ver todo junto o por separado, y cambiar de mes. `/gastos` lleva a esa pantalla.
- **Cliente nuevo o antiguo:** pasa a antiguo con su segunda visita, sin contar las canceladas. También se puede elegir a mano.

## Precios de referencia

Los precios salen de los trabajos guardados, sin anotarlos dos veces. También se usan los trabajos anteriores que ya tenían precio.

- **Cuáles se usan:** los trabajos terminados y con precio, en órdenes sin cancelar. Cada uno conserva su trabajo, marca, modelo, año y fecha, y el detalle de mano de obra y repuestos.
- **Precio acordado:** es de toda la visita, así que solo sirve de referencia si tuvo un único trabajo. En ese caso no se sabe cuánto fue mano de obra y cuánto repuestos, y la app no lo inventa.
- **Al poner un precio:** muestra lo cobrado por el mismo trabajo en ese modelo. Si no hay, busca en la marca y después en otras, y siempre dice en qué vehículo y cuándo fue. «Usar este precio» llena los campos, pero no guarda hasta tocar «Guardar precio».
- **Página Precios:** junta cada trabajo por marca, con el último precio, el más bajo, el más alto y cuántas veces se hizo. Se busca escribiendo o hablando. También se puede preguntar «¿cuánto cobré por cambiar pastillas en Toyota?».
- **Qué cuenta como el mismo trabajo:** reconoce formas como «cambiar» y «cambio de», y no distingue izquierda de derecha. Sí separa delantero de trasero, uno de varios, las cantidades y los trabajos con algo más, como «aceite» y «aceite y filtro». Si dos nombres son muy distintos, no los junta: conviene escribir siempre igual el mismo trabajo.
- **Cambios:** si se corrige el precio, el nombre del trabajo, la marca o el modelo, la referencia también cambia. Si se elimina el trabajo o la orden, o se cancela la orden, deja de aparecer.
- Los precios son lo que cobró el taller en esa fecha. No se ajustan por inflación ni se comparan con otros talleres.

## Resumen del vehículo

- **Datos exactos:** la app muestra lo hecho, lo que está en proceso y lo pendiente. Se actualizan al instante y funcionan sin la IA.
- **Texto de la IA:** se actualiza unos 4 segundos después de que cambian los trabajos terminados, los diagnósticos o las notas, o al abrir un vehículo que no lo tiene al día. La IA no recibe el motivo, lo pendiente ni lo que está en proceso, para que no pueda contarlo como hecho.
- **Comprobación:** se descarta el texto con números que no están en los registros, con frases que se alejan mucho de ellos o sobre visitas que no existen. Esto reduce los errores, pero no los evita todos: hay que comparar el texto con el historial.
- Si los registros cambian, el texto anterior se oculta hasta que haya uno nuevo. Si la IA falla o llega a su límite, quedan los datos exactos y la app vuelve a intentarlo.

## Publicar en Vercel

1. Sube esta carpeta a un repositorio de GitHub e impórtalo en Vercel.
2. Antes de publicar, agrega `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en las variables de entorno. Agrega también `GROQ_API_KEY` si usarás la IA. Si las cambias después, vuelve a publicar.

La IA y la voz usan funciones de servidor, así que ya no es un sitio estático. Para otro hosting, debe poder ejecutar Next.js. Los encabezados de seguridad están en `next.config.ts`. El micrófono necesita HTTPS, excepto en `localhost`.

## De dónde vienen los datos

| Dato | Origen |
|---|---|
| Marcas, modelos, años y versiones del selector, con sus datos técnicos | Nóminas de tasación 2026 del [SII de Chile](https://www.sii.cl/servicios_online/1049-2612.html), hasta el año 2025. Los campos que el SII no informa quedan vacíos. |
| Fotos referenciales | Wikimedia Commons, con autor y licencia. Se filtran por marca y modelo, y por año cuando el título lo indica, pero pueden ser de otra versión. El taller puede reemplazarlas con una foto propia. |

No incluye motos, cuatrimotos, remolques ni equipos montados. Para actualizar el catálogo, descarga las nuevas nóminas del SII y ejecuta:

```powershell
node scripts/importar-sii.mjs liv2027.xlsx pes2027.xlsx
```

## Voz

- **Si no habla:** revisa que en Hablar diga «Voz: sí». En **Ajustes**, toca «Escuchar» en una voz instalada. Si no la oyes, revisa el volumen, que la pestaña no esté silenciada y si hay audífonos conectados. Los navegadores solo permiten el sonido después de tocar la página. Si la voz falla antes de empezar, la app prueba otra disponible. Si no hay otra, sigue por escrito.
- **Dictado con IA:** graba hasta 30 segundos y se detiene unos 2 segundos después de dejar de hablar. Las notas del día aceptan hasta dos minutos y pausas de unos 4 segundos. Para detenerse, compara la voz con el ruido del momento e ignora los golpes cortos. Otra voz o una radio fuerte puede confundirse con la tuya: en ese caso, se toca el botón para terminar.
- **Nivel del micrófono:** mientras escucha, una barra muestra si llega sonido. Si no llega, a los 4 segundos indica qué micrófono se está usando. También avisa si hay mucho ruido, si falta dar permiso o si el micrófono no responde. Groq convierte el audio en texto. Las órdenes cortas y claras se interpretan en el propio equipo, y la IA se usa con frases largas, dudosas o preguntas.
- **Dictado básico:** usa el reconocimiento de voz del navegador. Se recomienda Edge o Chrome. Se apaga tras una pausa, aunque el navegador no avise que terminó. Según el navegador, el audio puede procesarse en servidores de su fabricante. Los comandos se interpretan en el propio equipo.
- **Voz instalada:** la app trae 5 voces masculinas que no dependen del navegador. El servidor convierte cada frase en sonido (`src/lib/servidor/vozInstalada.ts`) y el navegador la reproduce (`src/lib/vozApp.ts`). No necesita internet, Groq ni otra cuenta, y el texto no se envía a otro servicio. La primera frase se genera sola para empezar pronto; las demás se generan juntas, así que suenan de corrido. Los silencios de más de 0,2 segundos, como los que deja la voz después de cada punto, se acortan. Todo llega por la misma conexión a medida que está listo. El servidor guarda en la memoria hasta 80 frases, que pueden incluir datos dictados, hasta reiniciarse. En las pruebas en este PC, una frase nueva demoró entre 1 y 2 segundos, y una repetida sonó casi al instante. Puede variar según el equipo. Sin Supabase, solo se puede usar en este equipo.
- **Archivos de la voz:** están en `modelos/voz` y ocupan 139 MB. Son de [Supertonic 3](https://huggingface.co/Supertone/supertonic-3), de [este archivo](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2) (SHA-256 `82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427`). Se ejecutan con `sherpa-onnx-node` 2.0.1 (Apache 2.0). Git no los guarda porque son grandes. Para instalarlos en otro equipo, usa `npm run voz`. Al publicar en Vercel, `scripts/preparar-voz.mjs` los descarga, comprueba su huella y los incluye. Junto con su programa para Linux ocupan unos 178 MB. Si la descarga falla, la app se publica sin esta voz. `/api/hablar` muestra si está disponible. Si no lo está, `motivo` indica si faltan los archivos (`archivos`) o si su programa no arranca (`programa`). Cada frase nueva usa tiempo de procesador del plan de Vercel.
- **Licencia:** el modelo usa [OpenRAIL-M](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE). Permite el uso comercial con restricciones. Entre ellas, pide avisar que el contenido es generado por una máquina y no imitar a personas sin permiso. Por eso la app indica «generada por IA». Si compartes el modelo, incluye su licencia y exige cumplir esas restricciones.
- **Otras voces:** en Edge también puede aparecer **Lorenzo** (Chile), de Microsoft. Solo funciona en ese navegador, necesita internet y envía a Microsoft el texto que lee. No se usan las voces de Google ni las robóticas de Windows. La voz elegida se guarda en cada navegador.

## Pruebas

```powershell
npm test
npm run typecheck
npm run build
```
