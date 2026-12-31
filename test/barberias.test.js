const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');

// Estas pruebas borran la base: nunca usan DATABASE_URL
if (!process.env.TEST_DATABASE_URL) {
    test('barberías', { skip: 'Falta TEST_DATABASE_URL' }, () => {});
    return;
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'solo-para-pruebas';

const pool = require('../config/db');
const migrar = require('../database/migrar');
const app = require('../app');
const { nuevaClave, hashClave } = require('../utils/claves');
const { hashear } = require('../utils/password');

// Estas pruebas usan fechas fijas, más lejanas que las que permite la web.
// El límite de 7 días se prueba en turnos.test.js
require('../controllers/turnosController').diasReserva = 36500;

const PNG = Buffer.from('89504e470d0a1a0a00000000', 'hex');
const PASSWORD = 'clave-de-prueba';
const LUNES = '2030-01-07';
const SIN_CAJA = { gastos: 0, propinas: 0, pagado: 0 };
const PERSONA = { nombre: 'Ana', apellido: 'Paz' };
let servidor;
let base;
let pedidos = 0;

async function pedir(metodo, ruta, { cookie, datos, cuerpo, tipo } = {}) {
    const respuesta = await fetch(base + ruta, {
        method: metodo,
        headers: {
            // Cada pedido desde otra conexión: el límite de reservas es por IP
            'x-forwarded-for': `10.0.${pedidos >> 8}.${pedidos++ & 255}`,
            ...(cookie && { cookie }),
            ...((datos || cuerpo) && { 'Content-Type': tipo || 'application/json' })
        },
        body: cuerpo || (datos && JSON.stringify(datos))
    });
    const esJson = respuesta.headers.get('content-type')?.includes('json');

    return {
        estado: respuesta.status,
        cookie: respuesta.headers.get('set-cookie')?.split(';')[0],
        tipo: respuesta.headers.get('content-type'),
        datos: esJson ? await respuesta.json() : await respuesta.arrayBuffer()
    };
}

async function crearClave() {
    const clave = nuevaClave();
    await pool.query(
        'INSERT INTO claves_activacion (codigo_hash) VALUES ($1)',
        [hashClave(clave)]
    );
    return clave;
}

const registrar = async (nombre_usuario, extra) =>
    pedir('POST', '/api/barberia/registrar', {
        datos: {
            clave: await crearClave(), nombre: 'Barbería Ñandú',
            nombre_usuario, password: PASSWORD, ...extra
        }
    });

const ingresar = (nombre_usuario, password = PASSWORD) =>
    pedir('POST', '/api/auth/login', { datos: { nombre_usuario, password } });

const guardarHorarios = (cookie, barberos, semana) =>
    pedir('PUT', '/api/horarios', {
        cookie,
        datos: {
            barberos,
            horarios: semana.map(([dia_semana, hora_inicio, hora_fin]) =>
                ({ dia_semana, hora_inicio, hora_fin }))
        }
    });

// Barbería con un barbero que atiende los lunes y ofrece un servicio
async function armar(usuario) {
    const { cookie } = await registrar(usuario);
    const crear = async (tabla, datos) =>
        (await pedir('POST', `/api/${tabla}`, { cookie, datos })).datos;
    const servicio = await crear('servicios',
        { nombre: 'Corte', precio: 10, duracion: 30 });
    const barbero = await crear('barberos',
        { ...PERSONA, servicios: [servicio.id] });
    await guardarHorarios(cookie, [barbero.id], [[1, '09:00', '10:00']]);
    const { slug } = (await pedir('GET', '/api/barberia', { cookie })).datos;

    return { cookie, barbero, servicio, slug };
}

const reservar = (slug, { barbero, servicio }, horario = '09:00') =>
    pedir('POST', `/api/turnos?barberia=${slug}`, {
        datos: {
            nombre: 'Juan', telefono: '1155550000', barbero_id: barbero.id,
            servicio_id: servicio.id, fecha: LUNES, horario
        }
    });

before(async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    // Simula la base ya publicada, con datos de una única barbería
    await pool.query(fs.readFileSync(
        `${__dirname}/../database/migraciones/001_inicial.sql`, 'utf8'
    ));
    await pool.query(`
        INSERT INTO clientes (nombre, apellido) VALUES ('Viejo', 'Dato');
        INSERT INTO barberos (nombre, apellido) VALUES ('Beto', 'B');
        INSERT INTO servicios (nombre, precio, duracion) VALUES ('Corte', 1, 30);
        INSERT INTO turnos (cliente_id, barbero_id, servicio_id, fecha_hora)
            VALUES (1, 1, 1, '${LUNES} 09:00');
        INSERT INTO turnos
            (cliente_id, barbero_id, servicio_id, fecha_hora, estado)
            VALUES (1, 1, 1, '2020-01-06 09:00', 'completado');
        INSERT INTO bloqueos (barbero_id, fecha_hora_inicio, fecha_hora_fin)
            VALUES (1, '2030-02-04', '2030-02-06');
    `);
    await pool.query(
        `INSERT INTO usuarios (nombre_usuario, password_hash, rol)
         VALUES ('anterior', $1, 'dueno')`, [await hashear(PASSWORD)]
    );
    await migrar();
    await migrar();
    servidor = app.listen(0);
    base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
    servidor.close();
    await pool.end();
});

