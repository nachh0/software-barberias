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

// Enlace que abre WhatsApp con la confirmación escrita, o null sin celular útil
exports.enlaceConfirmacion = (turno) => {
    const numero = numeroWhatsapp(turno.telefono);
    if (!numero) return null;

    const dia = new Date(`${turno.fecha}T12:00Z`).toLocaleDateString('es-AR', {
        weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'
    });
    const texto = `Hola ${turno.cliente.split(' ')[0]}, tu turno está confirmado: ` +
        `${turno.servicio} con ${turno.barbero}, ${dia} a las ${turno.hora}. ` +
        '¡Te esperamos!';

    return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
};
