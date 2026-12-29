// Genera una clave de activación de un mes: npm run clave
const pool = require('../config/db');
const migrar = require('../database/migrar');
const { nuevaClave, hashClave } = require('../utils/claves');

async function generar() {
    await migrar();

    const clave = nuevaClave();
    await pool.query(
        'INSERT INTO claves_activacion (codigo_hash) VALUES ($1)',
        [hashClave(clave)]
    );

    console.log(`\nClave de activación por un mes: ${clave}`);
    console.log('Copiala ahora: no se puede volver a ver.');
}

generar()
    .catch((error) => {
        console.error('No se pudo generar la clave:', error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