test('el dueño anterior conserva su acceso y sus datos', async () => {
    const { estado, cookie } = await ingresar('anterior');
    assert.equal(estado, 200);
    const { datos } = await pedir('GET', '/api/barberia', { cookie });
    assert.equal(datos.slug, 'mi-barberia');
    assert.equal(datos.activa, true);
    assert.equal((await pedir('GET', '/api/clientes', { cookie })).datos[0].nombre, 'Viejo');
    assert.equal(
        (await pedir('GET', `/api/turnos?fecha=${LUNES}`, { cookie })).datos.length, 1);
    // Lo completado antes de las comisiones entra con el precio del servicio
    const { datos: { total } } =
        await pedir('GET', '/api/balance?mes=2020-01', { cookie });
    assert.deepEqual(total,
        { ...SIN_CAJA, turnos: 1, cobrado: 1, comisiones: 0, barberia: 1 });
});

test('la clave es obligatoria y sirve una sola vez', async () => {
    assert.equal((await registrar('x', { clave: 'ZZZZ' })).estado, 400);
    assert.equal((await registrar('x', { clave: undefined })).estado, 400);

    const clave = await crearClave();
    const resultados = await Promise.all([
        registrar('u1', { clave }),
        registrar('u2', { clave: clave.toLowerCase().replaceAll('-', '') })
    ]);
    assert.deepEqual(resultados.map((r) => r.estado).sort(), [200, 400]);
});

test('un usuario repetido no gasta la clave', async () => {
    const clave = await crearClave();
    assert.equal((await registrar('anterior', { clave })).estado, 409);
    assert.equal((await registrar('otro', { clave })).estado, 200);
});

test('cada dueño solo ve y modifica lo suyo', async () => {
    const { cookie: a } = await registrar('a');
    const { cookie: b } = await registrar('b');
    const casos = [
        ['clientes', PERSONA, PERSONA, 'DELETE', ''],
        ['barberos', PERSONA, { ...PERSONA, activo: true }, 'PATCH', '/desactivar'],
        ['servicios', { nombre: 'Corte', precio: 10, duracion: 30 },
            { nombre: 'Corte', precio: 20, duracion: 30 }, 'DELETE', '']
    ];

    for (const [tabla, nuevo, cambio, metodo, sufijo] of casos) {
        const url = `/api/${tabla}`;
        const creado = await pedir('POST', url, { cookie: a, datos: nuevo });
        assert.equal(creado.estado, 201, tabla);
        const fila = `${url}/${creado.datos.id}`;

        assert.equal((await pedir('GET', url, { cookie: a })).datos.length, 1);
        assert.deepEqual((await pedir('GET', url, { cookie: b })).datos, []);
        assert.equal((await pedir('PUT', fila, { cookie: b, datos: cambio })).estado, 404);
        assert.equal((await pedir(metodo, fila + sufijo, { cookie: b })).estado, 404);
        assert.equal((await pedir('PUT', fila, { cookie: a, datos: cambio })).estado, 200);
        assert.equal((await pedir(metodo, fila + sufijo, { cookie: a })).estado, 200);
    }
});

test('reservas, agenda y accesos no cruzan barberías', async () => {
    const a = await armar('ra');
    const b = await armar('rb');
    const libres = (slug, { barbero, servicio }) => pedir('GET',
        `/api/turnos/disponibles?barberia=${slug}&barbero_id=${barbero.id}` +
        `&servicio_id=${servicio.id}&fecha=${LUNES}`);

    assert.notEqual(a.slug, b.slug);
    assert.deepEqual((await libres(a.slug, a)).datos, ['09:00', '09:30']);
    assert.equal((await libres(b.slug, a)).estado, 400);
    assert.equal((await reservar(b.slug, a)).estado, 409);
    assert.equal((await reservar(a.slug, a)).estado, 201);
    assert.equal((await reservar(b.slug, b)).estado, 201);
    assert.equal((await reservar('no-existe', a)).estado, 404);
    assert.equal((await reservar('', a)).estado, 404);

    // Ni aunque un servicio ajeno quede asignado por error
    await pool.query('INSERT INTO barbero_servicio VALUES ($1, $2)',
        [a.barbero.id, b.servicio.id]);
    assert.deepEqual((await libres(a.slug, { ...a, servicio: b.servicio })).datos, []);

    const agenda = (cookie) =>
        pedir('GET', `/api/turnos?fecha=${LUNES}`, { cookie });
    const [turno] = (await agenda(a.cookie)).datos;
    assert.equal((await agenda(a.cookie)).datos.length, 1);
    assert.ok(new URL(turno.recordatorio).searchParams.get('text')
        .endsWith(`${base}/reservas/${a.slug}#cancelar`));
    const confirmar = (cookie) => pedir('PATCH', `/api/turnos/${turno.id}/estado`,
        { cookie, datos: { estado: 'confirmado' } });
    assert.equal((await confirmar(b.cookie)).estado, 409);
    assert.equal((await confirmar(a.cookie)).estado, 200);

    // Accesos de barberos
    const acceso = (cookie) => pedir('PUT', `/api/usuarios/barberos/${a.barbero.id}`,
        { cookie, datos: { nombre_usuario: 'ana', password: PASSWORD } });
    assert.equal((await acceso(b.cookie)).estado, 404);
    assert.equal((await acceso(a.cookie)).estado, 200);
    assert.equal(
        (await pedir('GET', '/api/usuarios/barberos', { cookie: b.cookie })).datos.length, 1);
    const { cookie: ana } = await ingresar('ana');
    assert.equal((await agenda(ana)).datos.length, 1);
    assert.equal((await pedir('POST', '/api/barberia/renovar',
        { cookie: ana, datos: {} })).estado, 403);

    // La base tampoco acepta la mezcla
    await assert.rejects(pool.query(
        'UPDATE turnos SET barbero_id = $1 WHERE id = $2', [b.barbero.id, turno.id]
    ), { constraint: 'turnos_barbero_misma_barberia' });
});

