// Usa selector.js, comun.js, api.js y, en el panel del dueño, dinero.js
const mensaje = el('mensaje');
const fecha = el('fecha');
const tira = el('tira');
const cobro = el('cobro');
const soloLectura = 'soloLectura' in document.body.dataset;
const mostrado = {};
const abiertos = new Set(); // turnos con "Más" desplegado
let pendientes = [];
const diasAbiertos = {}; // de los turnos por confirmar
let turnosDelDia = [];
let cantidades = [];
let barberosActivos = [];
let turnoACobrar;
let falloAlActualizar = false;

// El dueño que también corta puede ver solo lo suyo. Queda elegido en ese
// celular o computadora
const FILTRO = 'agenda-barbero';
let filtro = '';

const esDelFiltro = (turno) => !filtro || turno.barbero_id === Number(filtro);

// En la computadora va directo a WhatsApp Web; wa.me abre la aplicación en
// el celular, pero en la computadora muestra antes una página intermedia
function urlWhatsapp(url) {
    if (matchMedia('(pointer: coarse)').matches) return url;

    return url
        .replace('https://wa.me/', 'https://web.whatsapp.com/send?phone=')
        .replace('?text=', '&text=');
}

function enlaceWhatsapp(turno, texto, url) {
    const enlace = document.createElement('a');
    enlace.href = urlWhatsapp(url);
    enlace.target = '_blank';
    enlace.rel = 'noopener';
    enlace.className = 'boton whatsapp';
    enlace.append(...contenidoBoton(texto));
    enlace.setAttribute(
        'aria-label', `${texto} por WhatsApp: ${turno.cliente}, ${turno.hora}`
    );
    return enlace;
}

// Al abrir el mensaje queda anotado cuándo: si llegó a enviarse no se sabe
function enlaceAviso(turno, aviso) {
    const [texto, hecho, url, abierto] = aviso === 'confirmacion'
        ? ['Enviar confirmación', 'Confirmación abierta', turno.whatsapp,
            turno.confirmacion_abierta]
        : ['Enviar recordatorio', 'Recordatorio abierto', turno.recordatorio,
            turno.recordatorio_abierto];
    const enlace = enlaceWhatsapp(turno, texto, url);

    if (abierto) {
        const [dia, hora] = abierto.split(' ');
        const cuando = dia === fechaLocal(new Date())
            ? hora : `el ${nombreDia(dia, { day: 'numeric', month: 'numeric' })}`;
        enlace.replaceChildren(icono('completado'), `${hecho} ${cuando}`);
        enlace.setAttribute('aria-label',
            `${hecho} ${cuando}. Volver a abrir el mensaje para ` +
            `${turno.cliente}, ${turno.hora}`);
    }

    enlace.addEventListener('click', async () => {
        try {
            await consultar(`/api/turnos/${turno.id}/aviso`, 'PATCH', { aviso });
            await cargar();
        } catch {
            // El mensaje se abrió igual; solo falta la marca
        }
    });
    return enlace;
}

// El mediodía evita que la zona horaria corra el día
function nombreDia(dia, formato) {
    return new Date(`${dia}T12:00`).toLocaleDateString('es-AR', formato);
}

const diaLargo = (dia) =>
    nombreDia(dia, { weekday: 'long', day: 'numeric', month: 'long' });

// Sin cambios no se redibuja: así no se pierde el foco al actualizar
function cambio(zona, ...contenido) {
    const nuevo = JSON.stringify(contenido);
    if (mostrado[zona] === nuevo) return false;
    mostrado[zona] = nuevo;
    return true;
}

const yaPaso = (turno) => ['completado', 'cancelado'].includes(turno.estado);

