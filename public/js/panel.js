// Nombre, logo y estado de la clave en el encabezado de todo el panel
async function cargarEncabezado() {
    const respuesta = await fetch('/api/barberia');

    if (respuesta.status === 401) {
        location.href = '/login.html';
        return null;
    }

    const barberia = await respuesta.json();
    if (!respuesta.ok) throw new Error(barberia.error);

    const paginaClave = '/admin/barberia.html';

    // Con la clave vencida, el dueño solo puede renovarla
    if (
        !barberia.activa && barberia.rol === 'dueno' &&
        location.pathname !== paginaClave
    ) {
        location.href = paginaClave;
        return null;
    }

    document.getElementById('nombre-barberia').textContent = barberia.nombre;

    const logo = document.getElementById('logo');
    logo.hidden = !barberia.tiene_logo;
    document.getElementById('sin-logo').hidden = barberia.tiene_logo;
    if (barberia.tiene_logo) {
        logo.src = `/api/barberia/logo/${barberia.slug}?v=${Date.now()}`;
    }

    return barberia;
}

// La página de la barbería la llama por su cuenta, para usar los datos
if (location.pathname !== '/admin/barberia.html') {
    cargarEncabezado().catch((error) => {
        document.getElementById('mensaje').textContent = error.message;
    });
}

// En el celular, las secciones que no entran en la barra se abren con "Más"
const botonMas = document.getElementById('mas');

if (botonMas) {
    const secciones = botonMas.parentElement;
    const abrir = (abierto) => {
        botonMas.setAttribute('aria-expanded', abierto);
        secciones.classList.toggle('abierta', abierto);
    };

    botonMas.addEventListener('click', () =>
        abrir(botonMas.getAttribute('aria-expanded') !== 'true'));
    document.addEventListener('click', (evento) => {
        if (!secciones.contains(evento.target)) abrir(false);
    });
    document.addEventListener('keydown', (evento) => {
        if (evento.key !== 'Escape') return;
        abrir(false);
    });

    // Marca "Más" cuando la sección abierta está ahí adentro
    botonMas.classList.toggle('actual',
        Boolean(document.querySelector('#mas-secciones [aria-current]')));
}
