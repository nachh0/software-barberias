// Turno que carga el dueño. Usa selector.js, comun.js, api.js y agenda.js
const nuevo = Object.fromEntries(
    ['nombre', 'telefono', 'barbero', 'servicio', 'tira', 'fecha', 'horario']
        .map((campo) => [campo, document.getElementById(`nuevo-${campo}`)])
);
const panelNuevo = document.getElementById('nuevo');
const formNuevo = document.getElementById('form-nuevo');
const mensajeNuevo = document.getElementById('mensaje-nuevo');
let barberosNuevo = [];
let serviciosNuevo = [];
let clientes = [];

const elegido = (campo) => valorElegido(formNuevo, campo);

function llenarBarberos() {
    mostrarOpciones(nuevo.barbero, 'barbero', barberosNuevo.map((b) => {
        const nombre = `${b.nombre} ${b.apellido}`.trim();
        return {
            valor: b.id, cara: [avatar(nombre), b.nombre], etiqueta: nombre
        };
    }), elegido('barbero') || barberosNuevo[0]?.id, () => {
        llenarServicios();
        conMensaje(llenarHorarios);
    });
    document.getElementById('sin-barberos').hidden = barberosNuevo.length > 0;
}

// Se conserva el servicio elegido si el barbero también lo hace
function llenarServicios() {
    const barbero = barberosNuevo.find((b) => b.id === Number(elegido('barbero')));

    mostrarOpciones(nuevo.servicio, 'servicio',
        serviciosNuevo.filter((s) => barbero?.servicios.includes(s.id))
            .map((s) => ({
                valor: s.id,
                cara: [iconoServicio(s.nombre), s.nombre,
                    nodo('span', 'precio', pesos.format(s.precio))]
            })),
        elegido('servicio'), () => conMensaje(llenarHorarios));
}

async function llenarHorarios() {
    const parametros = () => new URLSearchParams({
        barbero_id: elegido('barbero'),
        servicio_id: elegido('servicio'),
        fecha: nuevo.fecha.value
    }).toString();
    const pedido = parametros();
    const completo = elegido('barbero') && elegido('servicio') &&
        nuevo.fecha.value;
    const anterior = elegido('horario');
    const horas = completo
        ? await consultar(`/api/turnos/disponibles?${pedido}`) : [];

    // Si cambió la elección mientras cargaba, manda la carga más nueva
    if (pedido !== parametros()) return;

    mostrarOpciones(nuevo.horario, 'horario',
        horas.map((hora) => ({ valor: hora, cara: [hora] })), anterior);

    const aviso = document.getElementById('sin-horarios');
    aviso.hidden = horas.length > 0;
    aviso.textContent = completo
        ? 'No hay horarios libres ese día.' : 'Elegí barbero, servicio y día.';
}

// Muestra el error de una tarea en el mensaje del formulario
async function conMensaje(tarea) {
    try {
        await tarea();
    } catch (error) {
        avisarNuevo(error.message);
    }
}

function avisarNuevo(texto) {
    avisar(mensajeNuevo, texto, 'error');
    mensajeNuevo.scrollIntoView({ block: 'nearest' });
}

// Desde un día sin turnos se carga el primero
function abrirNuevo(dia) {
    nuevo.fecha.value = dia;
    if (panelNuevo.open) nuevo.fecha.dispatchEvent(new Event('change'));
    panelNuevo.open = true;
    panelNuevo.scrollIntoView();
}

const nombreCliente = (c) => `${c.nombre} ${c.apellido}`.trim();

// Al elegir un cliente ya cargado se completa su celular. Escribir el mismo
// nombre y número evita que quede repetido
nuevo.nombre.addEventListener('input', () => {
    const iguales = clientes.filter(
        (c) => nombreCliente(c) === nuevo.nombre.value.trim());

    if (iguales.length === 1 && iguales[0].telefono) {
        nuevo.telefono.value = iguales[0].telefono;
        nuevo.telefono.dataset.sugerido = iguales[0].telefono;
    } else if (nuevo.telefono.value === nuevo.telefono.dataset.sugerido) {
        // El número era del cliente que se había elegido antes
        nuevo.telefono.value = '';
    }
});

panelNuevo.addEventListener('toggle', () => {
    if (!panelNuevo.open) return;

    nuevo.fecha.min = fechaLocal(new Date());
    nuevo.fecha.value ||= nuevo.fecha.min;
    mostrarTira(nuevo.tira, nuevo.fecha);
    avisar(mensajeNuevo, '');

    conMensaje(async () => {
        const [barberos, servicios, todos] = await Promise.all([
            consultar('/api/barberos'), consultar('/api/servicios'),
            consultar('/api/clientes')
        ]);
        clientes = todos;
        document.getElementById('clientes-conocidos').replaceChildren(
            ...clientes.map((c) =>
                new Option(c.telefono || '', nombreCliente(c))));
        serviciosNuevo = servicios;
        barberosNuevo = barberos.filter(
            (b) => b.activo && b.tiene_horario && b.servicios.length > 0
        );

        llenarBarberos();
        llenarServicios();
        await llenarHorarios();
    });
});

nuevo.fecha.addEventListener('change', () => {
    marcarTira(nuevo.tira, nuevo.fecha);
    conMensaje(llenarHorarios);
});

formNuevo.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const boton = evento.submitter;
    const hora = elegido('horario');
    const dia = nuevo.fecha.value;
    const nombre = nuevo.nombre.value.trim();

    // Sin horarios libres no hay ninguna opción para validar
    if (!hora) {
        avisarNuevo('Elegí un horario.');
        return;
    }

    avisar(mensajeNuevo, '');

    await conMensaje(async () => {
        const { id } = await mientras(boton, 'Guardando…', () =>
            consultar('/api/turnos/panel', 'POST', {
                nombre,
                telefono: nuevo.telefono.value.trim(),
                barbero_id: Number(elegido('barbero')),
                servicio_id: Number(elegido('servicio')),
                fecha: dia,
                horario: hora
            }));

        nuevo.nombre.value = '';
        nuevo.telefono.value = '';

        // La agenda pasa al día del turno, para verlo y avisar por WhatsApp
        fecha.value = dia;
        await actualizar();

        const guardado = turnosDelDia.find((turno) => turno.id === id);
        const ver = nodo('a', 'boton', icono('turnos'), 'Ver en la agenda');
        ver.href = '#titulo-dia';
        // Este aviso queda fijo arriba: se ve desde cualquier parte
        avisar(mensaje, `Turno guardado: ${nombre}, ${diaLargo(dia)} a las ` +
            `${hora}.`, 'exito', ver, ...(guardado?.whatsapp
            ? [enlaceAviso(guardado, 'confirmacion')] : []));
        nuevo.nombre.focus({ preventScroll: true });
    });

    // El horario elegido ya no está libre, se haya guardado o no
    await conMensaje(llenarHorarios);
});
