const formulario = el('form-barbero');
const mensaje = el('mensaje');
const selector = el('barbero');

let servicios = [];
let enEdicion = null;

const nombreCompleto = (b) => `${b.nombre} ${b.apellido}`.trim();

// Uno nuevo arranca con todos los servicios marcados
function mostrarFormulario(barbero) {
    enEdicion = barbero || null;
    formulario.reset();

    if (barbero) {
        el('nombre').value = barbero.nombre;
        el('apellido').value = barbero.apellido;
        el('telefono').value = barbero.telefono || '';
        el('comision').value =
            barbero.comision === null ? '' : Number(barbero.comision);
        el('nombre').focus();
    }

    el('servicios').replaceChildren(...servicios.map(({ id, nombre }) => {
        const opcion = document.createElement('label');
        const casilla = document.createElement('input');
        opcion.className = 'opcion';
        casilla.type = 'checkbox';
        casilla.value = id;
        casilla.checked = !barbero || barbero.servicios.includes(id);
        opcion.append(casilla, nombre);
        return opcion;
    }));
    el('sin-servicios').hidden = servicios.length > 0;

    el('titulo-formulario').textContent =
        barbero ? 'Editar barbero' : 'Agregar barbero';
    el('guardar').textContent = barbero ? 'Guardar cambios' : 'Agregar barbero';
    el('cancelar').hidden = !barbero;
}

function mostrarEstado(celda, barbero) {
    if (!barbero.activo) {
        celda.textContent = 'Inactivo';
    } else if (barbero.servicios.length === 0) {
        celda.textContent = 'No recibe reservas: falta asignarle servicios';
    } else if (!barbero.tiene_horario) {
        const enlace = document.createElement('a');
        enlace.href = `/admin/horarios.html?barbero=${barbero.id}`;
        enlace.textContent = 'cargar su horario';
        celda.append('No recibe reservas: falta ', enlace);
    } else {
        celda.textContent = 'Recibe reservas';
    }
}

async function cargarLista() {
    const barberos = await consultar('/api/barberos');
    const lista = el('lista');
    lista.replaceChildren();

    if (barberos.length === 0) {
        filaVacia(lista, 6, 'Todavía no hay barberos. Agregá el primero arriba.');
    }

    for (const barbero of barberos) {
        const nombre = nombreCompleto(barbero);
        const fila = lista.insertRow();
        fila.insertCell().textContent = nombre;
        fila.insertCell().textContent = barbero.telefono || 'Sin teléfono';
        fila.insertCell().textContent = servicios
            .filter((s) => barbero.servicios.includes(s.id))
            .map((s) => s.nombre).join(', ') || 'Sin servicios';
        fila.insertCell().textContent = barbero.comision === null
            ? 'Sin comisión cargada'
            : `Comisión: ${Number(barbero.comision).toLocaleString('es-AR')} %`;
        mostrarEstado(fila.insertCell(), barbero);

        fila.insertCell().append(
            crearBoton('Editar', `Editar a ${nombre}`, () => {
                mensaje.textContent = '';
                mostrarFormulario(barbero);
            }),
            barbero.activo
                ? crearBoton('Desactivar', `Desactivar a ${nombre}`,
                    (evento) => cambiarActivo(barbero, false, evento.target),
                    'eliminar')
                : crearBoton('Activar', `Activar a ${nombre}`,
                    (evento) => cambiarActivo(barbero, true, evento.target))
        );
    }
}

async function cargarAccesos() {
    const barberos = await consultar('/api/usuarios/barberos');

    selector.replaceChildren(new Option('Elegí un barbero', ''));

    for (const { id, barbero, nombre_usuario } of barberos) {
        const opcion = new Option(
            `${barbero} (${nombre_usuario || 'sin acceso'})`, id
        );
        opcion.dataset.usuario = nombre_usuario || '';
        selector.append(opcion);
    }
}

const actualizar = () => Promise.all([cargarLista(), cargarAccesos()]);

function cambiarActivo(barbero, activo, boton) {
    const nombre = nombreCompleto(barbero);

    if (!activo && !confirm(
        `¿Desactivar a ${nombre}? Deja de recibir reservas y no puede ` +
        'entrar. Sus turnos ya reservados siguen en la agenda.'
    )) {
        return;
    }

    conAviso(boton, mensaje, async () => {
        const { apellido, telefono } = barbero;
        await consultar(`/api/barberos/${barbero.id}`, 'PUT',
            { nombre: barbero.nombre, apellido, telefono, activo });
        if (enEdicion?.id === barbero.id) mostrarFormulario();
        await actualizar();
        return `${nombre} está ${activo ? 'activo' : 'inactivo'}`;
    });
}

formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();

    conAviso(el('guardar'), mensaje, async () => {
        const elegidos = el('servicios').querySelectorAll('input:checked');
        const barbero = await consultar(
            enEdicion ? `/api/barberos/${enEdicion.id}` : '/api/barberos',
            enEdicion ? 'PUT' : 'POST',
            {
                nombre: el('nombre').value,
                apellido: el('apellido').value,
                telefono: el('telefono').value.trim(),
                comision: Number(el('comision').value),
                activo: enEdicion?.activo ?? true,
                servicios: [...elegidos].map((casilla) => Number(casilla.value))
            }
        );
        mostrarFormulario();
        await actualizar();
        return `Barbero guardado: ${nombreCompleto(barbero)}`;
    });
});

el('cancelar').addEventListener('click', () => mostrarFormulario());

selector.addEventListener('change', () => {
    el('usuario').value = selector.selectedOptions[0].dataset.usuario || '';
});

el('form-acceso').addEventListener('submit', (evento) => {
    evento.preventDefault();

    conAviso(el('guardar-acceso'), el('mensaje-acceso'), async () => {
        const datos = await consultar(
            `/api/usuarios/barberos/${selector.value}`, 'PUT',
            {
                nombre_usuario: el('usuario').value,
                password: el('password').value
            }
        );
        evento.target.reset();
        await cargarAccesos();
        return datos.mensaje;
    });
});

async function iniciar() {
    servicios = await consultar('/api/servicios');
    mostrarFormulario();
    await actualizar();
}

iniciar().catch((error) => { mensaje.textContent = error.message; });
