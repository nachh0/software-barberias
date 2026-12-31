# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Dueño de la barbería.** Administra el negocio: clientes, servicios, precios, barberos y horarios de atención. También atiende como barbero, así que necesita la gestión y su propia agenda.
- **Barbero.** Inicia sesión para ver sus turnos.
- **Cliente final.** Es el público más numeroso. Llega sin conocer el sistema y reserva un turno sin crear una cuenta: elige barbero, servicio, día y horario, y deja nombre y teléfono.

## Product Purpose

Software de gestión para barberías. Su propósito principal es que el dueño controle clientes, servicios, precios, barberos y horarios en un solo lugar. La reserva pública de turnos alimenta esa gestión.

Tiene éxito cuando el dueño maneja el negocio desde el sistema y los clientes completan su reserva sin ayuda.

## Positioning

Se ofrece a varias barberías, no a un único negocio. Qué lo diferencia de otros sistemas de turnos: sin decidir.

## Operating Context

- Tres áreas: reserva pública (`/reservas/<barbería>`), barbero (`/barbero`) y administración (`/admin`), más un inicio de sesión (`/login.html`).
- La reserva sigue esta dependencia: barbero, servicio y día determinan los horarios disponibles.
- El horario de atención es semanal, propio de cada barbero, y admite varios intervalos por día, por ejemplo mañana y tarde.

## Capabilities and Constraints

Stack existente: Node con Express 5, PostgreSQL (Neon) y HTML, CSS y JavaScript sin framework. Preparado para desplegar en Render.

Estado al 2026-12-29:

- **Con código:** gestión de clientes, servicios, barberos (con los servicios que realiza cada uno) y horario semanal, con plantillas para reutilizarlo; inicio de sesión del dueño; reserva pública de turnos con disponibilidad; cancelación por el cliente con su celular; archivo para agregar el turno al calendario del celular; agenda del dueño para confirmar, completar y cancelar turnos, con el día elegido y los próximos 7 días; carga de turnos por el dueño, para quien llama o llega al local; confirmación y recordatorio del turno por WhatsApp, con el mensaje ya escrito, que el dueño envía con un toque; acceso de cada barbero para ver solo sus turnos; comisión por barbero; caja del dueño con balance diario y mensual, medio de pago, propinas, gastos, y adelantos y pagos a barberos; cierre de días por feriados, para toda la barbería, o por vacaciones de un barbero.
- **Varias barberías:** cada una con sus datos separados, nombre, logo, link de reservas y código QR para imprimir. Se crea y se renueva con una clave mensual que genera quien administra el sistema.

Reglas del producto:

- Estados de un turno: pendiente, confirmado, completado, cancelado.
- Un servicio tiene nombre, precio y duración en minutos.
- Los barberos se desactivan, no se borran, para conservar su historial.
- El balance suma los turnos completados, en la fecha del turno. Queda para la barbería: lo cobrado menos comisiones y gastos.
- Al completar un turno se elige cómo pagó el cliente (un solo medio) y, si dejó, la propina. Los completados antes de esto figuran «Sin indicar».
- La propina es del barbero: no paga comisión ni suma en lo que queda para la barbería.
- Adelantos y pagos se descuentan, en su fecha, de lo que se le debe al barbero (comisión más propinas), y no cambian lo que queda para la barbería. El saldo pasa al período siguiente, tanto lo que falta pagar como lo adelantado de más.
- La comisión es un porcentaje general por barbero, que el dueño puede cambiar para cada servicio que realiza. Al completar un turno se guardan su precio y su porcentaje: cambiarlos después no modifica balances anteriores.
- El dueño puede deshacer un turno completado: vuelve a confirmado y sale del balance. Al completarlo de nuevo toma el precio y el porcentaje de ese momento, y se vuelve a pedir el medio de pago y la propina.
- No se puede eliminar un cliente ni un servicio con turnos asociados.
- El público solo ve barberos activos, con algún servicio y con horario cargado.
- Los intervalos de atención de un mismo día no pueden superponerse.
- Una plantilla de horario tiene nombre, uno o más intervalos y los días elegidos. Al aplicarla, en sus días o en toda la semana, reemplaza el horario semanal de un barbero o de todos los activos; los días que no incluye quedan como estaban. Editarla o eliminarla no cambia lo ya aplicado.
- Al vencer la clave mensual se bloquean el panel, la agenda de los barberos y las reservas. Los datos se conservan.
- El turno que carga el dueño queda confirmado, puede no tener celular y no cuenta para el límite de 3 por número. Usa los mismos horarios libres que la reserva pública, más la media hora en curso.
- Los días se cierran enteros. En ellos nadie puede reservar, tampoco el dueño desde el panel. Los turnos que ya estaban reservados siguen en pie: el dueño los ve junto al cierre y decide si los cancela.
- El recordatorio se ofrece en los turnos confirmados que todavía no empezaron. Incluye el link para cancelar. El panel anota cuándo se abrió cada mensaje; si se envió, no se puede saber. Confirmar un turno no abre WhatsApp solo: el mensaje queda como un toque aparte. Al cancelar uno que no empezó, se ofrece avisarle al cliente. En la computadora los mensajes se abren en WhatsApp Web y en el celular, en la aplicación. No hay envíos automáticos ni se usa la API de WhatsApp.
- El cliente reserva desde hoy y hasta 7 días adelante; el servidor rechaza fechas posteriores. El dueño puede cargar turnos para cualquier día.
- El turno que pide un cliente queda por confirmar, y la pantalla final y «Cancelar turno» se lo dicen.
- El cliente ve tachados los días sin lugar y los horarios ocupados.
- El cliente cancela sin cuenta desde el link de reservas: pone su celular, ve sus próximos turnos y elige cuál cancelar, hasta la hora de inicio.

Terminología de la interfaz: turno (no «cita»), barbero, servicio, cliente, dueño, horario de atención.

Decisiones abiertas:

- Si hace falta la base central. Hoy todas las barberías comparten una base y solo existe la conexión.
- Cómo se representa al dueño que también atiende. Hoy los permisos de dueño y barbero son excluyentes.

## Brand Commitments

- Sin nombre, logo ni identidad definidos. «Software de Barbería» es un texto provisional.
- El aspecto está descripto en `DESIGN.md`. La página de reservas sigue una imagen de referencia que eligió nacho.
- La interfaz actual está en español rioplatense con voseo («Elegí tu barbero», «Seleccioná un horario»).

## Evidence on Hand

No hay puntajes ni reseñas, fotos de los barberos (se usan iniciales), logo propio, testimonios, clientes de referencia, precios ni métricas de uso. No inventarlos: usar marcadores visibles hasta tener material real.

## Product Principles

1. El control del dueño es la prioridad: cada dato del negocio se gestiona en un solo lugar.
2. Reservar no exige cuenta ni conocimientos previos.
3. Cada rol ve lo que necesita; quien cumple dos roles no debería cambiar de cuenta.
4. El historial se conserva: desactivar o cancelar antes que borrar.
5. Nada en el producto supone una única barbería.
