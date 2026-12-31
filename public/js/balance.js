const plata = (campo) => (fila) => pesos.format(fila[campo]);
// La primera es la que se ve siempre en el celular; el resto se despliega
const BARBEROS = [
    ['Falta pagarle', plata('a_pagar')],
    ['Turnos', (fila) => fila.turnos],
    ['Cobrado', plata('cobrado')],
    ['Comisión', plata('comisiones')],
    ['Propinas', plata('propinas')],
    ['Saldo anterior', plata('anterior')],
    ['Adelantos y pagos', plata('pagado')]
];
const DIAS = [
    ['Turnos', (fila) => fila.turnos],
    ['Cobrado', plata('cobrado')],
    ['Comisión', plata('comisiones')],
    ['Gastos', plata('gastos')],
    ['Para la barbería', plata('barberia')]
];
const PAGOS = [
    ['Entró', plata('entro')],
    ['Salió', plata('salio')],
    ['Diferencia', plata('saldo')]
];
const TIPOS = { gasto: 'Gasto', adelanto: 'Adelanto', pago: 'Pago' };
// Lo que no es un número va marcado como palabra: se alinea a la izquierda
const MOVIMIENTOS = [
    ['Tipo', (fila) => TIPOS[fila.tipo], 'palabra'],
    ['Detalle', (fila) =>
        [fila.barbero, fila.detalle].filter(Boolean).join(': '), 'palabra'],
    ['Medio de pago', (fila) => MEDIOS[fila.medio], 'palabra'],
    ['Monto', plata('monto')],
    ['Acciones', (fila) => crearBoton(
        'Eliminar', `Eliminar ${descripcion(fila)}`,
        (evento) => eliminar(fila, evento.currentTarget), 'eliminar'
    )]
];

const descripcion = ({ tipo, monto, barbero, detalle }) =>
    `${tipo} de ${pesos.format(monto)}, ${barbero ?? detalle}`;

function crear(etiqueta, texto = '', clase = '') {
    const elemento = document.createElement(etiqueta);
    elemento.textContent = texto;
    elemento.className = clase;
    return elemento;
}

// Reparto de lo cobrado: una barra partida, con los montos como referencia
function mostrarTotal(total) {
    const partes = [
        ['Queda para la barbería', total.barberia, 'barberia'],
        ['Comisiones de los barberos', total.comisiones, 'comisiones'],
        ['Gastos', total.gastos, 'gastos']
    ];
    const lista = crear('dl', '', 'totales');
    const agregar = (titulo, valor, clase) => {
        const grupo = crear('div', '', clase);
        grupo.append(crear('dt', titulo), crear('dd', pesos.format(valor)));
        lista.append(grupo);
    };

    agregar('Cobrado', total.cobrado, 'cobrado');

    // Si se gastó más de lo que entró no hay partes de un total que mostrar
    if (total.cobrado > 0 && total.barberia >= 0) {
        const barra = crear('div', '', 'reparto');
        barra.setAttribute('aria-hidden', 'true');
        for (const [titulo, valor, clase] of partes) {
            if (valor <= 0) continue;
            const parte = crear('span', '', clase);
            parte.style.flexGrow = valor / total.cobrado;
            parte.title = `${titulo}: ${pesos.format(valor)} ` +
                `(${Math.round(valor / total.cobrado * 100)} %)`;
            barra.append(parte);
        }
        const grupo = crear('div', '', 'grafico');
        grupo.append(barra);
        lista.append(grupo);
    }

    partes.forEach((parte) => agregar(...parte));
    return lista;
}

