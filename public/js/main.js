// Clientes. Usa selector.js, comun.js y api.js
const formulario = el('form-cliente');
const mensaje = el('mensaje');
const panelFormulario = el('panel-formulario');
const buscar = el('buscar');

let clientes = [];
let idEdicion = null;

const nombreCompleto = (c) => `${c.nombre} ${c.apellido}`.trim();

// Sin acentos ni mayúsculas, para encontrar "Pérez" escribiendo "perez"
const simple = (texto) => texto.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function crearFicha(cliente) {
    const nombre = nombreCompleto(cliente);
    const detalle = nodo('div', 'detalle');

    if (cliente.telefono) {
        const telefono = nodo('a', 'dato', icono('telefono'), cliente.telefono);
        telefono.href = `tel:${cliente.telefono}`;
        detalle.append(telefono);
    } else {
        detalle.append('Sin teléfono');
    }

    return nodo('li', 'ficha', avatar(nombre),
        nodo('div', 'quien', nodo('strong', 'nombre', nombre), detalle),
        nodo('div', 'acciones',
            crearBoton('Editar', `Editar a ${nombre}`, (evento) => {
                botonEdicion = evento.currentTarget;
                avisar(mensaje, '');
                mostrarFormulario(cliente);
            }),
            crearBoton('Eliminar', `Eliminar a ${nombre}`,
                (evento) => eliminar(cliente, evento.currentTarget),
                'eliminar')));
}

function mostrarClientes() {
    const texto = simple(buscar.value.trim());
    const cifras = texto.replace(/\D/g, '');
    const lista = el('lista-clientes');
    const hallados = clientes.filter((c) =>
        simple(nombreCompleto(c)).includes(texto) ||
        (cifras && !/[a-z]/.test(texto) &&
            (c.telefono || '').replace(/\D/g, '').includes(cifras)));

    el('buscador').hidden = clientes.length === 0;
    el('cantidad').textContent = texto
        ? `${hallados.length} de ${clientes.length}` : '';
    lista.replaceChildren(...hallados.map(crearFicha));

    if (hallados.length === 0) {
        listaVacia(lista, 'clientes', clientes.length === 0
            ? 'Todavía no hay clientes registrados.'
            : 'Ningún cliente tiene ese nombre o teléfono.');
    }
}

async function cargar() {
    clientes = await consultar('/api/clientes');
    mostrarClientes();
}

buscar.addEventListener('input', mostrarClientes);

// Sin cliente vuelve al modo registro
function mostrarFormulario(cliente) {
    // Al agregar queda abierto, para cargar varios seguidos
    if (cliente || idEdicion !== null) panelFormulario.open = Boolean(cliente);
    idEdicion = cliente?.id ?? null;
    formulario.reset();

    if (cliente) {
        el('nombre').value = cliente.nombre;
        el('apellido').value = cliente.apellido;
        el('telefono').value = cliente.telefono || '';
        el('nombre').focus();
    }

    el('titulo-formulario').textContent =
        cliente ? 'Editar cliente' : 'Registrar cliente';
    el('guardar').textContent = cliente ? 'Guardar cambios' : 'Guardar cliente';
    el('cancelar').hidden = !cliente;
}

formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    const editando = idEdicion !== null;

    conAviso(el('guardar'), mensaje, async () => {
        await consultar(
            editando ? `/api/clientes/${idEdicion}` : '/api/clientes',
            editando ? 'PUT' : 'POST',
            {
                nombre: el('nombre').value.trim(),
                apellido: el('apellido').value.trim(),
                telefono: el('telefono').value.trim()
            }
        );
        mostrarFormulario();
        await cargar();
        if (editando) panelFormulario.querySelector('summary').focus();
        return editando
            ? 'Cliente actualizado correctamente.'
            : 'Cliente registrado correctamente.';
    });
});

async function eliminar(cliente, boton) {
    if (!await confirmar(`¿Eliminar a ${nombreCompleto(cliente)}?`,
        'No se puede deshacer.', 'Sí, eliminar', 'No, lo mantengo',
        { dibujo: 'eliminar' })) return;

    conAviso(boton, mensaje, async () => {
        const datos = await consultar(`/api/clientes/${cliente.id}`, 'DELETE');
        if (idEdicion === cliente.id) mostrarFormulario();
        await cargar();
        return datos.mensaje;
    });
}

alCerrarEdicion(panelFormulario, () => idEdicion !== null,
    () => mostrarFormulario());
conReintento(mensaje, cargar);