test('servicios de cada barbero', async () => {
    const a = await armar('sa');
    const b = await armar('sb');
    const url = `/api/barberos/${a.barbero.id}`;
    const asignar = (servicios, cookie = a.cookie) => pedir('PUT', url,
        { cookie, datos: { ...PERSONA, activo: true, servicios } });
    const ver = async () =>
        (await pedir('GET', '/api/barberos', { cookie: a.cookie })).datos[0];
    const publicos = async () =>
        (await pedir('GET', `/api/barberos?barberia=${a.slug}`)).datos;

    assert.deepEqual((await ver()).servicios, [a.servicio.id]);
    assert.equal((await ver()).tiene_horario, true);
    assert.deepEqual(await publicos(),
        [{ id: a.barbero.id, ...PERSONA, servicios: [a.servicio.id] }]);

    // Un servicio ajeno o inválido no cambia nada
    assert.equal((await asignar([b.servicio.id])).estado, 400);
    assert.equal((await asignar(['x'])).estado, 400);
    assert.equal((await asignar([], b.cookie)).estado, 404);
    assert.equal((await asignar(undefined)).estado, 200);
    assert.deepEqual((await ver()).servicios, [a.servicio.id]);

    // Sin servicios el público no lo ve
    assert.equal((await asignar([])).estado, 200);
    assert.deepEqual(await publicos(), []);
    assert.equal((await asignar([a.servicio.id])).estado, 200);

    // Con turnos no se elimina ni se desasigna; sin turnos, sí
    const borrar = (id, cookie) =>
        pedir('DELETE', `/api/servicios/${id}`, { cookie });
    assert.equal((await reservar(a.slug, a)).estado, 201);
    assert.equal((await borrar(a.servicio.id, a.cookie)).estado, 409);
    assert.deepEqual((await ver()).servicios, [a.servicio.id]);
    assert.equal((await borrar(b.servicio.id, a.cookie)).estado, 404);
    assert.equal((await borrar(b.servicio.id, b.cookie)).estado, 200);
});

test('horario semanal de los barberos', async () => {
    const a = await armar('ha');
    const b = await armar('hb');
    const otro = (await pedir('POST', '/api/barberos',
        { cookie: a.cookie, datos: PERSONA })).datos;
    const ver = async (cookie) =>
        (await pedir('GET', '/api/horarios', { cookie })).datos;
    const guardar = async (ids, semana) =>
        (await guardarHorarios(a.cookie, ids, semana)).estado;

    assert.equal((await pedir('GET', '/api/horarios')).estado, 401);

    for (const semana of [
        [[7, '09:00', '10:00']], [[1, '9:00', '10:00']],
        [[1, '10:00', '10:00']], [[1, '09:00', '24:00']],
        [[1, '09:00', '13:00'], [1, '12:00', '18:00']]
    ]) {
        assert.equal(await guardar([a.barbero.id], semana), 400);
    }
    assert.equal(await guardar([], []), 400);
    assert.equal(await guardar([a.barbero.id, b.barbero.id], []), 404);
    assert.equal((await ver(a.cookie)).length, 1);

    // Mañana y tarde, y domingo, iguales para dos barberos
    const semana = [[0, '10:00', '12:00'], [1, '09:00', '10:00'], [1, '15:00', '16:00']];
    assert.equal(await guardar([a.barbero.id, otro.id, otro.id], semana), 200);
    assert.deepEqual(await ver(a.cookie), [a.barbero.id, otro.id].flatMap(
        (barbero_id) => semana.map(([dia_semana, hora_inicio, hora_fin]) =>
            ({ barbero_id, dia_semana, hora_inicio, hora_fin }))));
    assert.equal((await reservar(a.slug, a, '15:30')).estado, 201);
    assert.equal((await reservar(a.slug, a, '12:00')).estado, 409);
    assert.equal((await ver(b.cookie)).length, 1);

    // Una semana vacía deja al barbero sin atender
    assert.equal(await guardar([a.barbero.id], []), 200);
    assert.equal((await reservar(a.slug, a)).estado, 409);
});