// Lo que falta atender queda a la vista. Lo atendido se pliega, y en el día de
// hoy una marca separa lo que ya tendría que haber empezado
function mostrarDia(turnos) {
    const ahora = new Date();
    const hoy = fecha.value === fechaLocal(ahora);
    const hora = ahora.toTimeString().slice(0, 5);
    const siguiente = turnos.find((t) => !yaPaso(t) && t.hora > hora)?.id;

    if (!cambio('dia', fecha.value, filtro, turnos, hoy && siguiente)) return;

    const pasados = turnos.filter(yaPaso);
    const faltan = turnos.filter((turno) => !yaPaso(turno));
    const filas = faltan.map((turno) => crearTurno(turno));

    if (hoy && faltan.length > 0) {
        const lugar = faltan.findIndex((turno) => turno.id === siguiente);
        filas.splice(lugar === -1 ? filas.length : lugar, 0,
            nodo('li', 'ahora', icono('reloj'), 'Ahora'));
    }

    if (turnos.length === 0) {
        const vacio = nodo('li', 'vacio', icono('turnos'),
            nodo('span', '', 'No hay turnos para este día.'));

        if (!soloLectura && fecha.value >= fechaLocal(ahora)) {
            const cargarUno = nodo('button', '', icono('agregar'),
                'Cargar un turno');
            cargarUno.type = 'button';
            cargarUno.addEventListener('click', () => abrirNuevo(fecha.value));
            vacio.append(cargarUno);
        }
        filas.push(vacio);
    } else if (faltan.length === 0) {
        filas.push(nodo('li', 'vacio', icono('completado'),
            hoy ? 'No queda nadie por atender hoy.'
                : 'No queda nadie por atender.'));
    }
    el('dia').replaceChildren(...filas);

    const atendidos = pasados.filter((t) => t.estado === 'completado').length;
    const cancelados = pasados.length - atendidos;
    el('pasados').hidden = pasados.length === 0;
    // En un día ya terminado es lo único que hay para ver
    if (mostrado.pasados !== fecha.value) {
        el('pasados').open = !hoy && faltan.length === 0;
        mostrado.pasados = fecha.value;
    }
    el('titulo-pasados').textContent = [
        atendidos && `Ya atendidos (${atendidos})`,
        cancelados && `Cancelados (${cancelados})`
    ].filter(Boolean).join(', ');
    el('lista-pasados').replaceChildren(
        ...pasados.map((turno) => crearTurno(turno)));
}

// Los próximos por confirmar, separados por día
function mostrarPendientes(todos) {
    const turnos = todos.filter(esDelFiltro);
    const otros = todos.length - turnos.length;

    if (!cambio('pendientes', turnos, otros)) return;

    const dias = [...new Set(turnos.map((turno) => turno.fecha))];
    const partes = dias.map((dia, i) => {
        const delDia = turnos.filter((turno) => turno.fecha === dia);
        const grupo = nodo('details', 'plegado',
            nodo('summary', '',
                nodo('span', 'nombre-dia', diaLargo(dia)),
                nodo('span', 'cuenta', String(delDia.length))),
            nodo('ul', 'lista de-turnos',
                ...delDia.map((turno) => crearTurno(turno, true))));

        // El primer día va abierto; los demás quedan como los dejó el dueño
        grupo.open = diasAbiertos[dia] ?? i === 0;
        grupo.addEventListener('toggle', () => {
            diasAbiertos[dia] = grupo.open;
        });
        return grupo;
    });

    if (turnos.length === 0) {
        partes.push(nodo('p', 'vacio', icono('completado'),
            'No hay turnos por confirmar.'));
    }
    if (otros > 0) {
        partes.push(nodo('p', 'nota', otros === 1
            ? 'Hay 1 más, de otro barbero.' : `Hay ${otros} más, de otros barberos.`));
    }
    el('pendientes').replaceChildren(...partes);

    // La agenda va primero; el aviso lleva a los que esperan confirmación
    const aviso = el('ir-pendientes');
    if (!aviso) return;
    el('espera-pendientes')?.remove();
    aviso.hidden = turnos.length === 0;
    aviso.replaceChildren(icono('reloj'), turnos.length === 1
        ? '1 turno por confirmar' : `${turnos.length} turnos por confirmar`);
}

// Los 8 días a la vista, cada uno con su cantidad de turnos
function mostrarDias() {
    const porDia = {};
    for (const dia of cantidades.filter(esDelFiltro)) {
        porDia[dia.fecha] = (porDia[dia.fecha] || 0) + dia.cantidad;
    }

    if (cambio('tira', proximosDias(), porDia)) mostrarTira(tira, fecha, porDia);
    marcarTira(tira, fecha);
}

