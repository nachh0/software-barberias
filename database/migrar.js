const fs = require('fs');
const path = require('path');
const { enTransaccion } = require('../config/db');

const carpeta = path.join(__dirname, 'migraciones');

// Aplica, en orden y una sola vez, los archivos de database/migraciones
module.exports = () => enTransaccion(async (cliente) => {
    // Evita que dos procesos migren al mismo tiempo
    await cliente.query('SELECT pg_advisory_xact_lock(72001)');
    await cliente.query(
        `CREATE TABLE IF NOT EXISTS migraciones (
            archivo TEXT PRIMARY KEY,
            aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
        )`
    );

    const { rows } = await cliente.query('SELECT archivo FROM migraciones');
    const aplicadas = new Set(rows.map(fila => fila.archivo));

    for (const archivo of fs.readdirSync(carpeta).sort()) {
        if (aplicadas.has(archivo)) continue;

        await cliente.query(
            fs.readFileSync(path.join(carpeta, archivo), 'utf8')
        );
        await cliente.query(
            'INSERT INTO migraciones (archivo) VALUES ($1)',
            [archivo]
        );
        console.log(`Migración aplicada: ${archivo}`);
    }
});
