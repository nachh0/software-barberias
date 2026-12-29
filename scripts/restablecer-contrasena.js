// Da una contraseña nueva a un dueño: npm run contrasena -- usuario
const pool = require('../config/db');
const { nuevaClave } = require('../utils/claves');
const { hashear } = require('../utils/password');

async function restablecer() {
    const usuario = (process.argv[2] || '').trim();
    const password = nuevaClave();

    const { rows: [dueno] } = await pool.query(
        `UPDATE usuarios SET password_hash = $1
         WHERE nombre_usuario = $2 AND rol = 'dueno' RETURNING id`,
        [await hashear(password), usuario]
    );

    if (!dueno) throw new Error(`no hay un dueño con el usuario "${usuario}"`);

    // La contraseña anterior deja de servir también donde ya había entrado
    await pool.query(
        "DELETE FROM session WHERE sess->'usuario'->>'id' = $1",
        [String(dueno.id)]
    );
    console.log(`Contraseña nueva para ${usuario}: ${password}`);
}

restablecer()
    .catch((error) => {
        console.error('No se pudo cambiar la contraseña:', error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