test('plantillas de horario', async () => {
    const a = await armar('pa');
    const b = await armar('pb');
    const otro = (await pedir('POST', '/api/barberos',
        { cookie: a.cookie, datos: PERSONA })).datos;
    const normal = {
        nombre: ' Horario normal ', dias: [5, 1, 2, 3, 4, 1],
        horarios: [['16:00', '22:00'], ['10:00', '13:00']]
    };
    const usar = (metodo, ruta, datos, cookie = a.cookie) =>
        pedir(metodo, `/api/plantillas${ruta}`, { cookie, datos });
    const ver = async () => (await pedir('GET', '/api/horarios',
        { cookie: a.cookie })).datos.map((h) =>
        [h.barbero_id, h.dia_semana, h.hora_inicio, h.hora_fin]);

    for (const mal of [
        { nombre: ' ' }, { nombre: 'a'.repeat(61) }, { dias: [] },
        { dias: [7] }, { dias: ['1'] }, { horarios: [] },
        { horarios: [[['10:00'], '13:00']] }, { horarios: [['13:00', '10:00']] },
        { horarios: [['10:00', '13:00'], ['12:00', '15:00']] }
    ]) {
        assert.equal((await usar('POST', '', { ...normal, ...mal })).estado, 400);
    }

    const creada = await usar('POST', '', normal);
    assert.equal(creada.estado, 201);
    const { id } = creada.datos;
    assert.deepEqual(creada.datos, {
        id, nombre: 'Horario normal', dias: [1, 2, 3, 4, 5],
        horarios: [['10:00', '13:00'], ['16:00', '22:00']]
    });
    assert.equal((await usar('POST', '',
        { ...normal, nombre: 'HORARIO NORMAL' })).estado, 409);

    // Cada barbería ve y usa solo las suyas, y en sus barberos
    assert.deepEqual((await usar('GET', '', null, b.cookie)).datos, []);
    assert.equal((await usar('POST', '', normal, b.cookie)).estado, 201);
    assert.equal((await usar('PUT', `/${id}`, normal, b.cookie)).estado, 404);
    assert.equal((await usar('DELETE', `/${id}`, null, b.cookie)).estado, 404);
    assert.equal((await usar('POST', `/${id}/aplicar`,
        { barberos: [b.barbero.id] }, b.cookie)).estado, 404);
    assert.equal((await usar('POST', `/${id}/aplicar`,
        { barberos: [a.barbero.id, b.barbero.id] })).estado, 404);
    assert.equal((await usar('POST', `/${id}/aplicar`,
        { barberos: [] })).estado, 400);

    // En sus días: reemplaza el lunes y conserva el sábado
    await guardarHorarios(a.cookie, [a.barbero.id],
        [[1, '08:00', '20:00'], [6, '09:00', '12:00']]);
    const enDias = (barbero, dias) => dias.flatMap((dia) => [
        [barbero, dia, '10:00', '13:00'], [barbero, dia, '16:00', '22:00']
    ]);
    assert.equal((await usar('POST', `/${id}/aplicar`,
        { barberos: [a.barbero.id] })).estado, 200);
    assert.deepEqual(await ver(), [
        ...enDias(a.barbero.id, [1, 2, 3, 4, 5]),
        [a.barbero.id, 6, '09:00', '12:00']
    ]);
    assert.equal((await reservar(a.slug, a, '16:00')).estado, 201);
    assert.equal((await reservar(a.slug, a, '14:00')).estado, 409);

    // Todos los días, para dos barberos
    assert.equal((await usar('POST', `/${id}/aplicar`, {
        barberos: [a.barbero.id, otro.id], todos_los_dias: true
    })).estado, 200);
    const semana = [a.barbero.id, otro.id].flatMap((barbero) =>
        enDias(barbero, [0, 1, 2, 3, 4, 5, 6]));
    assert.deepEqual(await ver(), semana);

    // Editarla o eliminarla no cambia lo ya aplicado
    const editada = await usar('PUT', `/${id}`,
        { nombre: 'Verano', dias: [6], horarios: [['09:00', '12:00']] });
    assert.equal(editada.datos.nombre, 'Verano');
    assert.equal((await usar('DELETE', `/${id}`)).estado, 200);
    assert.equal((await usar('DELETE', `/${id}`)).estado, 404);
    assert.deepEqual(await ver(), semana);
});

test('feriados y vacaciones', async () => {
    const a = await armar('fa');
    const b = await armar('fb');
    const crear = async (datos) => (await pedir('POST', '/api/barberos',
        { cookie: a.cookie, datos })).datos;
    const otro = await crear({ ...PERSONA, servicios: [a.servicio.id] });
    await guardarHorarios(a.cookie, [otro.id], [[1, '09:00', '10:00']]);

    const cerrar = async (datos, cookie = a.cookie) => (await pedir('POST',
        '/api/bloqueos', { cookie, datos })).estado;
    const ver = async (cookie = a.cookie) =>
        (await pedir('GET', '/api/bloqueos', { cookie })).datos;
    const abrir = async (id, cookie = a.cookie) =>
        (await pedir('DELETE', `/api/bloqueos/${id}`, { cookie })).estado;
    // Lo que ve el cliente y lo que ve el dueño al cargar un turno
    const libres = async (barbero, fecha = LUNES, de = a) => {
        const url = `/api/turnos/disponibles?barbero_id=${barbero.id}` +
            `&servicio_id=${de.servicio.id}&fecha=${fecha}`;
        const { datos } = await pedir('GET', `${url}&barberia=${de.slug}`);
        assert.deepEqual(
            (await pedir('GET', url, { cookie: de.cookie })).datos, datos);
        return datos.length;
    };
    const dia = { desde: LUNES, hasta: LUNES };

    // El bloqueo anterior a esta pantalla sigue en su barbería
    const { cookie: anterior } = await ingresar('anterior');
    assert.deepEqual((await ver(anterior)).map((c) => [c.desde, c.hasta]),
        [['2030-02-04', '2030-02-05']]);

    for (const datos of [
        {}, { desde: LUNES }, { desde: LUNES, hasta: '2030-01-06' },
        { desde: LUNES, hasta: '2203-01-07' }, { ...dia, barbero_id: 'x' },
        { ...dia, motivo: 'x'.repeat(201) },
        { desde: '2020-01-06', hasta: '2020-01-06' }
    ]) {
        assert.equal(await cerrar(datos), 400);
    }
    assert.equal(await cerrar({ ...dia, barbero_id: b.barbero.id }), 404);
    assert.deepEqual(await ver(), []);

    // Vacaciones de uno: el otro atiende, y el turno reservado sigue en pie
    assert.equal((await reservar(a.slug, a)).estado, 201);
    assert.equal(await cerrar({
        barbero_id: a.barbero.id, desde: '2030-01-05', hasta: LUNES,
        motivo: ' Playa '
    }), 201);
    const [vacaciones] = await ver();
    assert.deepEqual(vacaciones, {
        id: vacaciones.id, barbero_id: a.barbero.id, barbero: 'Ana Paz',
        desde: '2030-01-05', hasta: LUNES, motivo: 'Playa',
        turnos: [{ fecha: LUNES, hora: '09:00', cliente: 'Juan',
            telefono: '1155550000', barbero: 'Ana Paz' }]
    });
    assert.equal(await libres(a.barbero), 0);
    assert.equal(await libres(a.barbero, '2030-01-14'), 2);
    assert.equal(await libres(otro), 2);
    assert.equal((await reservar(a.slug, a, '09:30')).estado, 409);
    assert.equal((await pedir('POST', '/api/turnos/panel', {
        cookie: a.cookie, datos: {
            nombre: 'Leo', barbero_id: a.barbero.id,
            servicio_id: a.servicio.id, fecha: LUNES, horario: '09:30'
        }
    })).estado, 409);

    // El mismo día no se cierra dos veces para la misma persona
    assert.equal(await cerrar({ ...dia, barbero_id: a.barbero.id }), 409);

    // Feriado: cierra a todos, también a quien se agrega después
    assert.equal(await cerrar(dia), 201);
    assert.equal(await cerrar(dia), 409);
    const nuevo = await crear({ ...PERSONA, servicios: [a.servicio.id] });
    await guardarHorarios(a.cookie, [nuevo.id], [[1, '09:00', '10:00']]);
    assert.equal(await libres(otro), 0);
    assert.equal(await libres(nuevo), 0);
    assert.equal(await libres(b.barbero, LUNES, b), 2);
    assert.deepEqual(await ver(b.cookie), []);

    // Un turno cancelado deja de figurar
    const feriado = (await ver()).find((c) => c.barbero_id === null);
    assert.equal(feriado.turnos.length, 1);
    await pool.query("UPDATE turnos SET estado = 'cancelado' WHERE barbero_id = $1",
        [a.barbero.id]);
    assert.deepEqual((await ver()).map((c) => c.turnos), [[], []]);

    // Solo su dueño lo vuelve a abrir
    assert.equal(await abrir(feriado.id, b.cookie), 404);
    assert.equal(await abrir('x'), 404);
    assert.equal(await abrir(feriado.id), 200);
    assert.equal(await abrir(feriado.id), 404);
    assert.equal(await libres(otro), 2);
    assert.equal(await libres(a.barbero), 0);
});

