const el = (id) => document.getElementById(id);
const DIAS_AVISO = 7;

async function pedir(url, opciones) {
    const respuesta = await fetch(url, opciones);

    if (respuesta.status === 401) {
        location.href = '/admin/ingresar.html';
        // La página está cambiando: no seguir
        return new Promise(() => {});
    }

    const datos = await respuesta.json();

    if (!respuesta.ok) throw new Error(datos.error);

    return datos;
}

const enviarJson = (url, method, datos) => pedir(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos)
});

async function cargarPanel() {
    const { barberia } = await pedir('/api/cuenta');
    const vence = new Date(barberia.activa_hasta);
    const fecha = vence.toLocaleDateString('es-AR');
    const porVencer = vence - Date.now() < DIAS_AVISO * 24 * 60 * 60 * 1000;

    document.title = `${barberia.nombre} | Panel`;
    el('nombre-barberia').textContent = barberia.nombre;
    el('nombre-nuevo').value = barberia.nombre;
    el('vencimiento').textContent = barberia.activa
        ? `Clave activa hasta el ${fecha}`
        : `Clave vencida el ${fecha}`;

    el('logo').hidden = !(barberia.activa && barberia.tiene_logo);
    if (!el('logo').hidden) {
        el('logo').src = `/api/barberia/logo?v=${Date.now()}`;
    }

    el('gestion').hidden = !barberia.activa;
    el('seccion-clave').hidden = barberia.activa && !porVencer;
    el('titulo-clave').textContent = barberia.activa
        ? 'Tu clave está por vencer'
        : 'Tu clave mensual venció';
    el('texto-clave').textContent = barberia.activa
        ? 'Si la renovás ahora, el mes nuevo se suma al que te queda.'
        : 'Ingresá una clave nueva para volver a usar el panel. '
            + 'Tus datos siguen guardados.';

    if (barberia.activa) await cargarClientes();
}

function alEnviar(idFormulario, idMensaje, tarea) {
    el(idFormulario).addEventListener('submit', async (evento) => {
        evento.preventDefault();

        const boton = evento.target.querySelector('button');
        boton.disabled = true;
        el(idMensaje).textContent = '';

        try {
            await tarea(evento.target);
            await cargarPanel();
            el(idMensaje).textContent = 'Guardado.';
        } catch (error) {
            el(idMensaje).textContent = error.message;
        } finally {
            boton.disabled = false;
        }
    });
}

alEnviar('form-clave', 'mensaje-clave', async (formulario) => {
    await enviarJson('/api/cuenta/renovar', 'POST', {
        clave: el('clave').value
    });
    formulario.reset();
});

alEnviar('form-barberia', 'mensaje-barberia', async () => {
    const logo = el('logo-nuevo').files[0];

    if (logo) {
        await pedir('/api/barberia/logo', {
            method: 'PUT',
            headers: { 'Content-Type': logo.type },
            body: logo
        });
        el('logo-nuevo').value = '';
    }

    await enviarJson('/api/barberia', 'PUT', {
        nombre: el('nombre-nuevo').value
    });
});

el('salir').addEventListener('click', async () => {
    try {
        await pedir('/api/cuenta/salir', { method: 'POST' });
        location.href = '/admin/ingresar.html';
    } catch (error) {
        el('error-panel').textContent = error.message;
    }
});

cargarPanel().catch((error) => {
    el('error-panel').textContent = error.message;
});
