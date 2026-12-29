const formulario = el('form-servicio');
const mensaje = el('mensaje');
const pesos = new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS', trailingZeroDisplay: 'stripIfInteger'
});

let idEdicion = null;

function mostrarFormulario(servicio) {
    idEdicion = servicio?.id ?? null;
    formulario.reset();

    if (servicio) {
        el('nombre').value = servicio.nombre;
        el('precio').value = Number(servicio.precio);
        el('duracion').value = servicio.duracion;
        el('nombre').focus();
    }

    el('titulo-formulario').textContent =
        servicio ? 'Editar servicio' : 'Agregar servicio';
    el('guardar').textContent =
        servicio ? 'Guardar cambios' : 'Agregar servicio';
    el('cancelar').hidden = !servicio;
}

async function cargar() {
    const servicios = await consultar('/api/servicios');
    const lista = el('lista');
    lista.replaceChildren();

    if (servicios.length === 0) {
        filaVacia(lista, 4, 'Todavía no hay servicios. Agregá el primero arriba.');
    }

    for (const servicio of servicios) {
        const fila = lista.insertRow();
        fila.insertCell().textContent = servicio.nombre;
        fila.insertCell().textContent = pesos.format(servicio.precio);
        fila.insertCell().textContent = `${servicio.duracion} min`;
        fila.insertCell().append(
            crearBoton('Editar', `Editar ${servicio.nombre}`, () => {
                mensaje.textContent = '';
                mostrarFormulario(servicio);
            }),
            crearBoton('Eliminar', `Eliminar ${servicio.nombre}`,
                (evento) => eliminar(servicio, evento.target), 'eliminar')
        );
    }
}

function eliminar(servicio, boton) {
    if (!confirm(`¿Eliminar el servicio ${servicio.nombre}?`)) return;

    conAviso(boton, mensaje, async () => {
        const datos = await consultar(`/api/servicios/${servicio.id}`, 'DELETE');
        if (idEdicion === servicio.id) mostrarFormulario();
        await cargar();
        return datos.mensaje;
    });
}

formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();

    conAviso(el('guardar'), mensaje, async () => {
        const { nombre } = await consultar(
            idEdicion ? `/api/servicios/${idEdicion}` : '/api/servicios',
            idEdicion ? 'PUT' : 'POST',
            {
                nombre: el('nombre').value,
                precio: Number(el('precio').value),
                duracion: Number(el('duracion').value)
            }
        );
        mostrarFormulario();
        await cargar();
        return `Servicio guardado: ${nombre}`;
    });
});

el('cancelar').addEventListener('click', () => mostrarFormulario());

cargar().catch((error) => { mensaje.textContent = error.message; });
