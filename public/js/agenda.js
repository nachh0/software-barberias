// Usa selector.js y, en el panel del dueño, dinero.js
const mensaje = document.getElementById('mensaje');
const fecha = document.getElementById('fecha');
const tira = document.getElementById('tira');
const cobro = document.getElementById('cobro');
const soloLectura = 'soloLectura' in document.body.dataset;
const mostrado = {};
let turnoACobrar;

const ACCIONES = {
    pendiente: [['Confirmar', 'confirmado'], ['Cancelar', 'cancelado']],
    confirmado: [['Completar', 'completado'], ['Cancelar', 'cancelado']],
    completado: [['Deshacer', 'confirmado']]
};

async function consultar(url, opciones) {
    const respuesta = await fetch(url, opciones);

    if (respuesta.status === 401) location.href = '/login.html';

    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    return datos;
}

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
        'aria-label', `${texto} por WhatsApp a ${turno.cliente}, ${turno.hora}`
    );
    return enlace;
}

// El mediodía evita que la zona horaria corra el día
function nombreDia(dia, formato) {
    return new Date(`${dia}T12:00`).toLocaleDateString('es-AR', formato);
}

function mostrar(idLista, turnos, vacio, conFecha) {
    // Sin cambios no se redibuja: así no se pierde el foco al actualizar
    const contenido = JSON.stringify([fecha.value, turnos]);
    if (mostrado[idLista] === contenido) return;
    mostrado[idLista] = contenido;

    const lista = document.getElementById(idLista);

    if (turnos.length === 0) {
        lista.replaceChildren(
            nodo('li', 'vacio', icono('completado'), vacio)
        );
        return;
    }

    lista.replaceChildren(
        ...turnos.map((turno) => crearTurno(turno, conFecha))
    );
}

// Los 8 días a la vista, cada uno con su cantidad de turnos
function mostrarDias(turnos) {
    const cantidades = {};
    for (const turno of turnos) {
        cantidades[turno.fecha] = (cantidades[turno.fecha] || 0) + 1;
    }

    const contenido = JSON.stringify([proximosDias(), cantidades]);
    if (mostrado.tira === contenido) return;
    mostrado.tira = contenido;
    mostrarTira(tira, fecha, cantidades);
}

const DIBUJOS_ESTADO = {
    pendiente: 'reloj', confirmado: 'confirmar',
    completado: 'completado', cancelado: 'cancelar'
};

function crearTurno(turno, conFecha) {
    const hoy = fechaLocal(new Date());
    const { semana, numero } = partesDia(turno.fecha);
    const cuando = nodo('div', 'cuando',
        nodo('strong', 'hora', turno.hora));
    const cliente = nodo('div', 'quien', nodo('strong', 'nombre', turno.cliente));
    const detalle = nodo('div', 'detalle',
        nodo('span', 'dato', iconoServicio(turno.servicio), turno.servicio),
        nodo('span', 'dato', icono('persona'), turno.barbero));

    if (conFecha) {
        cuando.prepend(nodo('span', 'fecha',
            turno.fecha === hoy ? 'Hoy' : `${semana} ${numero}`));
    }

    if (turno.telefono) {
        const telefono = nodo('a', 'dato', icono('telefono'), turno.telefono);
        telefono.href = `tel:${turno.telefono}`;
        detalle.append(telefono);
    }

    const estado = nodo('span', `estado ${turno.estado}`,
        icono(DIBUJOS_ESTADO[turno.estado]), turno.estado);
    cliente.append(estado, detalle);

    const fila = nodo('li', 'turno', cuando, cliente);
    if (soloLectura) return fila;

    if (turno.estado === 'completado') {
        detalle.append(...detalleCobro(turno).map(
            ([dibujo, texto]) => nodo('span', 'dato', icono(dibujo), texto)
        ));
    }

    const acciones = nodo('div', 'acciones');

    if (turno.estado === 'confirmado' && turno.whatsapp) {
        acciones.append(
            enlaceWhatsapp(turno, 'Enviar confirmación', turno.whatsapp)
        );
    }

    if (turno.estado === 'confirmado' && turno.recordatorio) {
        acciones.append(
            enlaceWhatsapp(turno, 'Enviar recordatorio', turno.recordatorio)
        );
    }

    for (const [texto, estadoNuevo] of ACCIONES[turno.estado] || []) {
        // Un turno de otro día todavía no se atendió
        if (estadoNuevo === 'completado' && turno.fecha > hoy) continue;

        const boton = nodo('button', '', ...contenidoBoton(texto));
        boton.type = 'button';
        boton.setAttribute(
            'aria-label', `${texto} turno de ${turno.cliente}, ${turno.hora}`
        );
        if (estadoNuevo === 'cancelado') boton.className = 'eliminar';
        if (['Confirmar', 'Completar'].includes(texto)) {
            boton.className = 'destacado';
        }
        boton.onclick = () => estadoNuevo === 'completado'
            ? abrirCobro(turno) : cambiarEstado(turno, estadoNuevo, boton);
        acciones.append(boton);
    }

    if (acciones.childElementCount > 0) fila.append(acciones);
    return fila;
}

