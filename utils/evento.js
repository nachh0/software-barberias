// Evento de calendario (iCalendar, RFC 5545) para un turno
// shortcut: hora fija de Argentina, cambiar al sumar barberías de otro país
const enUtc = (momento) =>
    momento.toISOString().replace(/[-:]|\.\d{3}/g, '');

const escapar = (texto) =>
    texto.replace(/[\\;,]/g, '\\$&').replace(/\s+/g, ' ');

// Un renglón no puede pasar de 75 bytes: sigue abajo, después de un espacio
const doblar = (renglon) =>
    renglon.match(/.{1,36}/gu).join('\r\n ');

exports.crearEvento = ({
    uid, fecha, hora, duracion, servicio, barbero, barberia, link
}, ahora = new Date()) => {
    const inicio = new Date(`${fecha}T${hora}:00-03:00`);
    const fin = new Date(inicio.getTime() + duracion * 60 * 1000);

    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Turnos//ES',
        'BEGIN:VEVENT',
        `UID:${uid}@turnos`,
        `DTSTAMP:${enUtc(ahora)}`,
        `DTSTART:${enUtc(inicio)}`,
        `DTEND:${enUtc(fin)}`,
        `SUMMARY:${escapar(`${servicio} en ${barberia}`)}`,
        `DESCRIPTION:${escapar(`Con ${barbero}. Para cancelar: ${link}`)}`,
        'END:VEVENT',
        'END:VCALENDAR',
        ''
    ].map((renglon) => renglon && doblar(renglon)).join('\r\n');
};