// Lo cobrado cada día del mes, en columnas. La tabla de abajo tiene los números
function mostrarColumnas(dias, mes) {
    const [anio, numero] = mes.split('-').map(Number);
    const cantidad = new Date(anio, numero, 0).getDate();
    const porDia = new Map(dias.map((dia) => [Number(dia.fecha.slice(8)), dia]));
    const mayor = Math.max(...dias.map((dia) => dia.cobrado));
    const grafico = crear('div', '', 'columnas');
    grafico.setAttribute('role', 'img');
    grafico.setAttribute('aria-label',
        `Cobrado por día. El día más alto fue de ${pesos.format(mayor)}.`);

    const lectura = crear('p', '', 'lectura');
    const mostrarDia = (fecha, valor) => {
        lectura.replaceChildren(
            crear('span', `${nombreDia(fecha)}: `), crear('strong', pesos.format(valor))
        );
    };

    for (let n = 1; n <= cantidad; n++) {
        const valor = porDia.get(n)?.cobrado ?? 0;
        const fecha = `${mes}-${dosCifras(n)}`;
        const columna = crear('div', '', 'columna-dia');
        const barra = crear('span');
        barra.style.height = `${valor / mayor * 100}%`;
        columna.append(barra);
        if (n === 1 || n % 5 === 0) columna.dataset.dia = n;
        columna.addEventListener('pointerenter', () => mostrarDia(fecha, valor));
        columna.addEventListener('click', () => mostrarDia(fecha, valor));
        grafico.append(columna);
    }

    const mejor = dias.find((dia) => dia.cobrado === mayor);
    mostrarDia(mejor.fecha, mayor);
    lectura.prepend('El mejor día, ');

    const figura = crear('div', '', 'grafico-mes');
    figura.append(lectura, grafico);
    return figura;
}

// Con los renglones apilados el navegador deja de tratarla como
// tabla: los roles la conservan para un lector de pantalla
function mostrarTabla(primera, columnas, filas, nombre) {
    const conRol = (elemento, rol) => {
        elemento.setAttribute('role', rol);
        return elemento;
    };
    const tabla = conRol(crear('table', '', 'cifras'), 'table');
    const cabeza = conRol(tabla.createTHead(), 'rowgroup');
    const titulos = conRol(cabeza.insertRow(), 'row');
    titulos.append(...[[primera], ...columnas]
        .map(([titulo, , clase]) => {
            const celda = conRol(crear('th', titulo, clase), 'columnheader');
            celda.scope = 'col';
            return celda;
        }));

    const cuerpo = conRol(tabla.createTBody(), 'rowgroup');
    for (const fila of filas) {
        const renglon = conRol(cuerpo.insertRow(), 'row');
        const titular = conRol(
            crear('th', nombre(fila), primera === 'Día' ? 'fecha' : ''),
            'rowheader');
        titular.scope = 'row';
        renglon.append(titular);

        for (const [titulo, valor, clase = ''] of columnas) {
            const celda = conRol(renglon.insertCell(), 'cell');
            const contenido = valor(fila);
            celda.className = clase;
            celda.dataset.titulo = titulo;
            celda.append(contenido);
            // En el celular no se muestran los que están en cero
            if (contenido === 0 || contenido === pesos.format(0)) {
                celda.className = 'cero';
            }
        }
    }

    const contenedor = crear('div', '', 'tabla-contenedor');
    contenedor.append(tabla);
    apilarSiNoEntra(contenedor, tabla);
    return contenedor;
}

// En el celular siempre se apila; en pantallas más anchas, solo si las columnas
// no entran. Depende de los montos, por eso se mide
const ANCHO_CELULAR = 500;

function apilarSiNoEntra(contenedor, tabla) {
    // Se mira el ancho de un renglón vacío: apilar cambia el alto del contenedor
    const regla = crear('div');
    contenedor.prepend(regla);

    new ResizeObserver(() => {
        const ancho = regla.clientWidth;
        if (ancho === 0) return;
        tabla.classList.remove('apilada');
        tabla.classList.toggle('apilada',
            ancho <= ANCHO_CELULAR || tabla.offsetWidth > ancho);
    }).observe(regla);
}

// Apilada, la tabla muestra solo la primera columna hasta pedir el resto
function conDesglose(contenedor) {
    const tabla = contenedor.querySelector('table');
    const boton = crear('button', 'Ver el detalle', 'secundario ver-detalle');
    tabla.classList.add('resumida');
    boton.type = 'button';
    boton.setAttribute('aria-expanded', 'false');
    boton.addEventListener('click', () => {
        const resumida = tabla.classList.toggle('resumida');
        boton.setAttribute('aria-expanded', !resumida);
        boton.textContent = resumida ? 'Ver el detalle' : 'Ocultar el detalle';
    });
    contenedor.append(boton);
    return contenedor;
}

