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
