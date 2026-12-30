const { test } = require('node:test');
const assert = require('node:assert');
const {
    enlaceCancelacion, enlaceConfirmacion, enlaceRecordatorio
} = require('../utils/whatsapp');
const { crearEvento } = require('../utils/evento');
const limite = require('../middleware/limite');

const turno = {
    fecha: '2026-12-30', hora: '11:00', cliente: 'Juan Pérez',
    servicio: 'Corte & barba', barbero: 'Ana López'
};

test('enlace de WhatsApp', () => {
    const numero = (telefono) =>
        enlaceConfirmacion({ ...turno, telefono })?.match(/\d+/)[0];

    for (const escrito of [
        '1155550000', '11 5555-0000', '011 5555-0000', '011 15 5555-0000',
        '+54 9 11 5555-0000', '+54 11 5555-0000', '0054 9 11 5555 0000'
    ]) {
        assert.equal(numero(escrito), '5491155550000', escrito);
    }
    assert.equal(numero('0351 15 555-0000'), '5493515550000');
    assert.equal(numero('02966 15 55-0000'), '5492966550000');
    assert.equal(numero('55550000'), undefined);
    assert.equal(numero(null), undefined);

    const url = new URL(enlaceConfirmacion({ ...turno, telefono: '1155550000' }));
    assert.equal(url.searchParams.get('text'),
        'Hola Juan, tu turno está confirmado: Corte & barba con Ana López, ' +
        'miércoles, 30 de diciembre a las 11:00. ¡Te esperamos!');
});

test('recordatorio de WhatsApp', () => {
    const link = 'https://ejemplo.com/reservas/uno#cancelar';
    const texto = (ahora, telefono = '1155550000') => {
        const url = enlaceRecordatorio(
            { ...turno, telefono }, 'Barbería Uno', link, new Date(ahora)
        );
        return url && new URL(url).searchParams.get('text');
    };

    assert.equal(texto('2026-12-28T12:00-03:00'),
        'Hola Juan, te recordamos tu turno en Barbería Uno: Corte & barba ' +
        'con Ana López, miércoles, 30 de diciembre a las 11:00. ' +
        `Si no podés, cancelalo acá: ${link}`);

    // El día es el de Argentina: a las 23:30 en UTC ya es el siguiente
    assert.match(texto('2026-12-29T23:30-03:00'), /mañana miércoles/);
    assert.match(texto('2026-12-30T00:00-03:00'), /hoy miércoles/);
    assert.match(texto('2026-12-30T10:59-03:00'), /hoy miércoles/);
    assert.equal(texto('2026-12-30T11:00-03:00'), null);
    assert.equal(texto('2026-12-28T12:00-03:00', '55550000'), null);
});

test('cancelación de WhatsApp', () => {
    const texto = (ahora) => {
        const url = enlaceCancelacion(
            { ...turno, telefono: '1155550000' }, 'Barbería Uno',
            'https://ejemplo.com/reservas/uno#cancelar', new Date(ahora)
        );
        return url && new URL(url).searchParams.get('text');
    };

    assert.equal(texto('2026-12-30T10:59-03:00'),
        'Hola Juan, tuvimos que cancelar tu turno en Barbería Uno: Corte & ' +
        'barba con Ana López, miércoles, 30 de diciembre a las 11:00. ' +
        'Podés sacar otro acá: https://ejemplo.com/reservas/uno');
    assert.equal(texto('2026-12-30T11:00-03:00'), null);
});

test('evento de calendario', () => {
    const evento = crearEvento({
        ...turno, uid: 'uno', duracion: 90, servicio: 'Corte, barba; ñandú',
        barberia: 'Uno\nDos', link: 'https://ejemplo.com/reservas/uno#cancelar'
    }, new Date('2026-12-28T12:00Z'));

    assert.ok(evento.split('\r\n').every((r) => Buffer.byteLength(r) <= 75));
    const entero = evento.replaceAll('\r\n ', '');
    assert.match(entero, /DTSTART:20261230T140000Z\r\nDTEND:20261230T153000Z/);
    assert.match(entero, /SUMMARY:Corte\\, barba\\; ñandú en Uno Dos\r\n/);
});

test('límite por clave y por ventana', (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const middleware = limite(2, 1, 'basta');
    const pedir = (ip) => {
        let codigo = 200;
        middleware({ ip }, {
            status(c) { codigo = c; return this; }, json() {}
        }, () => {});
        return codigo;
    };

    assert.deepEqual([pedir('a'), pedir('a'), pedir('a'), pedir('b')],
        [200, 200, 429, 200]);
    t.mock.timers.tick(60 * 1000);
    assert.equal(pedir('a'), 200);
});
