const formulario = document.getElementById('form-cliente');
const lista = document.getElementById('lista-clientes');
const mensaje = document.getElementById('mensaje');
const cancelar = document.getElementById('cancelar');
const guardar = document.getElementById('guardar');
const titulo = document.getElementById('titulo-formulario');

let idEdicion = null;

// Obtener clientes de Neon
async function cargarClientes() {
    try {
        const respuesta = await fetch('/api/clientes');

        if (respuesta.status === 401) {
            location.href = '/login.html';
            return;
        }

        if (!respuesta.ok) {
            throw new Error('No se pudieron cargar los clientes');
        }

        const clientes = await respuesta.json();

        lista.replaceChildren();

        if (clientes.length === 0) {
            const fila = lista.insertRow();
            const celda = fila.insertCell();

            celda.colSpan = 5;
            celda.textContent = 'Todavía no hay clientes registrados.';
            return;
        }

        clientes.forEach(cliente => {
            const fila = lista.insertRow();

            fila.insertCell().textContent = cliente.id;
            fila.insertCell().textContent = cliente.nombre;
            fila.insertCell().textContent = cliente.apellido;
            fila.insertCell().textContent = cliente.telefono || '-';

            const acciones = fila.insertCell();
            acciones.className = 'acciones';

            const editar = document.createElement('button');
            editar.textContent = 'Editar';
            editar.onclick = () => editarCliente(cliente);

            const eliminar = document.createElement('button');
            eliminar.textContent = 'Eliminar';
            eliminar.className = 'eliminar';
            eliminar.onclick = () => eliminarCliente(cliente.id);

            acciones.append(editar, eliminar);
        });
    } catch (error) {
        mensaje.textContent = error.message;
    }
}

// Registrar o actualizar cliente
formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const cliente = {
        nombre: document.getElementById('nombre').value.trim(),
        apellido: document.getElementById('apellido').value.trim(),
        telefono: document.getElementById('telefono').value.trim()
    };

    const editando = idEdicion !== null;

    const url = editando
        ? `/api/clientes/${idEdicion}`
        : '/api/clientes';

    try {
        guardar.disabled = true;

        const respuesta = await fetch(url, {
            method: editando ? 'PUT' : 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(cliente)
        });

        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(datos.error || 'Error al guardar');
        }

        limpiarFormulario();

        mensaje.textContent = editando
            ? 'Cliente actualizado correctamente.'
            : 'Cliente registrado correctamente.';

        await cargarClientes();

    } catch (error) {
        mensaje.textContent = error.message;
    } finally {
        guardar.disabled = false;
    }
});

// Cargar los datos en el formulario
function editarCliente(cliente) {
    idEdicion = cliente.id;

    document.getElementById('nombre').value = cliente.nombre;
    document.getElementById('apellido').value = cliente.apellido;
    document.getElementById('telefono').value = cliente.telefono || '';

    titulo.textContent = 'Editar cliente';
    guardar.textContent = 'Guardar cambios';
    cancelar.hidden = false;

    mensaje.textContent = '';
    document.getElementById('nombre').focus();
}

// Eliminar cliente
async function eliminarCliente(id) {
    if (!confirm('¿Seguro que querés eliminar este cliente?')) {
        return;
    }

    try {
        const respuesta = await fetch(`/api/clientes/${id}`, {
            method: 'DELETE'
        });

        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(datos.error || 'Error al eliminar');
        }

        if (idEdicion === id) {
            limpiarFormulario();
        }

        mensaje.textContent = datos.mensaje;
        await cargarClientes();

    } catch (error) {
        mensaje.textContent = error.message;
    }
}

// Volver al modo registro
function limpiarFormulario() {
    formulario.reset();
    idEdicion = null;

    titulo.textContent = 'Registrar cliente';
    guardar.textContent = 'Guardar cliente';
    cancelar.hidden = true;
}

cancelar.addEventListener('click', limpiarFormulario);

document.getElementById('salir').addEventListener('click', async () => {
    try {
        const respuesta = await fetch('/api/auth/logout', { method: 'POST' });

        if (!respuesta.ok) throw new Error();

        location.href = '/login.html';
    } catch {
        mensaje.textContent = 'No se pudo cerrar la sesión';
    }
});

// Cargar clientes al abrir la página
cargarClientes();