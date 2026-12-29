// Turno que carga el dueño. Usa consultar, cargar, fecha y fechaLocal de
// agenda.js
const nuevo = Object.fromEntries(
    ['nombre', 'telefono', 'barbero', 'servicio', 'fecha', 'horario']
        .map((campo) => [campo, document.getElementById(`nuevo-${campo}`)])
);
const panelNuevo = document.getElementById('nuevo');
const formNuevo = document.getElementById('form-nuevo');
const mensajeNuevo = document.getElementById('mensaje-nuevo');
let barberosNuevo = [];
let serviciosNuevo = [];

// Rellena un selector y conserva lo elegido si sigue disponible
function llenar(selector, vacio, opciones) {
    const elegido = selector.value;
    selector.replaceChildren(
        new Option(vacio, ''),
        ...opciones.map(([valor, texto]) => new Option(texto, valor))
    );
    selector.disabled = opciones.length === 0;

    if (opciones.some(([valor]) => String(valor) === elegido)) {
        selector.value = elegido;
    }
}

function llenarServicios() {
    const barbero = barberosNuevo.find((b) => b.id === Number(nuevo.barbero.value));

    llenar(
        nuevo.servicio,
        barbero ? 'Seleccioná un servicio' : 'Primero elegí un barbero',
        serviciosNuevo.filter((s) => barbero?.servicios.includes(s.id))
            .map((s) => [s.id, s.nombre])
    );
}

async function llenarHorarios() {
    const parametros = () => new URLSearchParams({
        barbero_id: nuevo.barbero.value,
        servicio_id: nuevo.servicio.value,
        fecha: nuevo.fecha.value
    }).toString();
    const pedido = parametros();
    let horas = [];
    let vacio = 'Elegí barbero, servicio y día';

    nuevo.horario.disabled = true;

    if (nuevo.barbero.value && nuevo.servicio.value && nuevo.fecha.value) {
        horas = await consultar(`/api/turnos/disponibles?${pedido}`);
        vacio = horas.length
            ? 'Seleccioná un horario' : 'No hay horarios disponibles';
    }

    // Si cambió la elección mientras cargaba, manda la carga más nueva
    if (pedido !== parametros()) return;

    llenar(nuevo.horario, vacio, horas.map((hora) => [hora, hora]));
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
    mensajeNuevo.textContent = '';

    conMensaje(async () => {
        const [barberos, servicios] = await Promise.all([
            consultar('/api/barberos'), consultar('/api/servicios')
        ]);
        serviciosNuevo = servicios;
        barberosNuevo = barberos.filter(
            (b) => b.activo && b.tiene_horario && b.servicios.length > 0
        );

        llenar(
            nuevo.barbero,
            barberosNuevo.length ? 'Seleccioná un barbero'
                : 'Ningún barbero tiene servicios y horario cargados',
            barberosNuevo.map((b) => [b.id, `${b.nombre} ${b.apellido}`])
        );
        llenarServicios();
        await llenarHorarios();
    });
});

nuevo.barbero.addEventListener('change', () => {
    llenarServicios();
    conMensaje(llenarHorarios);
});
nuevo.servicio.addEventListener('change', () => conMensaje(llenarHorarios));
nuevo.fecha.addEventListener('change', () => conMensaje(llenarHorarios));

formNuevo.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const boton = formNuevo.querySelector('button');
    const dia = nuevo.fecha.value;
    const hora = nuevo.horario.value;
    const nombre = nuevo.nombre.value.trim();
    boton.disabled = true;

    await conMensaje(async () => {
        await consultar('/api/turnos/panel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre,
                telefono: nuevo.telefono.value.trim(),
                barbero_id: Number(nuevo.barbero.value),
                servicio_id: Number(nuevo.servicio.value),
                fecha: dia,
                horario: hora
            })
        });

        mensajeNuevo.textContent = `Turno guardado: ${nombre}, ` +
            `${nombreDia(dia, { day: 'numeric', month: 'numeric' })} ` +
            `a las ${hora}. Ya está en la agenda de ese día.`;
        nuevo.nombre.value = '';
        nuevo.telefono.value = '';
        nuevo.horario.value = '';

        // La agenda pasa al día del turno, para verlo y avisar por WhatsApp
        fecha.value = dia;
        await cargar();
    });

    // El horario elegido ya no está libre, se haya guardado o no
    await conMensaje(llenarHorarios);
    boton.disabled = false;
});
