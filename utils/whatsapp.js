// Pasa un celular argentino al formato internacional de WhatsApp (549...).
// shortcut: solo números de Argentina, ampliar al sumar barberías de otro país
function numeroWhatsapp(telefono) {
    let numero = String(telefono ?? '').replace(/\D/g, '')
        .replace(/^00/, '')
        .replace(/^549?/, '')
        .replace(/^0/, '');

    // 11 15 5555-0000: el 15 va después del código de área y no se marca
    if (numero.length === 12) {
        numero = numero.replace(/^(11|[23]\d{2}|[23]\d{3})15/, '$1');
    }

    return numero.length === 10 ? `549${numero}` : null;
}

// Un mismo celular se puede escribir de varias formas: con 0, 15, +54 9...
exports.mismoCelular = (uno, otro) => {
    const normalizar = (telefono) =>
        numeroWhatsapp(telefono) ?? String(telefono ?? '').replace(/\D/g, '');

    return normalizar(uno) === normalizar(otro);
};

// Enlace que abre WhatsApp con el texto escrito, o null sin celular útil
function enlace(telefono, texto) {
    const numero = numeroWhatsapp(telefono);

    return numero && `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

function describir(turno) {
    const dia = new Date(`${turno.fecha}T12:00Z`).toLocaleDateString('es-AR', {
        weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'
    });

    return {
        nombre: turno.cliente.split(' ')[0],
        detalle: `${turno.servicio} con ${turno.barbero}`,
        cuando: `${dia} a las ${turno.hora}`
    };
}

exports.enlaceConfirmacion = (turno) => {
    const { nombre, detalle, cuando } = describir(turno);

    return enlace(turno.telefono,
        `Hola ${nombre}, tu turno está confirmado: ${detalle}, ${cuando}. ` +
        '¡Te esperamos!');
};

const enArgentina = (momento) => momento.toLocaleString('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires'
});
const yaEmpezo = (turno, ahora) =>
    `${turno.fecha} ${turno.hora}` <= enArgentina(ahora).slice(0, 16);

// Para avisarle al cliente que la barbería canceló un turno que no empezó
exports.enlaceCancelacion = (turno, barberia, link, ahora = new Date()) => {
    if (yaEmpezo(turno, ahora)) return null;

    const { nombre, detalle, cuando } = describir(turno);

    return enlace(turno.telefono,
        `Hola ${nombre}, tuvimos que cancelar tu turno en ${barberia}: ` +
        `${detalle}, ${cuando}. Podés sacar otro acá: ${link.split('#')[0]}`);
};

// `linkCancelar` lleva a la pantalla donde el cliente cancela con su celular.
// Un turno que ya empezó no se recuerda.
// shortcut: hora fija de Argentina, cambiar al sumar barberías de otro país
exports.enlaceRecordatorio = (turno, barberia, linkCancelar, ahora = new Date()) => {
    if (yaEmpezo(turno, ahora)) return null;

    const manana = new Date(ahora.getTime() + 24 * 60 * 60 * 1000);
    const cerca = turno.fecha === enArgentina(ahora).slice(0, 10) ? 'hoy '
        : turno.fecha === enArgentina(manana).slice(0, 10) ? 'mañana ' : '';
    const { nombre, detalle, cuando } = describir(turno);

    return enlace(turno.telefono,
        `Hola ${nombre}, te recordamos tu turno en ${barberia}: ${detalle}, ` +
        `${cerca}${cuando}. Si no podés, cancelalo acá: ${linkCancelar}`);
};
