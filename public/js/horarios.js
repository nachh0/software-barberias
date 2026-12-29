const formulario = el('form-horarios');
const mensaje = el('mensaje');
const selector = el('barbero');

// La semana empieza el lunes; en la base, 0 = domingo
const DIAS = [
    [1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'],
    [5, 'Viernes'], [6, 'Sábado'], [0, 'Domingo']
];

let horarios = [];
let semana = {}; // día -> [[inicio, fin], ...]; vacío si no atiende
let elegido = '';
let hayCambios = false;

function campoHora(dia, intervalo, posicion, descripcion) {
    const campo = document.createElement('input');
    campo.type = 'time';
    campo.required = true;
    campo.value = intervalo[posicion];
    campo.setAttribute('aria-label', `${dia}, ${descripcion}`);
    campo.addEventListener('input', () => {
        intervalo[posicion] = campo.value;
        hayCambios = true;
    });
    return campo;
}

function cambiar(numero, intervalos) {
    semana[numero] = intervalos;
    hayCambios = true;
    mostrarSemana();
}

// Al marcar un día se copia el último cargado, para no repetir la carga
function horarioSugerido(numero) {
    const orden = DIAS.map(([n]) => n);
    const anteriores = orden.slice(0, orden.indexOf(numero)).reverse();
    const modelo = [...anteriores, ...orden].find((n) => semana[n].length > 0);

    return modelo === undefined
        ? [['09:00', '18:00']]
        : semana[modelo].map((intervalo) => [...intervalo]);
}

function crearDia([numero, nombre]) {
    const intervalos = semana[numero];
    const dia = document.createElement('div');
    dia.className = 'dia';

    const opcion = document.createElement('label');
    const casilla = document.createElement('input');
    opcion.className = 'opcion';
    casilla.type = 'checkbox';
    casilla.id = `dia-${numero}`;
    casilla.checked = intervalos.length > 0;
    casilla.addEventListener('change', () => {
        cambiar(numero, casilla.checked ? horarioSugerido(numero) : []);
        el(`dia-${numero}`).focus();
    });
    opcion.append(casilla, nombre);

    const detalle = document.createElement('div');
    detalle.className = 'intervalos';

    if (intervalos.length === 0) detalle.textContent = 'No atiende';

    intervalos.forEach((intervalo, i) => {
        const fila = document.createElement('div');
        fila.className = 'intervalo';
        fila.append(
            campoHora(nombre, intervalo, 0, 'desde'), 'a',
            campoHora(nombre, intervalo, 1, 'hasta')
        );

        if (intervalos.length > 1) {
            fila.append(crearBoton('Quitar',
                `Quitar el horario ${i + 1} del ${nombre.toLowerCase()}`,
                () => cambiar(numero, intervalos.filter((_, j) => j !== i)),
                'eliminar'));
        }

        detalle.append(fila);
    });

    if (intervalos.length > 0) {
        detalle.append(crearBoton('Agregar otro horario',
            `Agregar otro horario el ${nombre.toLowerCase()}`,
            () => cambiar(numero, [...intervalos, ['', '']]), 'secundario'));
    }

    dia.append(opcion, detalle);
    return dia;
}

function mostrarSemana() {
    el('dias').replaceChildren(...DIAS.map(crearDia));
}

function mostrarBarbero() {
    elegido = selector.value;
    semana = Object.fromEntries(DIAS.map(([numero]) => [
        numero,
        horarios
            .filter((h) => h.barbero_id === Number(elegido) &&
                h.dia_semana === numero)
            .map((h) => [h.hora_inicio, h.hora_fin])
    ]));
    hayCambios = false;
    el('todos').checked = false;
    mostrarSemana();
}

selector.addEventListener('change', () => {
    if (hayCambios && !confirm('Hay cambios sin guardar. ¿Descartarlos?')) {
        selector.value = elegido;
        return;
    }

    mensaje.textContent = '';
    mostrarBarbero();
});

formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();

    const barberos = el('todos').checked
        ? [...selector.options].map((opcion) => Number(opcion.value))
        : [Number(elegido)];

    if (barberos.length > 1 && !confirm(
        `Se reemplaza el horario de ${barberos.length} barberos. ¿Continuar?`
    )) {
        return;
    }

    conAviso(el('guardar'), mensaje, async () => {
        const datos = await consultar('/api/horarios', 'PUT', {
            barberos,
            horarios: DIAS.flatMap(([dia_semana]) => semana[dia_semana].map(
                ([hora_inicio, hora_fin]) =>
                    ({ dia_semana, hora_inicio, hora_fin })
            ))
        });
        horarios = await consultar('/api/horarios');
        mostrarBarbero();
        return datos.mensaje;
    });
});

window.addEventListener('beforeunload', (evento) => {
    if (hayCambios) evento.preventDefault();
});

async function iniciar() {
    const [todos, guardados] = await Promise.all([
        consultar('/api/barberos'), consultar('/api/horarios')
    ]);
    const activos = todos.filter((barbero) => barbero.activo);
    horarios = guardados;

    el('sin-barberos').hidden = activos.length > 0;
    formulario.hidden = activos.length === 0;
    if (activos.length === 0) return;

    selector.append(...activos.map((barbero) => new Option(
        `${barbero.nombre} ${barbero.apellido}`.trim(), barbero.id
    )));

    // Desde la lista de barberos se llega con uno elegido
    const pedido = new URLSearchParams(location.search).get('barbero');
    if (activos.some((barbero) => String(barbero.id) === pedido)) {
        selector.value = pedido;
    }

    mostrarBarbero();
}

iniciar().catch((error) => { mensaje.textContent = error.message; });