function plegar(titulo, contenido) {
    const detalles = crear('details', '', 'plegado');
    detalles.append(crear('summary', titulo), contenido);
    return detalles;
}

const nombreDia = (fecha) =>
    `${partesDia(fecha).semana.toLowerCase()} ${diaYMes(fecha)}`;

const crearAviso = (...contenido) =>
    nodo('p', 'aviso', icono('alerta'), nodo('span', '', ...contenido));

function avisos({ barberos, sin_completar: pasados }) {
    const lista = [];
    const sinComision = barberos.filter((b) => b.falta_comision);

    if (sinComision.length > 0) {
        const enlace = crear('a', 'Cargalo en Barberos');
        enlace.href = '/admin/barberos.html';
        lista.push(crearAviso(
            'Falta el porcentaje de comisión de ' +
            `${sinComision.map((b) => b.barbero).join(', ')}. `, enlace, '.'
        ));
    }

    if (pasados.length > 0) {
        const dias = [...new Set(pasados)].map(nombreDia).join('; ');
        const enlace = crear('a', 'la agenda');
        enlace.href = '/admin/';
        lista.push(crearAviso(
            pasados.length === 1
                ? 'Hay 1 turno que ya pasó y no está completado, así que no suma. '
                : `Hay ${pasados.length} turnos que ya pasaron y no están completados, ` +
                    'así que no suman. ',
            'Podés completar o cancelar desde ', enlace, `: ${dias}.`
        ));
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
        const agregar = (titulo, nota, ...tabla) => {
            if (tabla[2].length === 0) return;
            partes.push(crear('h3', titulo));
            if (nota) partes.push(crear('p', nota));
            partes.push(mostrarTabla(...tabla));
        };

        if (balance.total.turnos === 0) {
            partes.push(crear('p', 'No hay turnos completados.'));
        }

        const conMovimiento = balance.barberos.filter((fila) =>
            fila.turnos || fila.anterior || fila.pagado || fila.a_pagar);
        agregar('Por barbero',
            'Falta pagarle: comisión, propinas y saldo anterior, menos ' +
                'adelantos y pagos. Si es negativo, le pagaste de más y se ' +
                'descuenta de lo que gane después.',
            'Barbero', BARBEROS, conMovimiento, (fila) => fila.barbero);
        if (conMovimiento.length > 0) conDesglose(partes.at(-1));
        agregar('Por medio de pago',
            'Entró: cobros y propinas. Salió: gastos, adelantos y pagos.',
            'Medio de pago', PAGOS, balance.medios,
            (fila) => MEDIOS[fila.medio] ?? 'Sin indicar');
        agregar('Gastos, adelantos y pagos', '',
            'Día', MOVIMIENTOS, balance.movimientos,
            (fila) => nombreDia(fila.fecha));
        if (conDias) {
            if (balance.total.cobrado > 0) {
                partes.push(crear('h3', 'Cobrado por día'),
                    mostrarColumnas(balance.dias, periodo));
            }
            if (balance.dias.length > 0) {
                partes.push(plegar('Detalle por día', mostrarTabla(
                    'Día', DIAS, balance.dias, (fila) => nombreDia(fila.fecha)
                )));
            }
        }

        destino.replaceChildren(...partes);
    } catch (error) {
        if (periodo !== campo.value) return;

        // Sin esto quedarían a la vista los números del período anterior
        const aviso = crear('div');
        destino.replaceChildren(aviso);
        avisarFallo(aviso, error,
            () => cargar(campo, parametro, destino, conDias));
    }
}

const dosCifras = (numero) => String(numero).padStart(2, '0');
const hoy = new Date();
const claveMes = (dia) => `${dia.getFullYear()}-${dosCifras(dia.getMonth() + 1)}`;

el('fecha').value = `${claveMes(hoy)}-${dosCifras(hoy.getDate())}`;

