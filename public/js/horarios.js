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

function campoHora(titulo, intervalo, posicion, descripcion, alEscribir) {
    const campo = document.createElement('input');
    campo.type = 'time';
    campo.required = true;
    campo.value = intervalo[posicion];
    campo.setAttribute('aria-label', `${titulo}, ${descripcion}`);
    campo.addEventListener('input', () => {
        intervalo[posicion] = campo.value;
        alEscribir?.();
    });
    return campo;
}

// Un renglón por intervalo, con Quitar y Agregar. `titulo` es de quién son, para
// un lector de pantalla. También lo usan las plantillas
function crearIntervalos(titulo, intervalos, cambiar, alEscribir) {
    const detalle = nodo('div', 'intervalos');

    intervalos.forEach((intervalo, i) => {
        const fila = nodo('div', 'intervalo',
            campoHora(titulo, intervalo, 0, 'desde', alEscribir),
            nodo('span', '', 'a'),
            campoHora(titulo, intervalo, 1, 'hasta', alEscribir));

        if (intervalos.length > 1) {
            fila.append(crearBoton('Quitar',
                `Quitar el horario ${i + 1}, ${titulo.toLowerCase()}`,
                () => cambiar(intervalos.filter((_, j) => j !== i)),
                'eliminar'));
        }

        detalle.append(fila);
    });

    detalle.append(crearBoton('Agregar otro horario',
        `Agregar otro horario, ${titulo.toLowerCase()}`,
        () => cambiar([...intervalos, ['', '']]), 'secundario'));
    return detalle;
}

function errorDeIntervalos(intervalos) {
    const orden = [...intervalos].sort(([a], [b]) => a.localeCompare(b));

    if (orden.some(([desde, hasta]) => desde >= hasta)) {
        return 'el horario tiene que terminar después de empezar.';
    }

    return orden.some(([desde], i) => i && desde < orden[i - 1][1])
        ? 'los horarios se superponen.' : '';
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
    dia.dataset.dia = numero;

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

    dia.append(opcion, intervalos.length === 0
        ? nodo('div', 'intervalos', 'No atiende')
        : crearIntervalos(nombre, intervalos,
            (nuevos) => cambiar(numero, nuevos),
            () => { hayCambios = true; }));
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

const puedeDescartar = async () => !hayCambios || confirmar(
    '¿Descartar los cambios?',
    'Cambiaste horarios de este barbero y no los guardaste.',
    'Sí, descartar', 'No, seguir editando', { dibujo: 'eliminar' }
);

selector.addEventListener('change', async () => {
    const pedido = selector.value;

    // Mientras se pregunta, el nombre y los horarios son del mismo barbero
    selector.value = elegido;
    if (!await puedeDescartar()) return;
    selector.value = pedido;

    avisar(mensaje, '');
    mostrarBarbero();
});

// Dice qué día está mal, lo marca y lo lleva a la vista
function diaConError() {
    for (const [numero, nombre] of DIAS) {
        const error = errorDeIntervalos(semana[numero]);
        const fila = document.querySelector(`[data-dia="${numero}"]`);

        if (!error) {
            fila.classList.remove('con-error');
            continue;
        }

        fila.classList.add('con-error');
        fila.scrollIntoView({ block: 'center' });
        fila.querySelector('input[type="time"]').focus({ preventScroll: true });
        return `${nombre}: ${error}`;
    }
}

formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const error = diaConError();
    if (error) {
        avisar(mensaje, error, 'error');
        return;
    }

    const barberos = el('todos').checked
        ? [...selector.options].map((opcion) => Number(opcion.value))
        : [Number(elegido)];

    if (barberos.length > 1 && !await confirmar(
        `¿Reemplazar el horario de ${barberos.length} barberos?`,
        'Todos los barberos activos quedan con este mismo horario.',
        'Sí, reemplazar', 'No, volver',
        { dibujo: 'confirmar', clase: 'destacado' }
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

    el('espera-semana')?.remove();
    el('sin-barberos').hidden = activos.length > 0;
    formulario.hidden = activos.length === 0;
    if (activos.length === 0) return;

    selector.replaceChildren(...activos.map((barbero) => new Option(
        `${barbero.nombre} ${barbero.apellido}`.trim(), barbero.id
    )));

    // Desde la lista de barberos se llega con uno elegido
    const pedido = new URLSearchParams(location.search).get('barbero');
    if (activos.some((barbero) => String(barbero.id) === pedido)) {
        selector.value = pedido;
    }

    mostrarBarbero();
}

conReintento(mensaje, iniciar);