test('comisiones y balance', async () => {
    const a = await armar('ba');
    const b = await armar('bb');
    const ver = async (filtro, cookie = a.cookie) =>
        (await pedir('GET', `/api/balance?${filtro}`, { cookie })).datos;
    const comision = async (valor, cookie = a.cookie) => (await pedir('PUT',
        `/api/barberos/${a.barbero.id}`,
        { cookie, datos: { ...PERSONA, activo: true, comision: valor } })).estado;
    const precio = (valor) => pedir('PUT', `/api/servicios/${a.servicio.id}`,
        { cookie: a.cookie, datos: { nombre: 'Corte', precio: valor, duracion: 30 } });
    const completar = async (horario) => {
        assert.equal((await reservar(a.slug, a, horario)).estado, 201);
        const { datos } = await pedir('GET', `/api/turnos?fecha=${LUNES}`,
            { cookie: a.cookie });
        const { id } = datos.find((t) =>
            t.hora === horario && t.estado === 'pendiente');
        for (const estado of ['confirmado', 'completado']) {
            assert.equal((await pedir('PATCH', `/api/turnos/${id}/estado`,
                { cookie: a.cookie, datos: { estado } })).estado, 200);
        }
        return id;
    };

    for (const valor of [-1, 101, '40', null]) {
        assert.equal(await comision(valor), 400);
    }
    for (const filtro of ['', 'fecha=2030-02-31', 'mes=2030-13']) {
        assert.equal((await pedir('GET', `/api/balance?${filtro}`,
            { cookie: a.cookie })).estado, 400);
    }
    assert.deepEqual(await ver(`fecha=${LUNES}`), {
        total: { ...SIN_CAJA, turnos: 0, cobrado: 0, comisiones: 0, barberia: 0 },
        barberos: [], dias: [], medios: [], movimientos: [], sin_completar: []
    });

    // Sin porcentaje avisa; el primero que se carga vale para lo ya completado
    await precio(99.99);
    const primero = await completar('09:00');
    assert.equal((await ver(`fecha=${LUNES}`)).barberos[0].falta_comision, true);
    assert.equal(await comision(50, b.cookie), 404);
    assert.equal(await comision(33.33), 200);
    const uno = {
        ...SIN_CAJA, turnos: 1, cobrado: 99.99, comisiones: 33.33,
        barberia: 66.66
    };
    assert.deepEqual((await ver(`fecha=${LUNES}`)).barberos,
        [{
            barbero: 'Ana Paz', falta_comision: false, anterior: 0,
            a_pagar: 33.33, ...uno
        }]);

    // Un cambio de precio o de porcentaje no toca lo anterior
    await precio(200);
    assert.equal(await comision(undefined), 200);
    assert.equal(await comision(50), 200);
    assert.deepEqual((await ver(`fecha=${LUNES}`)).total, uno);
    await completar('09:30');
    const dos = {
        ...SIN_CAJA, turnos: 2, cobrado: 299.99, comisiones: 133.33,
        barberia: 166.66
    };
    assert.deepEqual((await ver(`fecha=${LUNES}`)).total, dos);

    // El mes suma sus días y nada de los meses vecinos
    await pool.query(
        "UPDATE turnos SET fecha_hora = '2030-01-31 23:30' WHERE id = $1", [primero]);
    const mes = await ver('mes=2030-01');
    assert.deepEqual(mes.total, dos);
    assert.deepEqual(mes.dias.map((d) => [d.fecha, d.cobrado]),
        [[LUNES, 200], ['2030-01-31', 99.99]]);
    assert.equal((await ver('mes=2030-02')).total.turnos, 0);
    assert.equal((await ver('mes=2030-01', b.cookie)).total.turnos, 0);

    // Lo que pasó sin completarse no suma, pero se avisa; lo cancelado, no
    await reservar(a.slug, a, '09:00');
    await pool.query(`UPDATE turnos SET fecha_hora = '2020-01-06 09:00'
        WHERE barbero_id = $1 AND estado = 'pendiente'`, [a.barbero.id]);
    assert.deepEqual((await ver('mes=2020-01')).sin_completar, ['2020-01-06']);
    assert.equal((await ver('mes=2020-01')).total.turnos, 0);
    await pool.query("UPDATE turnos SET estado = 'cancelado' WHERE barbero_id = $1",
        [a.barbero.id]);
    assert.deepEqual((await ver('mes=2020-01')).sin_completar, []);
    assert.equal((await ver('mes=2030-01')).total.turnos, 0);
});

