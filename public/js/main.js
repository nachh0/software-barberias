const formulario = document.getElementById('form-cliente');
const lista = document.getElementById('lista-clientes');
const mensaje = document.getElementById('mensaje');
const cancelar = document.getElementById('cancelar');
const guardar = document.getElementById('guardar');
const titulo = document.getElementById('titulo-formulario');

const panelFormulario = document.getElementById('panel-formulario');

let idEdicion = null;

function crearFicha(cliente) {
    const nombre = `${cliente.nombre} ${cliente.apellido}`.trim();
    const detalle = nodo('div', 'detalle');

    if (cliente.telefono) {
        const telefono = nodo('a', 'dato', icono('telefono'), cliente.telefono);
        telefono.href = `tel:${cliente.telefono}`;
        detalle.append(telefono);
    } else {
        detalle.append('Sin teléfono');
    }

    const editar = nodo('button', '', ...contenidoBoton('Editar'));
    editar.setAttribute('aria-label', `Editar a ${nombre}`);
    editar.onclick = () => editarCliente(cliente);

    const eliminar = nodo('button', 'eliminar', ...contenidoBoton('Eliminar'));
    eliminar.setAttribute('aria-label', `Eliminar a ${nombre}`);
    eliminar.onclick = () => eliminarCliente(cliente.id);

    return nodo('li', 'ficha', avatar(nombre),
        nodo('div', 'quien', nodo('strong', 'nombre', nombre), detalle),
        nodo('div', 'acciones', editar, eliminar));
}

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

        if (clientes.length === 0) {
            lista.replaceChildren(nodo('li', 'vacio', icono('clientes'),
                'Todavía no hay clientes registrados.'));
            return;
        }

        lista.replaceChildren(...clientes.map(crearFicha));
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
    panelFormulario.open = true;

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
    // Al agregar queda abierto, para cargar varios seguidos
    if (idEdicion !== null) panelFormulario.open = false;
    formulario.reset();
    idEdicion = null;

    titulo.textContent = 'Registrar cliente';
    guardar.textContent = 'Guardar cliente';
    cancelar.hidden = true;
}

cancelar.addEventListener('click', limpiarFormulario);

// Cargar clientes al abrir la página
cargarClientes();