// Uso: npm run contrasena -- email@del-dueno.com
const pool = require('../config/db');
const { nuevaClave, hashContrasena } = require('../utils/seguridad');

async function restablecer() {
    const email = (process.argv[2] || '').trim().toLowerCase();
    const contrasena = nuevaClave();

    const { rows: [dueno] } = await pool.query(
        'UPDATE duenos SET contrasena_hash = $1 WHERE email = $2 RETURNING id',
        [await hashContrasena(contrasena), email]
    );

    if (!dueno) throw new Error(`no hay un dueño con el email "${email}"`);

    // Cierra las sesiones abiertas con la contraseña anterior
    await pool.query('DELETE FROM sesiones WHERE dueno_id = $1', [dueno.id]);
    console.log(`Contraseña nueva para ${email}: ${contrasena}`);
}

restablecer()
    .catch((error) => {
        console.error('No se pudo cambiar la contraseña:', error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
