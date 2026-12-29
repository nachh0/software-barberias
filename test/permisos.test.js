const { test } = require('node:test');
const assert = require('node:assert');
const express = require('express');

// Base simulada: la prueba nunca toca la real
const pool = require('../config/db');
let ultimaConsulta;
pool.query = async (sql) => {
    ultimaConsulta = sql;
    return { rows: [], rowCount: 1 };
};

const app = express();
app.use(express.json());
app.use((req, res, next) => {
    const rol = req.get('x-rol');
    req.session = rol ? { usuario: { rol } } : {};
    next();
});
for (const ruta of ['clientes', 'barberos', 'servicios', 'turnos', 'usuarios']) {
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
        ['PATCH', '/turnos/1/estado']
    ];

    for (const [metodo, ruta] of privadas) {
        assert.equal(await pedir(metodo, ruta), 401, `${metodo} ${ruta}`);
        assert.equal(await pedir(metodo, ruta, 'barbero'), 403);
        assert.ok(![401, 403].includes(await pedir(metodo, ruta, 'dueno')));
    }

    assert.equal(await pedir('GET', '/turnos'), 401);
    assert.equal(await pedir('GET', '/turnos', 'dueno'), 200);

    assert.equal(await pedir('GET', '/servicios'), 200);
    assert.equal(await pedir('GET', '/barberos'), 200);
    assert.doesNotMatch(ultimaConsulta, /\*|telefono/);

    await pedir('GET', '/barberos', 'dueno');
    assert.match(ultimaConsulta, /\*/);
});
