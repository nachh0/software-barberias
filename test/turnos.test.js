const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const turnos = require('../controllers/turnosController');
const usuarios = require('../controllers/usuariosController');
const { puedeVerAgenda } = require('../middleware/auth');

// Los clientes solo reservan de hoy a 7 días: se usa el lunes que viene
const sumarDias = (fecha, dias) => {
    const dia = new Date(`${fecha}T00:00:00Z`);
    dia.setUTCDate(dia.getUTCDate() + dias);
    return dia.toISOString().slice(0, 10);
};
const HOY = new Date().toLocaleDateString(
    'sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }
);
const LUNES = sumarDias(HOY, 7 - (new Date(`${HOY}T00:00:00Z`).getUTCDay() + 6) % 7);
const MARTES = sumarDias(LUNES, 1);

async function llamar(accion, req) {
    const res = {
        codigo: 200,
        status(codigo) { this.codigo = codigo; return this; },
        json(datos) { this.datos = datos; }
    };
    await accion({ barberia: { id: 1 }, get: () => 'localhost', ...req }, res);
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
    const migraciones = path.join(__dirname, '../database/migraciones');
    for (const archivo of fs.readdirSync(migraciones).sort()) {
        await db.query(fs.readFileSync(path.join(migraciones, archivo), 'utf8'));
    }
    await db.query(`
        INSERT INTO barberias (nombre, slug, activa_hasta)
            VALUES ('Uno', 'uno', NOW() + INTERVAL '1 day');
        INSERT INTO barberos (nombre, apellido, barberia_id) VALUES ('Ana', 'A', 1);
        INSERT INTO servicios (nombre, precio, duracion, barberia_id)
            VALUES ('Corte', 1, 30, 1), ('Completo', 1, 60, 1), ('Otro', 1, 30, 1);
        INSERT INTO barbero_servicio VALUES (1, 1), (1, 2);
        INSERT INTO horarios_barberos
            (barbero_id, dia_semana, hora_inicio, hora_fin)
            VALUES (1, 1, '09:00', '12:00');
        INSERT INTO bloqueos
            (barberia_id, barbero_id, fecha_hora_inicio, fecha_hora_fin)
            VALUES (1, 1, '${LUNES} 11:30', '${LUNES} 12:00');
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
    const reservar = (cambios, publico = true) => llamar(turnos.crearTurno, {
        publico,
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
    assert.deepEqual((await libres(1, MARTES)).datos, []);
    assert.deepEqual((await libres(1, '2020-01-06')).datos, []);
    assert.equal((await libres(1, '2030-02-31')).codigo, 400);

    assert.equal((await reservar({ nombre: ' ' })).codigo, 400);
    assert.equal((await reservar({ telefono: '123' })).codigo, 400);
    assert.equal((await reservar({ horario: '10:07' })).codigo, 409);
    assert.equal((await reservar()).codigo, 201);
    assert.equal((await reservar()).codigo, 409);

    // Un servicio de 60 minutos no puede pisar el turno de las 10:00
    assert.deepEqual((await libres(2)).datos, ['09:00', '10:30']);

    // El calendario trae 8 días, con los horarios ocupados marcados
    const calendario = await llamar(turnos.obtenerCalendario, {
        publico: true, query: { barbero_id: 1, servicio_id: 1 }
    });
    assert.deepEqual(calendario.datos.map((dia) => dia.fecha),
        [0, 1, 2, 3, 4, 5, 6, 7].map((dias) => sumarDias(HOY, dias)));
    assert.deepEqual(
        calendario.datos.find((dia) => dia.fecha === LUNES).horarios,
        ['09:00', '09:30', '10:00', '10:30', '11:00'].map(
            (hora) => ({ hora, libre: hora !== '10:00' })
        ));
    assert.equal((await llamar(turnos.obtenerCalendario, {
        publico: true, query: { barbero_id: 1, servicio_id: 3 }
    })).codigo, 400);

    // El mismo cliente no se duplica; un cancelado libera el horario
    assert.equal((await reservar({ horario: '09:00' })).codigo, 201);
    const { rows } = await db.query('SELECT nombre, telefono FROM clientes');
    assert.deepEqual(rows, [{ nombre: 'Juan', telefono: '1155550000' }]);

    const DUENO = { usuario: { rol: 'dueno', barberia_id: 1 } };
    const listar = async (query, session = DUENO) => (await llamar(
        turnos.listarTurnos, { query, session }
    )).datos.map((turno) => `${turno.hora} ${turno.cliente} ${turno.estado}`);
    const cambiar = async (id, estado) => (await llamar(
        turnos.cambiarEstado, { params: { id }, body: { estado } }
    )).codigo;

    assert.deepEqual(await listar({ fecha: LUNES }),
        ['09:00 Juan pendiente', '10:00 Juan pendiente']);
    assert.deepEqual(await listar({ fecha: MARTES }), []);

    // La cuenta por día incluye los dos extremos
    const contar = async (desde, hasta, session = DUENO) => (await llamar(
        turnos.contarTurnos, { query: { desde, hasta }, session }
    )).datos.map((dia) => `${dia.fecha} ${dia.barbero_id} ${dia.cantidad}`);
    assert.deepEqual(await contar(LUNES, LUNES), [`${LUNES} 1 2`]);
    assert.deepEqual(await contar(HOY, LUNES), [`${LUNES} 1 2`]);
    assert.deepEqual(await contar(MARTES, sumarDias(LUNES, 7)), []);
    for (const query of [
        { desde: LUNES }, { hasta: LUNES }, { desde: LUNES, hasta: 'x' }
    ]) {
        assert.equal((await llamar(
            turnos.contarTurnos, { query, session: DUENO })).codigo, 400);
    }

    // Cada barbero ve solo lo suyo y pierde el acceso al desactivarse
    const barbero = (barbero_id) => ({
        usuario: { rol: 'barbero', barbero_id, barberia_id: 1 }
    });
    assert.equal((await listar({ fecha: LUNES }, barbero(1))).length, 2);
    assert.deepEqual(await listar({ fecha: LUNES }, barbero(2)), []);
    assert.deepEqual(await listar({}, barbero(2)), []);
    assert.deepEqual(await contar(LUNES, LUNES, barbero(2)), []);

    // Queda anotado cuándo se abrió cada mensaje de WhatsApp
    const anotar = async (aviso, id = '1') => (await llamar(
        turnos.anotarAviso, { params: { id }, body: { aviso } }
    )).codigo;
    assert.equal(await anotar('otro'), 400);
    assert.equal(await anotar('confirmacion', '99'), 404);
    assert.equal(await anotar('confirmacion'), 200);
    const { datos: [, avisado] } = await llamar(
        turnos.listarTurnos, { query: { fecha: LUNES }, session: DUENO }
    );
    assert.match(avisado.confirmacion_abierta, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
    assert.equal(avisado.recordatorio_abierto, null);

    const entra = async () => {
        let paso = false;
        await llamar((req, res) => puedeVerAgenda(req, res, () => { paso = true; }),
            { session: barbero(1) });
        return paso;
    };
    assert.equal(await entra(), true);
    await db.query('UPDATE barberos SET activo = FALSE');
    assert.equal(await entra(), false);
    await db.query('UPDATE barberos SET activo = TRUE');

    // Dar acceso dos veces reemplaza el usuario y cierra sus sesiones
    const acceso = async (id, nombre_usuario, password = 'clave-de-prueba') =>
        (await llamar(usuarios.guardarBarbero, {
            params: { id }, body: { nombre_usuario, password }
        })).codigo;
    assert.equal(await acceso('1', 'ana', 'corta'), 400);
    assert.equal(await acceso('9', 'nadie'), 404);
    assert.equal(await acceso('1', 'ana'), 200);
    await db.query(`INSERT INTO session VALUES
        ('a', '{"usuario":{"barbero_id":1}}', NOW()),
        ('b', '{"usuario":{"barbero_id":null}}', NOW())`);
    assert.equal(await acceso('1', 'ana2'), 200);
    assert.deepEqual((await db.query(
        'SELECT nombre_usuario, rol FROM usuarios')).rows,
        [{ nombre_usuario: 'ana2', rol: 'barbero' }]);
    assert.deepEqual((await db.query('SELECT sid FROM session')).rows,
        [{ sid: 'b' }]);

    // Un celular reserva hasta 3 turnos activos, aunque cambie el nombre
    assert.equal((await reservar({ horario: '10:30', nombre: 'Otro' })).codigo, 201);
    assert.equal((await reservar({ horario: '11:00', nombre: 'Mas' })).codigo, 409);
    await db.query("DELETE FROM turnos WHERE id = 3");

    assert.equal(await cambiar('1', 'completado'), 409);
    assert.equal(await cambiar('1', 'confirmado'), 200);
    assert.deepEqual(await listar({}), ['09:00 Juan pendiente']);
    assert.equal(await cambiar('1', 'cancelado'), 200);
    assert.deepEqual(await contar(LUNES, LUNES), [`${LUNES} 1 1`]);
    assert.equal(await cambiar('1', 'confirmado'), 409);
    assert.equal(await cambiar('1', 'pendiente'), 400);
    assert.equal(await cambiar('x', 'confirmado'), 400);

    // El dueño carga turnos confirmados, sin celular y sin el límite de 3
    await db.query("UPDATE turnos SET estado = 'cancelado'");
    const cargar = async (cambios) =>
        (await reservar({ nombre: 'Leo', ...cambios }, false)).codigo;
    assert.equal(await cargar({ telefono: '123' }), 400);
    assert.equal((await reservar({ telefono: '' })).codigo, 400);
    assert.equal(await cargar({ telefono: '' }), 201);
    assert.equal(await cargar({ telefono: '' }), 409);
    assert.equal(await cargar({ telefono: '', horario: '09:00' }), 201);
    assert.deepEqual((await db.query(
        "SELECT telefono FROM clientes WHERE nombre = 'Leo'")).rows,
        [{ telefono: null }]);
    assert.equal(await cargar({ horario: '09:30' }), 201);
    assert.equal(await cargar({ horario: '10:30' }), 201);
    assert.equal(await cargar({ horario: '11:00' }), 201);
    assert.deepEqual(await listar({}), []);

    // La media hora en curso es solo para el dueño
    await db.query(`INSERT INTO horarios_barberos
        (barbero_id, dia_semana, hora_inicio, hora_fin)
        SELECT 1, d, '00:00', '23:59' FROM generate_series(0, 6) d
        WHERE d <> 1`);
    await db.query("UPDATE horarios_barberos SET hora_inicio = '00:00', hora_fin = '23:59' WHERE dia_semana = 1");
    const { rows: [ahora] } = await db.query(`
        SELECT to_char(n, 'YYYY-MM-DD') AS fecha,
               to_char(date_bin('30 minutes', n, '2000-01-01'), 'HH24:MI') AS hora
        FROM (SELECT NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires' AS n) x`);
    const enCurso = async (publico) => (await llamar(turnos.obtenerDisponibles, {
        publico, query: { barbero_id: 1, servicio_id: 1, fecha: ahora.fecha }
    })).datos.includes(ahora.hora);
    assert.equal(await enCurso(true), false);
    // A las 23:30 ya no entra un servicio de media hora
    if (ahora.hora !== '23:30') assert.equal(await enCurso(false), true);

    await db.query("UPDATE horarios_barberos SET hora_inicio = '09:00', hora_fin = '12:00' WHERE dia_semana = 1");
    await db.query("UPDATE turnos SET estado = 'cancelado'");
    assert.equal((await libres(1)).datos.length, 5);

    // Más allá de 7 días reserva solo el dueño
    const despues = sumarDias(LUNES, 7);
    assert.equal((await reservar({ fecha: despues })).codigo, 409);
    assert.equal((await reservar({ fecha: despues }, false)).codigo, 201);
});
