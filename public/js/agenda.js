const mensaje = document.getElementById('mensaje');
const fecha = document.getElementById('fecha');
const semana = document.getElementById('semana');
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

function enlaceWhatsapp(turno, texto, url) {
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.target = '_blank';
    enlace.rel = 'noopener';
    enlace.className = 'whatsapp';
    enlace.textContent = texto;
    enlace.setAttribute(
        'aria-label', `${texto} por WhatsApp a ${turno.cliente}, ${turno.hora}`
    );
    return enlace;
}

// Los próximos 7 días, sin contar hoy
function proximosDias() {
    return [1, 2, 3, 4, 5, 6, 7].map((dias) => {
        const dia = new Date();
        dia.setDate(dia.getDate() + dias);
        return fechaLocal(dia);
    });
}

function fechaLocal(dia) {
    return [
        dia.getFullYear(),
        String(dia.getMonth() + 1).padStart(2, '0'),
        String(dia.getDate()).padStart(2, '0')
    ].join('-');
}

// El mediodía evita que la zona horaria corra el día
function nombreDia(dia, formato) {
    return new Date(`${dia}T12:00`).toLocaleDateString('es-AR', formato);
}

function mostrar(idTabla, turnos, vacio, conFecha) {
    // Sin cambios no se redibuja: así no se pierde el foco al actualizar
    const contenido = JSON.stringify(turnos);
    if (mostrado[idTabla] === contenido) return;
    mostrado[idTabla] = contenido;

    const tabla = document.getElementById(idTabla);
    tabla.replaceChildren();

    if (turnos.length === 0) {
        const celda = tabla.insertRow().insertCell();
        celda.colSpan = soloLectura ? 5 : 6;
        celda.textContent = vacio;
        return;
    }

    agregarTurnos(tabla, turnos, conFecha);
}

// Un grupo por día, también los que no tienen turnos
function mostrarSemana(dias, turnos) {
    const contenido = JSON.stringify([dias, turnos]);
    if (mostrado.semana === contenido) return;
    mostrado.semana = contenido;

    for (const grupo of [...semana.tBodies]) grupo.remove();

    for (const dia of dias) {
        const delDia = turnos.filter((turno) => turno.fecha === dia);
        const cantidad = delDia.length === 0 ? 'sin turnos'
            : delDia.length === 1 ? '1 turno' : `${delDia.length} turnos`;
        const nombre = nombreDia(
            dia, { weekday: 'long', day: 'numeric', month: 'long' }
        );

        const grupo = semana.createTBody();
        const titulo = document.createElement('th');
        titulo.colSpan = 6;
        titulo.scope = 'rowgroup';
        titulo.textContent = `${nombre}: ${cantidad}`;
        grupo.insertRow().append(titulo);

        agregarTurnos(grupo, delDia, false);
    }
}

function agregarTurnos(tabla, turnos, conFecha) {
    const hoy = fechaLocal(new Date());

    for (const turno of turnos) {
        const fila = tabla.insertRow();
        const dia = nombreDia(
            turno.fecha, { weekday: 'short', day: 'numeric', month: 'numeric' }
        );
        fila.insertCell().textContent =
            conFecha ? `${dia}, ${turno.hora}` : turno.hora;

        const cliente = fila.insertCell();
        cliente.append(turno.cliente);

        if (turno.telefono) {
            const telefono = document.createElement('a');
            telefono.href = `tel:${turno.telefono}`;
            telefono.textContent = turno.telefono;
            cliente.append(document.createElement('br'), telefono);
        }

        fila.insertCell().textContent = turno.servicio;
        fila.insertCell().textContent = turno.barbero;
        const celdaEstado = fila.insertCell();
        celdaEstado.textContent = turno.estado;

        if (soloLectura) continue;

        if (turno.estado === 'completado') {
            celdaEstado.append(...detalleCobro(turno).flatMap(
                (texto) => [document.createElement('br'), texto]
            ));
        }

        const acciones = fila.insertCell();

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

        for (const [texto, estado] of ACCIONES[turno.estado] || []) {
            // Un turno de otro día todavía no se atendió
            if (estado === 'completado' && turno.fecha > hoy) continue;

            const boton = document.createElement('button');
            boton.textContent = texto;
            boton.setAttribute(
                'aria-label', `${texto} turno de ${turno.cliente}, ${turno.hora}`
            );
            if (estado === 'cancelado') boton.className = 'eliminar';
            boton.onclick = () => estado === 'completado'
                ? abrirCobro(turno) : cambiarEstado(turno, estado, boton);
            acciones.append(boton);
        }
    }
}

function detalleCobro({ medio_pago: medio, propina }) {
    return [
        medio && MEDIOS[medio],
        propina > 0 && `Propina: ${pesos.format(propina)}`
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
            semana ? consultar(
                `/api/turnos?desde=${dias[0]}&hasta=${dias.at(-1)}`
            ) : []
        ]);

        // Si cambió el día mientras cargaba, manda la carga más nueva
        if (dia !== fecha.value) return;

        mostrar('pendientes', pendientes, 'No hay turnos por confirmar.', true);
        mostrar('dia', delDia, 'No hay turnos para este día.', false);
        if (semana) mostrarSemana(dias, proximos);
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
    window.open(turno.whatsapp, '_blank', 'noopener');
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
    const medio = document.getElementById('cobro-medio');
    const propina = document.getElementById('cobro-propina');
    llenarMedios(medio);

    document.getElementById('cerrar-cobro').onclick = () => cobro.close();
    document.getElementById('form-cobro').addEventListener('submit', (evento) => {
        evento.preventDefault();
        cobro.close();
        cambiarEstado(turnoACobrar, 'completado', evento.submitter, {
            medio_pago: medio.value, propina: Number(propina.value)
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