const DIBUJOS_ESTADO = {
    pendiente: 'reloj', confirmado: 'confirmar',
    completado: 'completado', cancelado: 'cancelar'
};

function crearEstado(estado) {
    return nodo('span', `estado ${estado}`, icono(DIBUJOS_ESTADO[estado]),
        estado[0].toUpperCase() + estado.slice(1));
}

function detalleCobro({ medio_pago: medio, propina }) {
    return [
        medio && [DIBUJOS_MEDIOS[medio], MEDIOS[medio]],
        propina > 0 &&
            ['adelanto', `Propina: ${pesos.format(propina)}`]
    ].filter(Boolean);
}

// Solo el nombre del barbero, salvo que haya dos iguales
function nombreCorto({ barbero, barbero_id: id }) {
    const nombre = barberosActivos.find((b) => b.id === id)?.nombre;
    const iguales = barberosActivos.filter((b) => b.nombre === nombre);
    return iguales.length === 1 ? nombre : barbero;
}

// A la vista van los datos y la acción principal; el resto, en "Más"
function crearTurno(turno, porConfirmar = false) {
    const hoy = fechaLocal(new Date());
    const detalle = nodo('div', 'detalle', nodo('span', 'dato',
        iconoServicio(turno.servicio),
        // El barbero ya sabe que son suyos
        soloLectura ? turno.servicio
            : `${turno.servicio} con ${nombreCorto(turno)}`));
    const fila = nodo('li', 'turno',
        nodo('strong', 'hora', turno.hora),
        nodo('div', 'quien', nodo('strong', 'nombre', turno.cliente), detalle,
            // En esa lista el título ya dice que falta confirmarlos
            ...(porConfirmar ? [] : [crearEstado(turno.estado)])));
    fila.dataset.turno = turno.id;

    if (soloLectura) {
        if (turno.telefono && !yaPaso(turno)) {
            const telefono = nodo('a', 'dato', icono('telefono'), turno.telefono);
            telefono.href = `tel:${turno.telefono}`;
            detalle.append(telefono);
        }
        return fila;
    }

    const mas = [];
    if (turno.telefono) {
        const telefono = nodo('a', 'boton', icono('telefono'), turno.telefono);
        telefono.href = `tel:${turno.telefono}`;
        telefono.setAttribute('aria-label',
            `Llamar a ${turno.cliente}, ${turno.telefono}`);
        mas.push(telefono);
    }

    const boton = (texto, clase, accion) => crearBoton(texto,
        `${texto}: ${turno.cliente}, ${turno.hora}`,
        (evento) => accion(evento.currentTarget), clase);
    const cambiar = (estado) => (quien) => cambiarEstado(turno, estado, quien);
    const principales = [];

    if (turno.estado === 'completado') {
        detalle.append(...detalleCobro(turno).map(
            ([dibujo, texto]) => nodo('span', 'dato', icono(dibujo), texto)
        ));
        principales.push(boton('Deshacer', '', cambiar('confirmado')));
    }

    if (turno.estado === 'pendiente') {
        principales.push(boton('Confirmar', 'destacado', cambiar('confirmado')));
    }

    if (turno.estado === 'confirmado') {
        // Un turno de otro día todavía no se atendió
        if (turno.fecha <= hoy) {
            principales.push(
                boton('Completar', 'destacado', () => abrirCobro(turno)));
        }
        if (turno.whatsapp) mas.push(enlaceAviso(turno, 'confirmacion'));
        if (turno.recordatorio) mas.push(enlaceAviso(turno, 'recordatorio'));
    }

    if (!yaPaso(turno)) {
        mas.push(boton('Cancelar turno', 'eliminar', cambiar('cancelado')));
    }

    if (yaPaso(turno)) {
        if (principales.length) fila.append(nodo('div', 'acciones', ...principales));
        return fila;
    }

    const lista = nodo('div', 'acciones mas-acciones', ...mas);
    const abrir = nodo('button', 'ver-mas', icono('mas'), 'Más');
    const mostrar = (abierto) => {
        lista.hidden = !abierto;
        abrir.setAttribute('aria-expanded', abierto);
        abiertos[abierto ? 'add' : 'delete'](turno.id);
    };
    lista.id = `mas-${turno.id}`;
    abrir.type = 'button';
    abrir.setAttribute('aria-controls', lista.id);
    abrir.setAttribute('aria-label',
        `Más opciones del turno de ${turno.cliente}, ${turno.hora}`);
    abrir.addEventListener('click', () => mostrar(lista.hidden));
    mostrar(abiertos.has(turno.id));

    fila.append(nodo('div', 'acciones', ...principales, abrir), lista);
    return fila;
}

