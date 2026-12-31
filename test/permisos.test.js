const { test } = require('node:test');
const assert = require('node:assert');
const express = require('express');

// Base simulada: la prueba nunca toca la real
const pool = require('../config/db');
let ultimaConsulta;
let claveVigente = true;
pool.enTransaccion = (tarea) => tarea(pool);
pool.query = async (sql) => {
    if (sql.includes('FROM barberias')) {
        return { rows: [{ id: 1, activa: claveVigente }] };
    }

    ultimaConsulta = sql;
    return { rows: [], rowCount: 1 };
};

const app = express();
app.use(express.json());
app.use((req, res, next) => {
    const rol = req.get('x-rol');
    req.session = rol ? { usuario: { rol, barberia_id: 1 } } : {};
    next();
});
for (const ruta of ['clientes', 'barberos', 'servicios', 'turnos', 'usuarios', 'horarios', 'bloqueos', 'plantillas', 'balance']) {
    app.use(`/${ruta}`, require(`../routes/${ruta}`));
}

test('permisos de la API', async (t) => {
    const servidor = app.listen(0);
    t.after(() => servidor.close());

    const pedir = async (metodo, ruta, rol) => (await fetch(
        `http://localhost:${servidor.address().port}${ruta}`,
        { method: metodo, headers: rol ? { 'x-rol': rol } : {} }
    )).status;

    const privadas = [
        ['GET', '/clientes'], ['POST', '/clientes'],
        ['PUT', '/clientes/1'], ['DELETE', '/clientes/1'],
        ['POST', '/barberos'], ['PUT', '/barberos/1'],
        ['PATCH', '/barberos/1/desactivar'],
        ['POST', '/servicios'], ['PUT', '/servicios/1'],
        ['DELETE', '/servicios/1'],
        ['GET', '/usuarios/barberos'], ['PUT', '/usuarios/barberos/1'],
        ['PATCH', '/turnos/1/estado'], ['PATCH', '/turnos/1/aviso'],
        ['POST', '/turnos/panel'],
        ['GET', '/horarios'], ['PUT', '/horarios'],
        ['GET', '/bloqueos'], ['POST', '/bloqueos'],
        ['DELETE', '/bloqueos/1'],
        ['GET', '/plantillas'], ['POST', '/plantillas'],
        ['PUT', '/plantillas/1'], ['DELETE', '/plantillas/1'],
        ['POST', '/plantillas/1/aplicar'],
        ['GET', '/balance'], ['POST', '/balance/movimientos'],
        ['DELETE', '/balance/movimientos/1']
    ];

    for (const [metodo, ruta] of privadas) {
        assert.equal(await pedir(metodo, ruta), 401, `${metodo} ${ruta}`);
        assert.equal(await pedir(metodo, ruta, 'barbero'), 403);
        assert.ok(![401, 403].includes(await pedir(metodo, ruta, 'dueno')));
    }

    assert.equal(await pedir('GET', '/turnos'), 401);
    assert.equal(await pedir('GET', '/turnos', 'dueno'), 200);
    assert.equal(await pedir('GET', '/turnos/cantidades'), 401);

    // El público entra con el link de una barbería
    assert.equal(await pedir('GET', '/servicios'), 401);
    assert.equal(await pedir('GET', '/servicios?barberia=a'), 200);
    assert.equal(await pedir('GET', '/barberos?barberia=a'), 200);
    assert.doesNotMatch(ultimaConsulta, /\*|telefono/);

    // Un dueño que mira el link de otra barbería es público
    await pedir('GET', '/barberos?barberia=a', 'dueno');
    assert.doesNotMatch(ultimaConsulta, /\*|telefono/);

    await pedir('GET', '/barberos', 'dueno');
    assert.match(ultimaConsulta, /\*/);

    // Con la clave vencida no entra nadie, tampoco a reservar
    claveVigente = false;
    for (const [metodo, ruta] of [
        ...privadas, ['GET', '/turnos'],
        ['GET', '/barberos?barberia=a'], ['GET', '/servicios?barberia=a'],
        ['GET', '/turnos/disponibles?barberia=a'], ['POST', '/turnos?barberia=a']
    ]) {
        assert.equal(await pedir(metodo, ruta, 'dueno'), 402, `${metodo} ${ruta}`);
    }
});
