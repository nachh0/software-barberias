// Plantillas de horario, en la pantalla de horarios. Usa selector.js,
// comun.js, api.js y horarios.js
const formPlantilla = el('form-plantilla');
const mensajePlantilla = el('mensaje-plantilla');
const formAplicar = el('form-aplicar');
const ventanaAplicar = el('aplicar');

let idPlantilla = null;
let intervalosPlantilla = [];
let porAplicar = null;

const escribirHoras = (intervalos) => unir(
    intervalos.map(([desde, hasta]) => `${desde} a ${hasta}`));

function unir(partes) {
    return partes.length < 2 ? partes.join('')
        : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}

// «lunes a viernes» si son seguidos; si no, uno por uno
function escribirSemana(dias) {
    const marcados = DIAS.map(([numero]) => dias.includes(numero));
    const nombres = DIAS.filter((_, i) => marcados[i])
        .map(([, nombre]) => nombre.toLowerCase());
    const primero = marcados.indexOf(true);
    const seguidos = marcados.lastIndexOf(true) - primero === nombres.length - 1;

    if (nombres.length === 7) return 'todos los días';
    return seguidos && nombres.length > 2
        ? `${nombres[0]} a ${nombres.at(-1)}` : unir(nombres);
}

function mostrarIntervalos() {
    el('horas-plantilla').replaceChildren(crearIntervalos(
        'Plantilla', intervalosPlantilla, (nuevos) => {
            intervalosPlantilla = nuevos;
            mostrarIntervalos();
        }
    ));
}

function mostrarPlantilla(plantilla) {
    // Al agregar queda abierto, para cargar varias seguidas
    if (plantilla || idPlantilla) {
        el('panel-plantilla').open = Boolean(plantilla);
    }
    idPlantilla = plantilla?.id ?? null;
    el('nombre-plantilla').value = plantilla?.nombre ?? '';

    const dias = plantilla?.dias ?? [1, 2, 3, 4, 5];
    el('dias-plantilla').replaceChildren(...DIAS.map(([numero, nombre]) => {
        const casilla = document.createElement('input');
        casilla.type = 'checkbox';
        casilla.value = numero;
        casilla.checked = dias.includes(numero);
        casilla.setAttribute('aria-label', nombre);
        return nodo('label', '', casilla,
            nodo('span', 'cara', nombre.slice(0, 3)));
    }));

    intervalosPlantilla = (plantilla?.horarios ?? [['09:00', '18:00']])
        .map((intervalo) => [...intervalo]);
    mostrarIntervalos();

    el('titulo-plantilla').textContent =
        plantilla ? 'Editar plantilla' : 'Nueva plantilla';
    el('guardar-plantilla').textContent =
        plantilla ? 'Guardar cambios' : 'Guardar plantilla';
    el('cancelar').hidden = !plantilla;
    if (plantilla) el('nombre-plantilla').focus();
}

async function cargarPlantillas() {
    const plantillas = await consultar('/api/plantillas');
    const lista = el('plantillas');
    lista.replaceChildren(...plantillas.map((plantilla) => {
        const { nombre, dias, horarios: horas } = plantilla;
        const semana = escribirSemana(dias);

        return nodo('li', 'ficha', icono('reloj'),
            nodo('div', 'quien',
                nodo('strong', 'nombre', nombre),
                nodo('div', 'detalle',
                    nodo('span', '', semana[0].toUpperCase() + semana.slice(1)),
                    nodo('span', '', escribirHoras(horas)))),
            nodo('div', 'acciones',
                crearBoton('Aplicar', `Aplicar ${nombre}`,
                    () => abrirAplicar(plantilla), 'destacado'),
                crearBoton('Editar', `Editar ${nombre}`, (evento) => {
                    botonEdicion = evento.currentTarget;
                    avisar(mensajePlantilla, '');
                    mostrarPlantilla(plantilla);
                }),
                crearBoton('Eliminar', `Eliminar ${nombre}`,
                    (evento) => eliminarPlantilla(
                        plantilla, evento.currentTarget),
                    'eliminar')));
    }));

    if (plantillas.length === 0) {
        listaVacia(lista, 'reloj',
            'Todavía no hay plantillas. Creá la primera abajo.');
    }
}

async function eliminarPlantilla({ id, nombre }, boton) {
    if (!await confirmar(`¿Eliminar la plantilla ${nombre}?`,
        'Los horarios donde ya la aplicaste no cambian.',
        'Sí, eliminar', 'No, la mantengo', { dibujo: 'eliminar' })) return;

    conAviso(boton, mensajePlantilla, async () => {
        const datos = await consultar(`/api/plantillas/${id}`, 'DELETE');
        if (idPlantilla === id) mostrarPlantilla();
        await cargarPlantillas();
        return datos.mensaje;
    });
}