// Lista propia: varios navegadores no tienen selector de mes
for (let atras = 0; atras < 24; atras++) {
    const mes = new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1);
    const nombre = mes.toLocaleDateString(
        'es-AR', { month: 'long', year: 'numeric' });
    el('mes').append(new Option(
        nombre[0].toUpperCase() + nombre.slice(1), claveMes(mes)));
}

const cargarDia = () => cargar(el('fecha'), 'fecha', el('balance-dia'), false);
const cargarMes = () => cargar(el('mes'), 'mes', el('balance-mes'), true);

el('fecha').addEventListener('change', cargarDia);
el('mes').addEventListener('change', cargarMes);
cargarDia();
cargarMes();

// Se ve un período por vez
mostrarOpciones(el('periodo'), 'periodo', [
    { valor: 'dia', cara: ['Día'] }, { valor: 'mes', cara: ['Mes'] }
], 'dia', (elegido) => {
    el('seccion-dia').hidden = elegido !== 'dia';
    el('seccion-mes').hidden = elegido !== 'mes';
});

async function eliminar(movimiento, boton) {
    if (!await confirmar(`¿Eliminar este ${movimiento.tipo}?`,
        `${descripcion(movimiento)}. No se puede deshacer.`,
        'Sí, eliminar', 'No, lo mantengo', { dibujo: 'eliminar' })) return;

    const liberar = ocupar(boton, el('mensaje'));
    let error;

    try {
        await consultar(`/api/balance/movimientos/${movimiento.id}`, 'DELETE');
    } catch (fallo) {
        error = fallo;
    }

    await Promise.all([cargarDia(), cargarMes()]);
    avisar(el('mensaje'),
        error ? error.message : `Se eliminó: ${descripcion(movimiento)}.`,
        error ? 'error' : 'exito');
    liberar();
}

const tipoElegido = () => valorElegido(el('form-movimiento'), 'tipo');

function mostrarTipos(elegido) {
    mostrarOpciones(el('mov-tipo'), 'tipo', [
        { valor: 'gasto', cara: [icono('gasto'), 'Gasto de la barbería'] },
        { valor: 'adelanto', cara: [icono('adelanto'), 'Adelanto a un barbero'] },
        { valor: 'pago', cara: [icono('efectivo'), 'Pago a un barbero'] }
    ], elegido, mostrarCampos);
}

function mostrarCampos() {
    const esGasto = tipoElegido() === 'gasto';
    el('etiqueta-barbero').hidden = esGasto;
    el('mov-barbero').hidden = esGasto;
    el('mov-barbero').required = !esGasto;
    el('mov-detalle').required = esGasto;
    el('etiqueta-detalle').textContent =
        esGasto ? 'En qué se gastó' : 'Detalle (opcional)';
}

async function cargarBarberos() {
    const barberos = await consultar('/api/barberos');
    el('mov-barbero').replaceChildren(
        new Option('Elegí el barbero', ''),
        ...barberos.map((b) => new Option(`${b.nombre} ${b.apellido}`, b.id))
    );
}

el('form-movimiento').addEventListener('submit', (evento) => {
    evento.preventDefault();
    const tipo = tipoElegido();
    const fecha = el('mov-fecha').value;

    conAviso(evento.submitter, el('mensaje-movimiento'), async () => {
        await consultar('/api/balance/movimientos', 'POST', {
            tipo,
            fecha,
            monto: Number(el('mov-monto').value),
            medio_pago: valorElegido(evento.target, 'medio'),
            detalle: el('mov-detalle').value,
            ...(tipo !== 'gasto' &&
                { barbero_id: Number(el('mov-barbero').value) })
        });

        // Queda listo para cargar otro del mismo tipo y día
        evento.target.reset();
        mostrarTipos(tipo);
        el('mov-fecha').value = fecha;
        await Promise.all([cargarDia(), cargarMes()]);
        return `${TIPOS[tipo]} guardado.`;
    });
});

mostrarMedios(el('mov-medio'), 'medio');
mostrarTipos('gasto');
el('mov-fecha').value = el('fecha').value;
mostrarCampos();
conReintento(el('mensaje-movimiento'), cargarBarberos);