// Al completar se pregunta cómo pagó y si dejó propina
function abrirCobro(turno) {
    turnoACobrar = turno;
    el('form-cobro').reset();
    avisar(el('mensaje-cobro'), '');
    el('detalle-cobro').textContent =
        `${turno.cliente}, ${turno.hora}. ${turno.servicio} con ` +
        `${turno.barbero}: ${pesos.format(turno.precio)}.`;
    cobro.showModal();
}

function mostrarTodo() {
    mostrarDias();
    mostrarPendientes(pendientes);
    el('nombre-dia').textContent = diaLargo(fecha.value);
    mostrarDia(turnosDelDia.filter(esDelFiltro));
}

async function cargar() {
    const dia = fecha.value;
    const dias = proximosDias();

    const [porConfirmar, delDia, porDia] = await Promise.all([
        consultar('/api/turnos'),
        dia ? consultar(`/api/turnos?fecha=${dia}`) : [],
        consultar(`/api/turnos/cantidades?desde=${dias[0]}&hasta=${dias.at(-1)}`)
    ]);

    // Sin fecha, porque se borró el campo, queda a la vista el día anterior.
    // Si cambió el día mientras cargaba, manda la carga más nueva
    if (!dia || dia !== fecha.value) return;

    pendientes = porConfirmar;
    turnosDelDia = delDia;
    cantidades = porDia;
    mostrarTodo();

    // La conexión volvió: el aviso de que se había cortado ya no va
    if (falloAlActualizar) avisar(mensaje, '');
    falloAlActualizar = false;
}

// Vuelve a cargar sin tapar lo que ya está en pantalla si falla
async function actualizar() {
    try {
        await cargar();
    } catch (error) {
        falloAlActualizar = true;
        avisar(mensaje, error.message, 'error');
    }
}

function mostrarFiltro() {
    el('espera-filtro')?.remove();
    // Con un solo barbero no hay nada que elegir
    el('filtro').hidden = barberosActivos.length < 2;
    if (!barberosActivos.some((b) => String(b.id) === filtro)) filtro = '';

    mostrarOpciones(el('filtro-barbero'), 'filtro-barbero', [
        { valor: '', cara: ['Todos'] },
        ...barberosActivos.map((b) => ({
            valor: b.id, cara: [b.nombre], etiqueta: `${b.nombre} ${b.apellido}`
        }))
    ], filtro, (elegido) => {
        filtro = elegido;
        localStorage.setItem(FILTRO, filtro);
        mostrarTodo();
    });
}

// Al redibujar se pierde el botón que se tocó: el foco pasa a la acción
// principal de ese turno, si sigue en la lista, o a la del que ocupa su lugar
function recordarLugar(boton) {
    const fila = boton.closest('[data-turno]');
    const zona = fila?.closest('.panel');
    if (!zona) return () => {};

    const filas = () => [...zona.querySelectorAll('[data-turno]')];
    const lugar = filas().indexOf(fila);

    return () => {
        if (document.activeElement !== document.body) return;

        const ahora = filas().filter((otra) => otra.checkVisibility());
        const misma = ahora.find((f) => f.dataset.turno === fila.dataset.turno);
        const destino = misma || ahora[Math.min(lugar, ahora.length - 1)];
        (destino?.querySelector('button') || zona.querySelector('h2'))
            .focus({ preventScroll: Boolean(destino) });
    };
}