// La agenda va primero; el aviso lleva a los que esperan confirmación
function avisarPendientes(cantidad) {
    const aviso = document.getElementById('ir-pendientes');
    aviso.hidden = cantidad === 0;
    aviso.replaceChildren(icono('reloj'), cantidad === 1
        ? '1 turno por confirmar' : `${cantidad} turnos por confirmar`);
}

function detalleCobro({ medio_pago: medio, propina }) {
    return [
        medio && [DIBUJOS_MEDIOS[medio], MEDIOS[medio]],
        propina > 0 &&
            ['adelanto', `Propina: ${pesos.format(propina)}`]
    ].filter(Boolean);
}

// Al completar se pregunta cómo pagó y si dejó propina
function abrirCobro(turno) {
    turnoACobrar = turno;
    document.getElementById('form-cobro').reset();
    document.getElementById('detalle-cobro').textContent =
        `${turno.cliente}, ${turno.hora}. ${turno.servicio} con ` +
        `${turno.barbero}: ${pesos.format(turno.precio)}.`;
    cobro.showModal();
}

async function cargar() {
    const dia = fecha.value;
    const dias = proximosDias();

    try {
        const [pendientes, delDia, proximos] = await Promise.all([
            consultar('/api/turnos'),
            dia ? consultar(`/api/turnos?fecha=${dia}`) : [],
            consultar(`/api/turnos?desde=${dias[0]}&hasta=${dias.at(-1)}`)
        ]);

        // Sin fecha, porque se borró el campo, queda a la vista el día anterior
        if (!dia) return;

        // Si cambió el día mientras cargaba, manda la carga más nueva
        if (dia !== fecha.value) return;

        avisarPendientes(pendientes.length);
        mostrar('pendientes', pendientes, 'No hay turnos por confirmar.', true);
        mostrar('dia', delDia, 'No hay turnos para este día.', false);
        mostrarDias(proximos);
        marcarTira(tira, fecha);
        document.getElementById('nombre-dia').textContent = nombreDia(
            dia, { weekday: 'long', day: 'numeric', month: 'long' }
        );
    } catch (error) {
        mensaje.textContent = error.message;
    }
}

// Abre WhatsApp con el mensaje escrito; el enlace queda por si se bloquea
function avisar(turno) {
    if (!turno.whatsapp) {
        mensaje.append('El celular no sirve para WhatsApp: avisale por teléfono.');
        return;
    }

    mensaje.append(enlaceWhatsapp(turno, 'Enviar confirmación', turno.whatsapp));
    window.open(urlWhatsapp(turno.whatsapp), '_blank', 'noopener');
}

async function cambiarEstado(turno, estado, boton, datosCobro) {
    const deshacer = turno.estado === 'completado';

    if (
        estado === 'cancelado' &&
        !confirm(`¿Cancelar el turno de ${turno.cliente}? No se puede deshacer.`)
    ) {
        return;
    }

    boton.disabled = true;

    try {
        const datos = await consultar(`/api/turnos/${turno.id}/estado`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ estado, deshacer, ...datosCobro })
        });
        mensaje.textContent = deshacer
            ? `El turno de ${turno.cliente}, ${turno.hora}, volvió a ` +
                'confirmado y ya no suma en el balance.'
            : `${datos.mensaje}: ${turno.cliente}, ${turno.hora}. `;

        if (estado === 'confirmado' && !deshacer) avisar(turno);
    } catch (error) {
        mensaje.textContent = error.message;
    }

    await cargar();
    boton.disabled = false;
}

if (cobro) {
    const propina = document.getElementById('cobro-propina');
    mostrarMedios(document.getElementById('cobro-medio'), 'medio');

    document.getElementById('cerrar-cobro').onclick = () => cobro.close();
    document.getElementById('form-cobro').addEventListener('submit', (evento) => {
        evento.preventDefault();
        cobro.close();
        cambiarEstado(turnoACobrar, 'completado', evento.submitter, {
            medio_pago: valorElegido(evento.target, 'medio'), propina: Number(propina.value)
        });
    });
}

// Desde los días cerrados se llega con un día elegido
fecha.value = new URLSearchParams(location.search).get('fecha');
fecha.value ||= fechaLocal(new Date());

fecha.addEventListener('change', () => {
    mensaje.textContent = '';
    cargar();
});

cargar();

// Traer reservas nuevas cada minuto, solo con la pantalla a la vista
setInterval(() => {
    if (!document.hidden) cargar();
}, 60 * 1000);

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) cargar();
});
