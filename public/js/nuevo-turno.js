// Turno que carga el dueño. Usa selector.js y consultar, cargar y fecha de
// agenda.js
const nuevo = Object.fromEntries(
    ['nombre', 'telefono', 'barbero', 'servicio', 'tira', 'fecha', 'horario']
        .map((campo) => [campo, document.getElementById(`nuevo-${campo}`)])
);
const panelNuevo = document.getElementById('nuevo');
const formNuevo = document.getElementById('form-nuevo');
const mensajeNuevo = document.getElementById('mensaje-nuevo');
let barberosNuevo = [];
let serviciosNuevo = [];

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
        mensajeNuevo.textContent = error.message;
    }
}

panelNuevo.addEventListener('toggle', () => {
    if (!panelNuevo.open) return;

    nuevo.fecha.min = fechaLocal(new Date());
    nuevo.fecha.value ||= nuevo.fecha.min;
    mostrarTira(nuevo.tira, nuevo.fecha);
    mensajeNuevo.textContent = '';

    conMensaje(async () => {
        const [barberos, servicios] = await Promise.all([
            consultar('/api/barberos'), consultar('/api/servicios')
        ]);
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

    const boton = formNuevo.querySelector('button');
    const hora = elegido('horario');
    const dia = nuevo.fecha.value;
    const nombre = nuevo.nombre.value.trim();

    // Sin horarios libres no hay ninguna opción para validar
    if (!hora) {
        mensajeNuevo.textContent = 'Elegí un horario.';
        return;
    }

    boton.disabled = true;

    await conMensaje(async () => {
        await consultar('/api/turnos/panel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre,
                telefono: nuevo.telefono.value.trim(),
                barbero_id: Number(elegido('barbero')),
                servicio_id: Number(elegido('servicio')),
                fecha: dia,
                horario: hora
            })
        });

        mensajeNuevo.textContent = `Turno guardado: ${nombre}, ` +
            `${nombreDia(dia, { day: 'numeric', month: 'numeric' })} ` +
            `a las ${hora}. Ya está en la agenda de ese día.`;
        nuevo.nombre.value = '';
        nuevo.telefono.value = '';

        // La agenda pasa al día del turno, para verlo y avisar por WhatsApp
        fecha.value = dia;
        await cargar();
    });

    // El horario elegido ya no está libre, se haya guardado o no
    await conMensaje(llenarHorarios);
    boton.disabled = false;
});
