const el = (id) => document.getElementById(id);

async function enviar(url, method, body, tipo = 'application/json') {
    const respuesta = await fetch(url, {
        method, body, headers: { 'Content-Type': tipo }
    });

    if (respuesta.status === 401) location.href = '/login.html';

    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    return datos;
}

async function cargar() {
    const barberia = await cargarEncabezado();
    if (!barberia) return;

    const fecha = new Date(barberia.activa_hasta).toLocaleDateString('es-AR');
    el('vencimiento').textContent = barberia.activa
        ? `Activa hasta el ${fecha}. Una clave nueva suma un mes a esa fecha.`
        : `Venció el ${fecha}. Ingresá una clave nueva para volver a usar el ` +
            'panel y recibir reservas. Tus datos siguen guardados.';

    el('seccion-datos').hidden = !barberia.activa;
    el('nombre').value = barberia.nombre;

    const link = `${location.origin}/reservas/${barberia.slug}`;
    el('link-reservas').href = link;
    el('link-reservas').textContent = link;

    if (barberia.activa) await mostrarFaltante();
}

// Una barbería nueva no recibe reservas hasta cargar estos tres datos
async function mostrarFaltante() {
    const barberos = (await enviar('/api/barberos', 'GET'))
        .filter((b) => b.activo);
    const servicios = await enviar('/api/servicios', 'GET');
    let paso;

    if (servicios.length === 0) {
        paso = ['servicios', 'cargá tus servicios'];
    } else if (!barberos.some((b) => b.servicios.length > 0)) {
        paso = ['barberos', 'agregá un barbero con los servicios que realiza'];
    } else if (!barberos.some((b) => b.servicios.length && b.tiene_horario)) {
        paso = ['horarios', 'cargá el horario de tus barberos'];
    }

    el('falta').hidden = !paso;
    if (!paso) return;

    const enlace = document.createElement('a');
    enlace.href = `/admin/${paso[0]}.html`;
    enlace.textContent = paso[1];
    el('falta').replaceChildren(
        'Todavía no podés recibir reservas. Para seguir, ', enlace, '.'
    );
}

function alEnviar(idFormulario, idMensaje, tarea) {
    el(idFormulario).addEventListener('submit', async (evento) => {
        evento.preventDefault();

        const boton = evento.target.querySelector('button');
        boton.disabled = true;

        try {
            const datos = await tarea();
            evento.target.reset();
            await cargar();
            el(idMensaje).textContent = datos.mensaje;
        } catch (error) {
            el(idMensaje).textContent = error.message;
        } finally {
            boton.disabled = false;
        }
    });
}

alEnviar('form-clave', 'mensaje-clave', () => enviar(
    '/api/barberia/renovar', 'POST', JSON.stringify({ clave: el('clave').value })
));

alEnviar('form-barberia', 'mensaje', async () => {
    const logo = el('logo-nuevo').files[0];
    const nombre = el('nombre').value;

    if (logo) await enviar('/api/barberia/logo', 'PUT', logo, logo.type);

    return enviar('/api/barberia', 'PUT', JSON.stringify({ nombre }));
});

cargar().catch((error) => {
    el('mensaje-clave').textContent = error.message;
});
