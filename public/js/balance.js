const pesos = new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS', trailingZeroDisplay: 'stripIfInteger'
});
const COLUMNAS = [
    ['Turnos', (fila) => fila.turnos],
    ['Cobrado', (fila) => pesos.format(fila.cobrado)],
    ['Comisión', (fila) => pesos.format(fila.comisiones)],
    ['Para la barbería', (fila) => pesos.format(fila.barberia)]
];

function crear(etiqueta, texto = '', clase = '') {
    const elemento = document.createElement(etiqueta);
    elemento.textContent = texto;
    elemento.className = clase;
    return elemento;
}

function mostrarTotal(total) {
    const lista = crear('dl', '', 'totales');

    for (const [titulo, valor] of [
        ['Cobrado', total.cobrado],
        ['Comisiones de los barberos', total.comisiones],
        ['Queda para la barbería', total.barberia]
    ]) {
        const grupo = crear('div');
        grupo.append(crear('dt', titulo), crear('dd', pesos.format(valor)));
        lista.append(grupo);
    }

    return lista;
}

function mostrarTabla(primera, filas, nombre) {
    const tabla = crear('table', '', 'agenda cifras');
    const titulos = tabla.createTHead().insertRow();
    titulos.append(...[primera, ...COLUMNAS.map(([titulo]) => titulo)]
        .map((titulo) => crear('th', titulo)));

    const cuerpo = tabla.createTBody();
    for (const fila of filas) {
        const renglon = cuerpo.insertRow();
        renglon.insertCell().textContent = nombre(fila);

        for (const [titulo, valor] of COLUMNAS) {
            const celda = renglon.insertCell();
            celda.dataset.titulo = titulo;
            celda.textContent = valor(fila);
        }
    }

    return tabla;
}

const nombreDia = (fecha) =>
    // El mediodía evita que la zona horaria corra el día
    new Date(`${fecha}T12:00`).toLocaleDateString(
        'es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' }
    );

function avisos({ barberos, sin_completar: pasados }) {
    const lista = [];
    const sinComision = barberos.filter((b) => b.falta_comision);

    if (sinComision.length > 0) {
        const aviso = crear('p', '', 'aviso');
        const enlace = crear('a', 'Cargalo en Barberos');
        enlace.href = '/admin/barberos.html';
        aviso.append(
            'Falta el porcentaje de comisión de ' +
            `${sinComision.map((b) => b.barbero).join(', ')}. `, enlace, '.'
        );
        lista.push(aviso);
    }

    if (pasados.length > 0) {
        const dias = [...new Set(pasados)].map(nombreDia).join('; ');
        const aviso = crear('p', '', 'aviso');
        const enlace = crear('a', 'la agenda');
        enlace.href = '/admin/';
        aviso.append(
            pasados.length === 1
                ? 'Hay 1 turno que ya pasó y no está completado, así que no suma. '
                : `Hay ${pasados.length} turnos que ya pasaron y no están completados, ` +
                    'así que no suman. ',
            'Podés completar o cancelar desde ', enlace, `: ${dias}.`
        );
        lista.push(aviso);
    }

    return lista;
}

async function cargar(campo, parametro, destino, conDias) {
    const periodo = campo.value;
    if (!periodo) return;

    try {
        const balance =
            await consultar(`/api/balance?${parametro}=${periodo}`);

        // Si cambió el período mientras cargaba, manda la carga más nueva
        if (periodo !== campo.value) return;

        const partes = [mostrarTotal(balance.total), ...avisos(balance)];

        if (balance.total.turnos === 0) {
            partes.push(crear('p', 'No hay turnos completados.'));
        } else {
            partes.push(crear('h3', 'Por barbero'), mostrarTabla(
                'Barbero', balance.barberos, (fila) => fila.barbero));
            if (conDias) {
                partes.push(crear('h3', 'Por día'),
                    mostrarTabla('Día', balance.dias,
                        (fila) => nombreDia(fila.fecha)));
            }
        }

        destino.replaceChildren(...partes);
        el('mensaje').textContent = '';
    } catch (error) {
        // Sin esto quedarían a la vista los números del período anterior
        if (periodo === campo.value) destino.replaceChildren();
        el('mensaje').textContent = error.message;
    }
}

const dosCifras = (numero) => String(numero).padStart(2, '0');
const hoy = new Date();
const claveMes = (dia) => `${dia.getFullYear()}-${dosCifras(dia.getMonth() + 1)}`;

el('fecha').value = `${claveMes(hoy)}-${dosCifras(hoy.getDate())}`;

// Lista propia: varios navegadores no tienen selector de mes
for (let atras = 0; atras < 24; atras++) {
    const mes = new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1);
    el('mes').append(new Option(mes.toLocaleDateString(
        'es-AR', { month: 'long', year: 'numeric' }
    ), claveMes(mes)));
}

const cargarDia = () => cargar(el('fecha'), 'fecha', el('balance-dia'), false);
const cargarMes = () => cargar(el('mes'), 'mes', el('balance-mes'), true);

el('fecha').addEventListener('change', cargarDia);
el('mes').addEventListener('change', cargarMes);
cargarDia();
cargarMes();
