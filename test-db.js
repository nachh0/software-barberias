const pool = require('./config/db');

async function probarConexion() {
    try {
        const resultado = await pool.query(
            'SELECT NOW() AS fecha'
        );

        console.log('Conexión a Neon exitosa');
        console.log(resultado.rows);
    } catch (error) {
        console.error('Error de conexión:', error.message);
    } finally {
        await pool.end();
    }
}

probarConexion();