const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const turnos = require('../controllers/turnosController');

const LUNES = '2030-01-07';

async function llamar(accion, req) {
    const res = {
        codigo: 200,
        status(codigo) { this.codigo = codigo; return this; },
        json(datos) { this.datos = datos; }
    };
    await accion(req, res);
    return res;
}

// Usa tablas temporales en una transacción que se deshace: no toca datos reales
test('reserva sin cuenta', async (t) => {
    const db = await pool.connect();
    t.after(async () => {
        await db.query('ROLLBACK');
        db.release();
        await pool.end();
    });

    await db.query('BEGIN');
    await db.query('SET LOCAL search_path TO pg_temp');
    await db.query(fs.readFileSync(
        path.join(__dirname, '../database/schema.sql'), 'utf8'
    ));
    await db.query(`
        INSERT INTO barberos (nombre, apellido) VALUES ('Ana', 'A');
        INSERT INTO servicios (nombre, precio, duracion)
            VALUES ('Corte', 1, 30), ('Completo', 1, 60), ('Otro', 1, 30);
        INSERT INTO barbero_servicio VALUES (1, 1), (1, 2);
        INSERT INTO horarios_barberos
            (barbero_id, dia_semana, hora_inicio, hora_fin)
            VALUES (1, 1, '09:00', '12:00');
        INSERT INTO bloqueos (barbero_id, fecha_hora_inicio, fecha_hora_fin)
            VALUES (1, '${LUNES} 11:30', '${LUNES} 12:00');
    `);

    // El controlador usa esta conexión y no puede cerrar la transacción
    const conexion = {
        query: (sql, datos) => /^(BEGIN|COMMIT|ROLLBACK)$/.test(sql)
            ? Promise.resolve() : db.query(sql, datos),
        release() {}
    };
    t.mock.method(pool, 'connect', async () => conexion);
    t.mock.method(pool, 'query', conexion.query);

    const libres = async (servicio_id, fecha = LUNES) => (await llamar(
        turnos.obtenerDisponibles, { query: { barbero_id: 1, servicio_id, fecha } }
    ));
    const reservar = (cambios) => llamar(turnos.crearTurno, {
        body: {
            nombre: 'Juan', telefono: '11 5555-0000', barbero_id: 1,
            servicio_id: 1, fecha: LUNES, horario: '10:00', ...cambios
        }
    });

    assert.deepEqual((await libres(1)).datos,
        ['09:00', '09:30', '10:00', '10:30', '11:00']);
    assert.deepEqual((await libres(2)).datos,
        ['09:00', '09:30', '10:00', '10:30']);
    assert.equal((await libres(3)).codigo, 400);
    assert.deepEqual((await libres(1, '2030-01-08')).datos, []);
    assert.deepEqual((await libres(1, '2020-01-06')).datos, []);
    assert.equal((await libres(1, '2030-02-31')).codigo, 400);

    assert.equal((await reservar({ nombre: ' ' })).codigo, 400);
    assert.equal((await reservar({ telefono: '123' })).codigo, 400);
    assert.equal((await reservar({ horario: '10:07' })).codigo, 409);
    assert.equal((await reservar()).codigo, 201);
    assert.equal((await reservar()).codigo, 409);

    // Un servicio de 60 minutos no puede pisar el turno de las 10:00
    assert.deepEqual((await libres(2)).datos, ['09:00', '10:30']);

    // El mismo cliente no se duplica; un cancelado libera el horario
    assert.equal((await reservar({ horario: '09:00' })).codigo, 201);
    const { rows } = await db.query('SELECT nombre, telefono FROM clientes');
    assert.deepEqual(rows, [{ nombre: 'Juan', telefono: '1155550000' }]);

    await db.query("UPDATE turnos SET estado = 'cancelado'");
    assert.equal((await libres(1)).datos.length, 5);
});