test('caja: medio de pago, propinas, gastos y adelantos', async () => {
    const a = await armar('xa');
    const b = await armar('xb');
    const ver = async (filtro = `fecha=${LUNES}`, cookie = a.cookie) =>
        (await pedir('GET', `/api/balance?${filtro}`, { cookie })).datos;
    const cargar = (datos, cookie = a.cookie) => pedir('POST',
        '/api/balance/movimientos', {
            cookie,
            datos: {
                tipo: 'gasto', fecha: LUNES, monto: 5.5, detalle: 'Toallas',
                medio_pago: 'efectivo', ...datos
            }
        });

    await pedir('PUT', `/api/barberos/${a.barbero.id}`, {
        cookie: a.cookie, datos: { ...PERSONA, activo: true, comision: 40 }
    });
    await reservar(a.slug, a);
    const agenda = async () => (await pedir('GET', `/api/turnos?fecha=${LUNES}`,
        { cookie: a.cookie })).datos[0];
    const { id } = await agenda();
    const cambiar = async (datos) => (await pedir('PATCH',
        `/api/turnos/${id}/estado`, { cookie: a.cookie, datos })).estado;
    const cobro = { estado: 'completado', medio_pago: 'debito', propina: 3 };

    await cambiar({ estado: 'confirmado' });
    for (const malo of [
        { medio_pago: 'cheque' }, { propina: -1 }, { propina: '3' }, { propina: null }
    ]) {
        assert.equal(await cambiar({ ...cobro, ...malo }), 400);
    }
    assert.equal(await cambiar(cobro), 200);
    const cobrado = await agenda();
    assert.deepEqual([cobrado.medio_pago, cobrado.propina], ['debito', 3]);

    for (const malo of [
        { tipo: 'otro' }, { fecha: '2030-02-31' }, { monto: 0 }, { monto: '5' },
        { monto: 1e10 }, { medio_pago: undefined }, { detalle: ' ' },
        { tipo: 'adelanto' }, { tipo: 'adelanto', barbero_id: b.barbero.id }
    ]) {
        assert.equal((await cargar(malo)).estado, 400, JSON.stringify(malo));
    }
    const { datos: gasto } = await cargar();
    assert.equal((await cargar({
        tipo: 'adelanto', monto: 2, detalle: '', barbero_id: a.barbero.id
    })).estado, 201);
    await cargar({ fecha: '2030-01-31', monto: 1 });
    await cargar({ fecha: '2030-02-01', monto: 100 });

    // La propina y el adelanto no cambian lo que queda para la barbería
    const dia = await ver();
    const barbero = {
        turnos: 1, cobrado: 10, comisiones: 4, gastos: 0, barberia: 6,
        propinas: 3, pagado: 2
    };
    assert.deepEqual(dia.total, { ...barbero, gastos: 5.5, barberia: 0.5 });
    assert.deepEqual(dia.barberos,
        [{
            barbero: 'Ana Paz', falta_comision: false, anterior: 0,
            a_pagar: 5, ...barbero
        }]);
    assert.deepEqual(dia.medios, [
        { medio: 'debito', entro: 13, salio: 0, saldo: 13 },
        { medio: 'efectivo', entro: 0, salio: 7.5, saldo: -7.5 }
    ]);
    assert.deepEqual(dia.movimientos.map((m) => [m.tipo, m.monto, m.barbero]),
        [['gasto', 5.5, null], ['adelanto', 2, 'Ana Paz']]);

    const mes = await ver('mes=2030-01');
    assert.equal(mes.total.gastos, 6.5);
    assert.deepEqual(mes.dias.map((d) => [d.fecha, d.barberia]),
        [[LUNES, 0.5], ['2030-01-31', -1]]);

    // El saldo pasa de un mes a otro: lo que falta pagar y lo pagado de más
    const saldo = async (filtro) => (await ver(filtro)).barberos
        .map((f) => [f.anterior, f.pagado, f.a_pagar]);
    const pagar = (fecha, monto) => cargar(
        { tipo: 'pago', detalle: '', barbero_id: a.barbero.id, fecha, monto });
    assert.equal((await cargar({ tipo: 'pago' })).estado, 400);
    assert.deepEqual(await saldo('mes=2030-02'), [[5, 0, 5]]);
    assert.equal((await pagar('2030-02-01', 9)).estado, 201);
    assert.deepEqual(await saldo('mes=2030-01'), [[0, 2, 5]]);
    assert.deepEqual(await saldo('mes=2030-02'), [[5, 9, -4]]);
    assert.deepEqual(await saldo('fecha=2030-02-02'), [[-4, 0, -4]]);
    const marzo = await ver('mes=2030-03');
    assert.deepEqual([marzo.dias, marzo.medios, marzo.total.barberia], [[], [], 0]);
    assert.deepEqual((await ver('mes=2030-03', b.cookie)).barberos, []);
    assert.equal((await ver('mes=2030-02')).total.barberia, -100);

    // Nadie ve ni borra lo de otra barbería
    assert.deepEqual((await ver('mes=2030-01', b.cookie)).movimientos, []);
    const borrar = async (cookie) => (await pedir('DELETE',
        `/api/balance/movimientos/${gasto.id}`, { cookie })).estado;
    assert.equal(await borrar(b.cookie), 404);
    assert.equal(await borrar(a.cookie), 200);
    assert.equal((await ver()).total.barberia, 6);

    // Deshacer quita también la propina y el medio de pago
    assert.equal(await cambiar({ estado: 'confirmado', deshacer: true }), 200);
    const deshecho = await agenda();
    assert.deepEqual([deshecho.medio_pago, deshecho.propina], [null, 0]);
    assert.equal((await ver()).total.propinas, 0);
});

