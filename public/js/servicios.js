const formulario = el('form-servicio');
const mensaje = el('mensaje');
const pesos = new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS', trailingZeroDisplay: 'stripIfInteger'
});

let idEdicion = null;

function mostrarFormulario(servicio) {
    // Al agregar queda abierto, para cargar varios seguidos
    if (servicio || idEdicion) el('panel-formulario').open = Boolean(servicio);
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
    lista.replaceChildren(...servicios.map((servicio) => nodo('li', 'ficha',
        iconoServicio(servicio.nombre),
        nodo('div', 'quien',
            nodo('strong', 'nombre', servicio.nombre),
            nodo('div', 'detalle',
                nodo('span', 'precio', pesos.format(servicio.precio)),
                nodo('span', 'dato', icono('reloj'), `${servicio.duracion} min`)
            )),
        nodo('div', 'acciones',
            crearBoton('Editar', `Editar ${servicio.nombre}`, (evento) => {
                botonEdicion = evento.currentTarget;
                avisar(mensaje, '');
                mostrarFormulario(servicio);
            }),
            crearBoton('Eliminar', `Eliminar ${servicio.nombre}`,
                (evento) => eliminar(servicio, evento.currentTarget),
                'eliminar'))
    )));

    if (servicios.length === 0) {
        listaVacia(lista, 'tijera',
            'Todavía no hay servicios. Agregá el primero arriba.');
    }
}

async function eliminar(servicio, boton) {
    if (!await confirmar(`¿Eliminar el servicio ${servicio.nombre}?`,
        'No se puede deshacer.', 'Sí, eliminar', 'No, lo mantengo',
        { dibujo: 'eliminar' })) return;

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
        const editando = idEdicion !== null;
        mostrarFormulario();
        await cargar();
        if (editando) el('panel-formulario').querySelector('summary').focus();
        return `Servicio guardado: ${nombre}`;
    });
});

alCerrarEdicion(
    el('panel-formulario'), () => idEdicion !== null, () => mostrarFormulario()
);

conReintento(mensaje, cargar);
