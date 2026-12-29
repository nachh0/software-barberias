const mensaje = document.getElementById('mensaje');
const fecha = document.getElementById('fecha');
const soloLectura = 'soloLectura' in document.body.dataset;
const mostrado = {};

const ACCIONES = {
    pendiente: [['Confirmar', 'confirmado'], ['Cancelar', 'cancelado']],
    confirmado: [['Completar', 'completado'], ['Cancelar', 'cancelado']],
    completado: [['Deshacer', 'confirmado']]
};

async function consultar(url, opciones) {
    const respuesta = await fetch(url, opciones);

    if (respuesta.status === 401) location.href = '/login.html';

    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    return datos;
}

function enlaceWhatsapp(turno) {
    const enlace = document.createElement('a');
    enlace.href = turno.whatsapp;
    enlace.target = '_blank';
    enlace.rel = 'noopener';
    enlace.className = 'whatsapp';
    enlace.textContent = 'Avisar por WhatsApp';
    enlace.setAttribute('aria-label', `Avisar por WhatsApp a ${turno.cliente}`);
    return enlace;
}

function mostrar(idTabla, turnos, vacio, conFecha) {
    // Sin cambios no se redibuja: así no se pierde el foco al actualizar
    const contenido = JSON.stringify(turnos);
    if (mostrado[idTabla] === contenido) return;
    mostrado[idTabla] = contenido;

    const tabla = document.getElementById(idTabla);
    tabla.replaceChildren();

    if (turnos.length === 0) {
        const celda = tabla.insertRow().insertCell();
        celda.colSpan = soloLectura ? 5 : 6;
        celda.textContent = vacio;
        return;
    }

    for (const turno of turnos) {
        const fila = tabla.insertRow();

        // El mediodía evita que la zona horaria corra el día
        const dia = new Date(`${turno.fecha}T12:00`).toLocaleDateString(
            'es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' }
        );
        fila.insertCell().textContent =
            conFecha ? `${dia}, ${turno.hora}` : turno.hora;

        const cliente = fila.insertCell();
        cliente.append(turno.cliente);

        if (turno.telefono) {
            const telefono = document.createElement('a');
            telefono.href = `tel:${turno.telefono}`;
            telefono.textContent = turno.telefono;
            cliente.append(document.createElement('br'), telefono);
        }

        fila.insertCell().textContent = turno.servicio;
        fila.insertCell().textContent = turno.barbero;
        fila.insertCell().textContent = turno.estado;

        if (soloLectura) continue;

        const acciones = fila.insertCell();

        if (turno.estado === 'confirmado' && turno.whatsapp) {
            acciones.append(enlaceWhatsapp(turno));
        }

        for (const [texto, estado] of ACCIONES[turno.estado] || []) {
            const boton = document.createElement('button');
            boton.textContent = texto;
            boton.setAttribute(
                'aria-label', `${texto} turno de ${turno.cliente}, ${turno.hora}`
            );
            if (estado === 'cancelado') boton.className = 'eliminar';
            boton.onclick = () => cambiarEstado(turno, estado, boton);
            acciones.append(boton);
        }
    }
}

async function cargar() {
    const dia = fecha.value;

    try {
        const [pendientes, delDia] = await Promise.all([
            consultar('/api/turnos'),
            dia ? consultar(`/api/turnos?fecha=${dia}`) : []
        ]);

        // Si cambió el día mientras cargaba, manda la carga más nueva
        if (dia !== fecha.value) return;

        mostrar('pendientes', pendientes, 'No hay turnos por confirmar.', true);
        mostrar('dia', delDia, 'No hay turnos para este día.', false);
    } catch (error) {
        mensaje.textContent = error.message;
    }
}

// Abre WhatsApp con el mensaje escrito; el enlace queda por si se bloquea
function avisar(turno) {
    if (!turno.whatsapp) {
        mensaje.append('El celular no sirve para WhatsApp: avisale por teléfono.');
        return;
    }

    mensaje.append(enlaceWhatsapp(turno));
    window.open(turno.whatsapp, '_blank', 'noopener');
}

async function cambiarEstado(turno, estado, boton) {
    const deshacer = turno.estado === 'completado';

    if (
        estado === 'cancelado' &&
        !confirm(`¿Cancelar el turno de ${turno.cliente}? No se puede deshacer.`)
    ) {
        return;
    }

    boton.disabled = true;

    try {
        const datos = await consultar(`/api/turnos/${turno.id}/estado`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ estado, deshacer })
        });
        mensaje.textContent = deshacer
            ? `El turno de ${turno.cliente}, ${turno.hora}, volvió a ` +
                'confirmado y ya no suma en el balance.'
            : `${datos.mensaje}: ${turno.cliente}, ${turno.hora}. `;

        if (estado === 'confirmado' && !deshacer) avisar(turno);
    } catch (error) {
        mensaje.textContent = error.message;
    }

    await cargar();
    boton.disabled = false;
}

const hoy = new Date();
fecha.value = [
    hoy.getFullYear(),
    String(hoy.getMonth() + 1).padStart(2, '0'),
    String(hoy.getDate()).padStart(2, '0')
].join('-');

fecha.addEventListener('change', () => {
    mensaje.textContent = '';
    cargar();
});

cargar();

// Traer reservas nuevas cada minuto, solo con la pantalla a la vista
setInterval(() => {
    if (!document.hidden) cargar();
}, 60 * 1000);

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) cargar();
});
