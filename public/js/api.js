// Pedidos y elementos que comparten las pantallas del panel. Usa selector.js
const el = (id) => document.getElementById(id);

async function consultar(url, method = 'GET', datos) {
    const respuesta = await fetch(url, {
        method,
        ...(datos && {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos)
        })
    });

    if (respuesta.status === 401) location.href = '/login.html';

    const contenido = await respuesta.json();
    if (!respuesta.ok) throw new Error(contenido.error);
    return contenido;
}

function crearBoton(texto, descripcion, accion, clase = '') {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.append(...contenidoBoton(texto));
    boton.className = clase;
    boton.setAttribute('aria-label', descripcion);
    boton.addEventListener('click', accion);
    return boton;
}

function listaVacia(lista, dibujo, texto) {
    lista.replaceChildren(nodo('li', 'vacio', icono(dibujo), texto));
}

// Ejecuta la tarea con el botón deshabilitado y muestra cómo salió
async function conAviso(boton, aviso, tarea) {
    boton.disabled = true;

    try {
        aviso.textContent = await tarea();
        aviso.className = 'exito';
    } catch (error) {
        aviso.textContent = error.message;
        aviso.className = 'error';
    } finally {
        boton.disabled = false;
    }
}