test('comisión propia de un servicio', async () => {
    const a = await armar('ca');
    const barba = (await pedir('POST', '/api/servicios', { cookie: a.cookie,
        datos: { nombre: 'Barba', precio: 100, duracion: 30 } })).datos;
    const guardar = async (cambios) => (await pedir('PUT',
        `/api/barberos/${a.barbero.id}`,
        { cookie: a.cookie, datos: { ...PERSONA, activo: true, ...cambios } })).estado;
    const propias = async () => (await pedir('GET', '/api/barberos',
        { cookie: a.cookie })).datos[0].comisiones;
    const servicios = [a.servicio.id, barba.id];
    // Directo en la base: las reservas de todas las pruebas comparten un tope
    const completar = async (servicio, horario) => {
        const { rows: [{ id }] } = await pool.query(
            `WITH c AS (INSERT INTO clientes (nombre, apellido, barberia_id)
                 SELECT 'Juan', '', barberia_id FROM barberos WHERE id = $1
                 RETURNING id, barberia_id)
             INSERT INTO turnos (cliente_id, barbero_id, servicio_id,
                 fecha_hora, barberia_id, estado)
             SELECT id, $1, $2, $3, barberia_id, 'confirmado' FROM c
             RETURNING id`,
            [a.barbero.id, servicio.id, `${LUNES} ${horario}`]);
        assert.equal((await pedir('PATCH', `/api/turnos/${id}/estado`,
            { cookie: a.cookie, datos: { estado: 'completado' } })).estado, 200);
    };
    const comisiones = async () => (await pedir('GET',
        `/api/balance?fecha=${LUNES}`, { cookie: a.cookie })).datos.total.comisiones;

    for (const valor of [-1, 101, '40', null]) {
        assert.equal(await guardar(
            { servicios, comisiones: { [barba.id]: valor } }), 400);
    }
    assert.equal(await guardar({ servicios, comisiones: null }), 400);

    // Completado sin porcentajes: toma el de su servicio al cargarlos
    assert.equal(await guardar({ servicios }), 200);
    await completar(barba, '09:00');
    assert.equal(await guardar(
        { servicios, comision: 40, comisiones: { [barba.id]: 25.5 } }), 200);
    assert.deepEqual(await propias(), { [barba.id]: 25.5 });
    assert.equal(await comisiones(), 25.5);

    // El otro servicio usa el general; cambiar los dos no toca lo anterior
    await completar(a.servicio, '09:30');
    assert.equal(await comisiones(), 29.5);
    assert.equal(await guardar(
        { servicios, comision: 90, comisiones: { [barba.id]: 0 } }), 200);
    assert.equal(await comisiones(), 29.5);

    // Un 0 propio vale 0, no el general
    await completar(barba, '10:00');
    assert.equal(await comisiones(), 29.5);

    // Deshacer lo saca del balance; al completarlo de nuevo usa lo actual
    const { rows: [{ id }] } = await pool.query(
        `SELECT id FROM turnos WHERE barbero_id = $1 AND servicio_id = $2`,
        [a.barbero.id, a.servicio.id]);
    const cambiar = async (datos) => (await pedir('PATCH',
        `/api/turnos/${id}/estado`, { cookie: a.cookie, datos })).estado;
    const deshacer = { estado: 'confirmado', deshacer: true };
    assert.equal(await cambiar({ estado: 'confirmado' }), 409);
    assert.equal(await cambiar({ estado: 'cancelado', deshacer: true }), 400);
    assert.equal(await cambiar(deshacer), 200);
    assert.equal(await cambiar(deshacer), 409);
    assert.equal(await comisiones(), 25.5);
    assert.equal(await cambiar({ estado: 'completado' }), 200);
    assert.equal(await comisiones(), 34.5);

    // Sin mandarlas se conservan; vacías vuelven al general
    assert.equal(await guardar({ servicios }), 200);
    assert.deepEqual(await propias(), { [barba.id]: 0 });
    assert.equal(await guardar({ servicios, comisiones: {} }), 200);
    assert.deepEqual(await propias(), {});

    // El público no ve porcentajes
    const { datos: [publico] } =
        await pedir('GET', `/api/barberos?barberia=${a.slug}`);
    assert.deepEqual(Object.keys(publico), ['id', 'nombre', 'apellido', 'servicios']);
});