formPlantilla.addEventListener('submit', (evento) => {
    evento.preventDefault();

    conAviso(el('guardar-plantilla'), mensajePlantilla, async () => {
        const dias = [...el('dias-plantilla').querySelectorAll(':checked')]
            .map((casilla) => Number(casilla.value));
        const error = errorDeIntervalos(intervalosPlantilla);
        if (dias.length === 0) throw new Error('Elegí al menos un día.');
        if (error) throw new Error(error[0].toUpperCase() + error.slice(1));

        const editando = idPlantilla !== null;
        const { nombre } = await consultar(
            editando ? `/api/plantillas/${idPlantilla}` : '/api/plantillas',
            editando ? 'PUT' : 'POST',
            {
                nombre: el('nombre-plantilla').value, dias,
                horarios: intervalosPlantilla
            }
        );
        mostrarPlantilla();
        el('panel-plantilla').open = false;
        await cargarPlantillas();
        el('titulo-plantilla').focus();
        return `Plantilla guardada: ${nombre}. Para usarla, tocá Aplicar.`;
    }).then(() => mensajePlantilla.scrollIntoView({ block: 'nearest' }));
});

function explicarAplicar() {
    const todos = valorElegido(formAplicar, 'donde') === 'todos';
    el('nota-aplicar').textContent =
        'Reemplaza el horario semanal ' + (todos || porAplicar.dias.length === 7
            ? 'completo.'
            : `de ${escribirSemana(porAplicar.dias)}. Los otros días quedan ` +
              'como están.') + ' Los turnos ya reservados no cambian.';
}

async function abrirAplicar(plantilla) {
    if (selector.options.length === 0) {
        avisar(mensajePlantilla,
            'Primero agregá un barbero activo para aplicarle el horario.',
            'error');
        return;
    }
    if (!await puedeDescartar()) return;

    porAplicar = plantilla;
    avisar(mensajePlantilla, '');
    avisar(el('mensaje-aplicar'), '');
    el('titulo-aplicar').textContent = `Aplicar ${plantilla.nombre}`;
    el('horas-aplicar').textContent = escribirHoras(plantilla.horarios);

    // Con los siete días en la plantilla no hay nada que elegir
    el('donde').hidden = plantilla.dias.length === 7;
    mostrarOpciones(el('opciones-dias'), 'donde', [
        { valor: 'plantilla', cara: [`Solo ${escribirSemana(plantilla.dias)}`] },
        { valor: 'todos', cara: ['Todos los días'] }
    ], 'plantilla', explicarAplicar);
    explicarAplicar();

    const barberos = [...selector.options].map(
        (opcion) => new Option(opcion.text, opcion.value));
    if (barberos.length > 1) {
        barberos.push(new Option('Todos los barberos activos', ''));
    }
    el('aplicar-barbero').replaceChildren(...barberos);
    el('aplicar-barbero').value = elegido;
    ventanaAplicar.showModal();
}

el('cerrar-aplicar').addEventListener('click', () => ventanaAplicar.close());

formAplicar.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const quien = el('aplicar-barbero');
    const todos = valorElegido(formAplicar, 'donde') === 'todos';
    const liberar = ocupar(el('confirmar-aplicar'));

    try {
        await consultar(`/api/plantillas/${porAplicar.id}/aplicar`, 'POST', {
            barberos: quien.value ? [Number(quien.value)]
                : [...selector.options].map(({ value }) => Number(value)),
            todos_los_dias: todos
        });
        horarios = await consultar('/api/horarios');
        // Arriba queda a la vista el horario de quien se eligió
        if (quien.value) selector.value = quien.value;
        mostrarBarbero();
        avisar(mensaje, '');
        ventanaAplicar.close();
        avisar(mensajePlantilla, `${porAplicar.nombre}, aplicada a ` +
            `${quien.value ? quien.selectedOptions[0].text : 'todos los barberos activos'}: ` +
            `${todos ? 'todos los días' : escribirSemana(porAplicar.dias)}.`,
            'exito');
        mensajePlantilla.scrollIntoView({ block: 'nearest' });
    } catch (error) {
        avisar(el('mensaje-aplicar'), error.message, 'error');
    } finally {
        liberar();
    }
});

alCerrarEdicion(
    el('panel-plantilla'), () => idPlantilla !== null, () => mostrarPlantilla()
);

mostrarPlantilla();
conReintento(mensajePlantilla, cargarPlantillas);
