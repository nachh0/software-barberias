require('dotenv').config();

const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL
});

// Neon corta las conexiones inactivas; sin esto el servidor se caería
pool.on('error', (error) => {
    console.error('Conexión inactiva cerrada:', error.message);
});

// Ejecuta todo o nada
pool.enTransaccion = async (tarea) => {
    const cliente = await pool.connect();
    let fallo;

    try {
        await cliente.query('BEGIN');
        const resultado = await tarea(cliente);
        await cliente.query('COMMIT');
        return resultado;
    } catch (error) {
        await cliente.query('ROLLBACK').catch((e) => { fallo = e; });
        throw error;
    } finally {
        cliente.release(fallo);
    }
};

module.exports = pool;