test('la clave vencida bloquea panel y reservas hasta renovar', async () => {
    const v = await armar('v');
    const { cookie, slug } = v;
    await pool.query(
        "UPDATE barberias SET activa_hasta = now() - interval '1 day' WHERE slug = $1",
        [slug]);

    const ver = async (ruta, sesion) =>
        (await pedir('GET', ruta, { cookie: sesion })).estado;
    assert.equal(await ver('/api/clientes', cookie), 402);
    assert.equal(await ver('/api/turnos', cookie), 402);
    assert.equal(await ver(`/api/barberia/publica?barberia=${slug}`), 402);
    assert.equal((await reservar(slug, v)).estado, 402);
    assert.equal((await pedir('PUT', '/api/barberia',
        { cookie, datos: { nombre: 'Z' } })).estado, 402);
    assert.equal((await pedir('GET', '/api/barberia', { cookie })).datos.activa, false);

    const renovar = (clave) =>
        pedir('POST', '/api/barberia/renovar', { cookie, datos: { clave } });
    assert.equal((await renovar('mala')).estado, 400);

    const clave = await crearClave();
    const primera = await renovar(clave);
    assert.equal(primera.estado, 200);
    assert.equal(await ver('/api/clientes', cookie), 200);
    assert.equal((await reservar(slug, v)).estado, 201);
    assert.equal((await renovar(clave)).estado, 400);

    // Renovar antes de vencer suma el mes al final
    const segunda = await renovar(await crearClave());
    const dias = (new Date(segunda.datos.activa_hasta)
        - new Date(primera.datos.activa_hasta)) / 86400000;
    assert.ok(dias > 27 && dias < 32, `${dias}`);
});

test('nombre y logo de la barbería', async () => {
    const { cookie } = await registrar('l');
    const { slug } = (await pedir('GET', '/api/barberia', { cookie })).datos;
    const subir = (cuerpo, sesion = cookie) => pedir('PUT', '/api/barberia/logo',
        { cookie: sesion, cuerpo, tipo: 'image/png' });

    assert.equal((await pedir('GET', `/api/barberia/logo/${slug}`)).estado, 404);
    assert.equal((await subir(PNG, null)).estado, 401);
    assert.equal((await subir(Buffer.from('<svg onload="x">'))).estado, 400);
    assert.equal((await subir(Buffer.alloc(2 * 1024 * 1024))).estado, 413);
    assert.equal((await subir(PNG)).estado, 200);

    const logo = await pedir('GET', `/api/barberia/logo/${slug}`);
    assert.equal(logo.tipo, 'image/png');
    assert.deepEqual(Buffer.from(logo.datos), PNG);

    await pedir('PUT', '/api/barberia', { cookie, datos: { nombre: 'Nueva' } });
    assert.deepEqual(
        (await pedir('GET', `/api/barberia/publica?barberia=${slug}`)).datos,
        { nombre: 'Nueva', slug, tiene_logo: true, logo_version: 1 });

    const cache = async (version) => (await fetch(
        `${base}/api/barberia/logo/${slug}?v=${version}`
    )).headers.get('cache-control');
    assert.match(await cache(1), /immutable/);
    assert.equal((await subir(PNG)).estado, 200);
    assert.equal(await cache(1), 'no-cache');
    assert.match(await cache(2), /immutable/);
});

test('el cliente cancela con su celular', async () => {
    const uno = await armar('cancela-uno');
    const dos = await armar('cancela-dos');
    await reservar(uno.slug, uno);
    await reservar(uno.slug, uno, '09:30');
    await reservar(dos.slug, dos);

    const accion = (nombre, slug, datos) =>
        pedir('POST', `/api/turnos/${nombre}?barberia=${slug}`, { datos });
    const buscar = (telefono, slug = uno.slug) =>
        accion('buscar', slug, { telefono });
    const cancelar = (turno_id, telefono = '1155550000', slug = uno.slug) =>
        accion('cancelar', slug, { turno_id, telefono });

    // Encuentra el número escrito de otra forma, y no revela el nombre
    const { datos: turnos } = await buscar('+54 9 11 5555-0000');
    assert.deepEqual(turnos.map((t) => t.hora), ['09:00', '09:30']);
    assert.deepEqual(Object.keys(turnos[0]),
        ['id', 'fecha', 'hora', 'servicio', 'barbero', 'estado']);
    assert.equal(turnos[0].estado, 'pendiente');

    // El archivo para el calendario, con la hora en UTC
    const evento = (horario) => pedir('GET',
        `/api/turnos/evento?barberia=${uno.slug}&barbero_id=${uno.barbero.id}` +
        `&servicio_id=${uno.servicio.id}&fecha=${LUNES}&horario=${horario}`);
    const { tipo, datos: archivo } = await evento('09:00');
    assert.match(tipo, /^text\/calendar/);
    assert.match(Buffer.from(archivo).toString(), /DTSTART:20300107T120000Z\r\n/);
    assert.equal((await evento('9')).estado, 400);
    assert.deepEqual((await buscar('1155550001')).datos, []);
    assert.equal((await buscar('123')).estado, 400);
    assert.equal((await buscar(undefined)).estado, 400);

    // Ni otro celular ni otra barbería pueden cancelarlo
    const [{ id }, { id: segundo }] = turnos;
    assert.equal((await cancelar(id, '1155550001')).estado, 409);
    assert.equal((await cancelar(id, '1155550000', dos.slug)).estado, 409);
    assert.equal((await cancelar('x')).estado, 400);

    // Cancela uno solo, una vez, y libera el horario
    assert.equal((await cancelar(id)).estado, 200);
    assert.equal((await cancelar(id)).estado, 409);
    assert.deepEqual((await buscar('1155550000')).datos.map((t) => t.id), [segundo]);
    assert.equal((await buscar('1155550000', dos.slug)).datos.length, 1);
    assert.equal((await reservar(uno.slug, uno)).estado, 201);

    // Un turno que ya empezó no se cancela
    await pool.query(
        "UPDATE turnos SET fecha_hora = '2020-01-06 09:00' WHERE id = $1", [segundo]);
    assert.equal((await cancelar(segundo)).estado, 409);
});
