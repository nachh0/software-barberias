const { test, before, after } = require('node:test');
const assert = require('node:assert');

// Nunca usar DATABASE_URL: estas pruebas borran la base
if (!process.env.TEST_DATABASE_URL) {
    throw new Error('Falta TEST_DATABASE_URL');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const pool = require('../config/db');
const migrar = require('../database/migrar');
const app = require('../app');
const { nuevaClave, hashClave } = require('../utils/seguridad');

const PNG = Buffer.from('89504e470d0a1a0a00000000', 'hex');
let servidor;
let base;

async function pedir(metodo, ruta, { cookie, datos, cuerpo, tipo } = {}) {
    const respuesta = await fetch(base + ruta, {
        method: metodo,
        headers: {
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

const registrar = async (email, extra) => pedir('POST', '/api/cuenta/registrar', {
    datos: {
        clave: await crearClave(),
        nombre: 'Barbería Ñandú',
        email,
        contrasena: 'secreta123',
        ...extra
    }
});

const vencer = (email) => pool.query(
    `UPDATE barberias SET activa_hasta = now() - interval '1 day'
     WHERE id = (SELECT barberia_id FROM duenos WHERE email = $1)`,
    [email]
);

before(async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    // Simula la base anterior, con un cliente ya cargado
    await pool.query(require('fs').readFileSync(
        `${__dirname}/../database/migraciones/001_inicial.sql`, 'utf8'
    ));
    await pool.query(
        "INSERT INTO clientes (nombre, apellido) VALUES ('Viejo', 'Dato')"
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

test('sin sesión no se accede a nada', async () => {
    for (const ruta of ['cuenta', 'clientes', 'barberos', 'servicios', 'barberia/logo']) {
        assert.equal((await pedir('GET', `/api/${ruta}`)).estado, 401, ruta);
    }
});

test('la clave es obligatoria y sirve una sola vez', async () => {
    assert.equal((await registrar('x@x.com', { clave: 'ZZZZ' })).estado, 400);
    assert.equal((await registrar('x@x.com', { clave: undefined })).estado, 400);

    const clave = await crearClave();
    const resultados = await Promise.all([
        registrar('u1@x.com', { clave }),
        registrar('u2@x.com', { clave: clave.toLowerCase().replaceAll('-', '') })
    ]);
    assert.deepEqual(resultados.map(r => r.estado).sort(), [201, 400]);
});

test('un email repetido no gasta la clave', async () => {
    await registrar('rep@x.com');
    const clave = await crearClave();
    assert.equal((await registrar('REP@x.com', { clave })).estado, 409);
    assert.equal((await registrar('rep2@x.com', { clave })).estado, 201);
});

test('cada dueño solo ve y modifica lo suyo', async () => {
    const { cookie: a } = await registrar('a@x.com');
    const { cookie: b } = await registrar('b@x.com');
    const persona = { nombre: 'Ana', apellido: 'Paz' };
    const casos = [
        ['clientes', persona, persona, 'DELETE', ''],
        ['barberos', persona, { ...persona, activo: true }, 'PATCH', '/desactivar'],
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

    const { rows } = await pool.query(
        'SELECT nombre FROM clientes WHERE barberia_id IS NULL'
    );
    assert.deepEqual(rows, [{ nombre: 'Viejo' }]);
});

test('la base rechaza turnos que mezclan barberías', async () => {
    const { cookie: a } = await registrar('ta@x.com');
    const { cookie: b } = await registrar('tb@x.com');
    const persona = { nombre: 'Ana', apellido: 'Paz' };
    const crear = async (cookie, tabla, datos) =>
        (await pedir('POST', `/api/${tabla}`, { cookie, datos })).datos;
    const cliente = await crear(a, 'clientes', persona);
    const servicio = await crear(a, 'servicios', { nombre: 'Corte', precio: 1, duracion: 30 });
    const propio = await crear(a, 'barberos', persona);
    const ajeno = await crear(b, 'barberos', persona);
    const turno = (barbero) => pool.query(
        `INSERT INTO turnos (barberia_id, cliente_id, barbero_id, servicio_id, fecha_hora)
         VALUES ($1, $2, $3, $4, now())`,
        [cliente.barberia_id, cliente.id, barbero.id, servicio.id]
    );

    await turno(propio);
    await assert.rejects(turno(ajeno), { constraint: 'turnos_barbero_misma_barberia' });
});

test('la clave vencida bloquea el panel hasta renovar', async () => {
    const { cookie } = await registrar('v@x.com');
    await vencer('v@x.com');

    assert.equal((await pedir('GET', '/api/clientes', { cookie })).estado, 402);
    assert.equal((await pedir('PUT', '/api/barberia', { cookie, datos: { nombre: 'Z' } })).estado, 402);
    assert.equal((await pedir('GET', '/api/cuenta', { cookie })).datos.barberia.activa, false);

    const renovar = (clave) =>
        pedir('POST', '/api/cuenta/renovar', { cookie, datos: { clave } });
    assert.equal((await renovar('mala')).estado, 400);

    const clave = await crearClave();
    const primera = await renovar(clave);
    assert.equal(primera.estado, 200);
    assert.equal((await pedir('GET', '/api/clientes', { cookie })).estado, 200);
    assert.equal((await renovar(clave)).estado, 400);

    // Renovar antes de vencer suma el mes al final
    const segunda = await renovar(await crearClave());
    const dias = (new Date(segunda.datos.activa_hasta)
        - new Date(primera.datos.activa_hasta)) / 86400000;
    assert.ok(dias > 27 && dias < 32, `${dias}`);
});

test('ingresar, salir y límite de intentos', async () => {
    await registrar('i@x.com');
    const ingresar = (contrasena, email = 'i@x.com') =>
        pedir('POST', '/api/cuenta/ingresar', { datos: { email, contrasena } });

    assert.equal((await ingresar('incorrecta')).estado, 401);
    assert.equal((await ingresar('secreta123', 'nadie@x.com')).estado, 401);

    const { estado, cookie } = await ingresar('secreta123', ' I@X.com ');
    assert.equal(estado, 200);
    assert.equal((await pedir('GET', '/api/cuenta', { cookie })).estado, 200);
    await pedir('POST', '/api/cuenta/salir', { cookie });
    assert.equal((await pedir('GET', '/api/cuenta', { cookie })).estado, 401);

    for (let i = 0; i < 10; i++) await ingresar('incorrecta');
    assert.equal((await ingresar('secreta123')).estado, 429);
});

test('nombre y logo de la barbería', async () => {
    const { cookie } = await registrar('l@x.com');
    const subir = (cuerpo, tipo = 'image/png') =>
        pedir('PUT', '/api/barberia/logo', { cookie, cuerpo, tipo });

    assert.equal((await pedir('GET', '/api/barberia/logo', { cookie })).estado, 404);
    assert.equal((await subir(Buffer.from('<svg onload="x">'))).estado, 400);
    assert.equal((await subir(Buffer.alloc(2 * 1024 * 1024))).estado, 413);
    assert.equal((await subir(PNG)).estado, 200);

    const logo = await pedir('GET', '/api/barberia/logo', { cookie });
    assert.equal(logo.tipo, 'image/png');
    assert.deepEqual(Buffer.from(logo.datos), PNG);

    await pedir('PUT', '/api/barberia', { cookie, datos: { nombre: 'Nueva' } });
    const { barberia } = (await pedir('GET', '/api/cuenta', { cookie })).datos;
    assert.equal(barberia.nombre, 'Nueva');
    assert.match(barberia.slug, /^barberia-nandu/);
});
