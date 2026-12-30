const formulario = el('form-barbero');
const mensaje = el('mensaje');
const selector = el('barbero');

let servicios = [];
let enEdicion = null;

const nombreCompleto = (b) => `${b.nombre} ${b.apellido}`.trim();

// Un servicio sin porcentaje propio muestra el general en gris
function mostrarGeneral() {
    for (const campo of el('servicios').querySelectorAll('[data-servicio]')) {
        campo.placeholder = el('comision').value || 'General';
    }
}

function textoComision({ comision, comisiones }) {
    const porcentaje = (valor) => `${Number(valor).toLocaleString('es-AR')} %`;
    const propias = servicios.filter((s) => s.id in comisiones)
        .map((s) => `${s.nombre}: ${porcentaje(comisiones[s.id])}`);

    return [
        comision === null
            ? 'Sin comisión general' : `General: ${porcentaje(comision)}`,
        ...propias
    ].join('; ');
}

// Uno nuevo arranca con todos los servicios marcados
function mostrarFormulario(barbero) {
    // Al agregar queda abierto, para cargar varios seguidos
    if (barbero || enEdicion) el('panel-formulario').open = Boolean(barbero);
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
        const renglon = document.createElement('div');
        const opcion = document.createElement('label');
        const casilla = document.createElement('input');
        const propia = document.createElement('input');
        renglon.className = 'servicio';
        opcion.className = 'opcion';
        casilla.type = 'checkbox';
        casilla.value = id;
        casilla.checked = !barbero || barbero.servicios.includes(id);
        opcion.append(casilla, iconoServicio(nombre), nombre);

        propia.type = 'number';
        propia.min = 0;
        propia.max = 100;
        propia.step = 0.01;
        propia.inputMode = 'decimal';
        propia.value = barbero?.comisiones[id] ?? '';
        propia.disabled = !casilla.checked;
        propia.dataset.servicio = id;
        propia.setAttribute('aria-label',
            `Comisión de ${nombre} en %, vacío usa la general`);
        casilla.addEventListener('change', () => {
            propia.disabled = !casilla.checked;
        });

        renglon.append(opcion, propia, '%');
        return renglon;
    }));
    mostrarGeneral();
    el('sin-servicios').hidden = servicios.length > 0;

    el('titulo-formulario').textContent =
        barbero ? 'Editar barbero' : 'Agregar barbero';
    el('guardar').textContent = barbero ? 'Guardar cambios' : 'Agregar barbero';
    el('cancelar').hidden = !barbero;
}

function crearEstado(barbero) {
    if (!barbero.activo) {
        return nodo('span', 'estado cancelado', icono('cancelar'), 'Inactivo');
    }

    if (barbero.servicios.length === 0) {
        return nodo('span', 'estado pendiente', icono('alerta'),
            'No recibe reservas: falta asignarle servicios');
    }

    if (!barbero.tiene_horario) {
        const enlace = nodo('a', '', 'cargar su horario');
        enlace.href = `/admin/horarios.html?barbero=${barbero.id}`;
        return nodo('span', 'estado pendiente', icono('alerta'),
            nodo('span', '', 'No recibe reservas: falta ', enlace));
    }

    return nodo('span', 'estado confirmado', icono('confirmar'),
        'Recibe reservas');
}

function crearFicha(barbero) {
    const nombre = nombreCompleto(barbero);
    const realiza = servicios.filter((s) => barbero.servicios.includes(s.id));

    return nodo('li', barbero.activo ? 'ficha' : 'ficha inactiva',
        avatar(nombre),
        nodo('div', 'quien',
            nodo('strong', 'nombre', nombre),
            crearEstado(barbero),
            nodo('div', 'detalle',
                nodo('span', 'dato', icono('telefono'),
                    barbero.telefono || 'Sin teléfono'),
                nodo('span', 'dato', icono('porcentaje'),
                    textoComision(barbero))),
            nodo('div', 'detalle servicios', ...(realiza.length
                ? realiza.map((s) =>
                    nodo('span', 'dato', iconoServicio(s.nombre), s.nombre))
                : ['Sin servicios']))),
        nodo('div', 'acciones',
            crearBoton('Editar', `Editar a ${nombre}`, (evento) => {
                botonEdicion = evento.currentTarget;
                avisar(mensaje, '');
                mostrarFormulario(barbero);
            }),
            barbero.activo
                ? crearBoton('Desactivar', `Desactivar a ${nombre}`,
                    (evento) =>
                        cambiarActivo(barbero, false, evento.currentTarget),
                    'eliminar')
                : crearBoton('Activar', `Activar a ${nombre}`,
                    (evento) =>
                        cambiarActivo(barbero, true, evento.currentTarget)))
    );
}

async function cargarLista() {
    const barberos = await consultar('/api/barberos');
    const lista = el('lista');
    lista.replaceChildren(...barberos.map(crearFicha));

    if (barberos.length === 0) {
        listaVacia(lista, 'barberos',
            'Todavía no hay barberos. Agregá el primero arriba.');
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

async function cambiarActivo(barbero, activo, boton) {
    const nombre = nombreCompleto(barbero);

    if (!activo && !await confirmar(`¿Desactivar a ${nombre}?`,
        'Deja de recibir reservas y no puede entrar. Sus turnos ya ' +
            'reservados siguen en la agenda.',
        'Sí, desactivar', 'No, sigue activo', { dibujo: 'activar' }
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
        const propias = [...el('servicios').querySelectorAll('[data-servicio]')]
            .filter((campo) => !campo.disabled && campo.value !== '');
        const barbero = await consultar(
            enEdicion ? `/api/barberos/${enEdicion.id}` : '/api/barberos',
            enEdicion ? 'PUT' : 'POST',
            {
                nombre: el('nombre').value,
                apellido: el('apellido').value,
                telefono: el('telefono').value.trim(),
                comision: Number(el('comision').value),
                comisiones: Object.fromEntries(propias.map(
                    (campo) => [campo.dataset.servicio, Number(campo.value)]
                )),
                activo: enEdicion?.activo ?? true,
                servicios: [...elegidos].map((casilla) => Number(casilla.value))
            }
        );
        const editando = enEdicion !== null;
        mostrarFormulario();
        await actualizar();
        if (editando) el('panel-formulario').querySelector('summary').focus();
        return `Barbero guardado: ${nombreCompleto(barbero)}`;
    });
});

el('comision').addEventListener('input', mostrarGeneral);

alCerrarEdicion(
    el('panel-formulario'), () => enEdicion !== null, () => mostrarFormulario()
);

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

conReintento(mensaje, iniciar);