async function cambiarEstado(turno, estado, boton) {
    const deshacer = turno.estado === 'completado';

    if (estado === 'cancelado' && !await confirmar(
        '¿Cancelar el turno?',
        `${turno.cliente}, ${diaLargo(turno.fecha)} a las ${turno.hora}. ` +
            'No se puede deshacer.',
        'Sí, cancelar turno', 'No, lo mantengo'
    )) {
        return;
    }

    const volver = recordarLugar(boton);
    boton.disabled = true;

    try {
        const datos = await consultar(
            `/api/turnos/${turno.id}/estado`, 'PATCH', { estado, deshacer });
        avisarCambio(turno, estado, deshacer, datos.mensaje);
        await actualizar();
    } catch (error) {
        avisar(mensaje, error.message, 'error');
        // Si otro lo cambió, la agenda estaba vieja
        if (!error.reintentable) await cargar().catch(() => {});
    }

    boton.disabled = false;
    volver();
}

function avisarCambio(turno, estado, deshacer, hecho) {
    if (deshacer) {
        avisar(mensaje, `El turno de ${turno.cliente}, ${turno.hora}, volvió ` +
            'a confirmado y ya no suma en el balance.', 'exito');
        return;
    }

    const texto = `${hecho}: ${turno.cliente}, ${turno.hora}.`;

    if (estado === 'confirmado') {
        avisar(mensaje, turno.whatsapp ? texto
            : `${texto} No tiene un celular para WhatsApp: avisale por teléfono.`,
        'exito',
        ...(turno.whatsapp ? [enlaceAviso(turno, 'confirmacion')] : []));
        return;
    }

    // Uno que ya pasó se cancela porque no vino: no hay qué avisar
    const falta = estado === 'cancelado' &&
        `${turno.fecha} ${turno.hora}` > ahoraLocal();
    avisar(mensaje, falta ? `${texto} El cliente todavía no lo sabe.` : texto,
        'exito', ...(falta && turno.cancelacion
            ? [enlaceWhatsapp(turno, 'Avisar al cliente', turno.cancelacion)] : []));
}

function ahoraLocal() {
    const ahora = new Date();
    return `${fechaLocal(ahora)} ${ahora.toTimeString().slice(0, 5)}`;
}

if (cobro) {
    mostrarMedios(el('cobro-medio'), 'medio');

    el('cerrar-cobro').onclick = () => cobro.close();
    // La ventana se cierra cuando se guardó: si falla, no se pierde lo cargado
    el('form-cobro').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        const turno = turnoACobrar;
        const fila = document.querySelector(`#dia [data-turno="${turno.id}"]`);
        const volver = fila ? recordarLugar(fila) : () => {};

        try {
            avisar(el('mensaje-cobro'), '');
            const datos = await mientras(evento.submitter, 'Guardando…', () =>
                consultar(`/api/turnos/${turno.id}/estado`, 'PATCH', {
                    estado: 'completado',
                    medio_pago: valorElegido(evento.target, 'medio'),
                    propina: Number(el('cobro-propina').value)
                }));
            cobro.close();
            avisarCambio(turno, 'completado', false, datos.mensaje);
            await actualizar();
            volver();
        } catch (error) {
            avisar(el('mensaje-cobro'), error.message, 'error');
        }
    });
}

// Desde los días cerrados se llega con un día elegido
fecha.value = new URLSearchParams(location.search).get('fecha');
fecha.value ||= fechaLocal(new Date());

fecha.addEventListener('change', () => {
    avisar(mensaje, '');
    actualizar();
});

conReintento(mensaje, async () => {
    // Si falla y después anda la actualización de cada minuto, saca el aviso
    falloAlActualizar = true;

    if (!soloLectura) {
        filtro = localStorage.getItem(FILTRO) || '';
        barberosActivos = (await consultar('/api/barberos'))
            .filter((barbero) => barbero.activo);
        mostrarFiltro();
    }
    await cargar();
});

// Traer reservas nuevas cada minuto, solo con la pantalla a la vista
setInterval(() => {
    if (!document.hidden) actualizar();
}, 60 * 1000);

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) actualizar();
});
