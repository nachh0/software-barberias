// Pedidos y elementos que comparten las pantallas del panel. Usa selector.js y
// comun.js
const el = (id) => document.getElementById(id);

async function consultar(url, method = 'GET', datos) {
    try {
        return await pedir(url, {
            method,
            ...(datos && {
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(datos)
            })
        });
    } catch (error) {
        if (error.estado === 401) location.href = '/login.html';
        throw error;
    }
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
    const liberar = ocupar(boton, aviso);

    try {
        avisar(aviso, await tarea(), 'exito');
    } catch (error) {
        avisar(aviso, error.message, 'error');
    } finally {
        liberar();
    }
}

// Cerrar un formulario a mitad de una edición es lo mismo que cancelarla: si
// no, el botón seguiría diciendo "Editar" y no se podría agregar otro.
// `terminar` vuelve al modo agregar
let botonEdicion = null;

function alCerrarEdicion(panel, editando, terminar) {
    panel.addEventListener('toggle', () => {
        if (!panel.open && editando()) terminar();
    });
    el('cancelar').addEventListener('click', () => {
        terminar();
        botonEdicion?.focus();
    });
}
