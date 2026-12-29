const pool = require('../config/db');
const {
    ERROR_PASSWORD, passwordValida, hashear
} = require('../utils/password');

// Barberos activos con su usuario, si ya lo tienen
exports.obtenerBarberos = async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT b.id, TRIM(b.nombre || ' ' || b.apellido) AS barbero,
                    u.nombre_usuario
             FROM barberos b
             LEFT JOIN usuarios u ON u.barbero_id = b.id
             WHERE b.activo AND b.barberia_id = $1
             ORDER BY barbero`,
            [req.barberia.id]
        );

        res.json(rows);
    } catch (error) {
        console.error('Error al listar usuarios:', error.message);
        res.status(500).json({ error: 'No se pudieron obtener los usuarios' });
    }
};

// Crear el usuario de un barbero o reemplazar su usuario y contraseña
exports.guardarBarbero = async (req, res) => {
    const { id } = req.params;
    const { nombre_usuario, password } = req.body || {};
    const usuario = typeof nombre_usuario === 'string'
        ? nombre_usuario.trim() : '';

    if (!/^\d{1,9}$/.test(id) || !usuario || usuario.length > 50) {
        return res.status(400).json({ error: 'Elegí un barbero y un usuario' });
    }

    if (!passwordValida(password)) {
        return res.status(400).json({ error: ERROR_PASSWORD });
    }

    try {
        const { rowCount } = await pool.query(
            `INSERT INTO usuarios
                 (nombre_usuario, password_hash, rol, barbero_id, barberia_id)
             SELECT $2, $3, 'barbero', id, barberia_id FROM barberos
             WHERE id = $1 AND activo AND barberia_id = $4
             ON CONFLICT (barbero_id) DO UPDATE
             SET nombre_usuario = EXCLUDED.nombre_usuario,
                 password_hash = EXCLUDED.password_hash,
                 activo = TRUE`,
            [id, usuario, await hashear(password), req.barberia.id]
        );

        if (rowCount === 0) {
            return res.status(404).json({ error: 'Barbero no encontrado' });
        }

        // La contraseña anterior deja de servir también donde ya había entrado
        await pool.query(
            "DELETE FROM session WHERE sess->'usuario'->>'barbero_id' = $1",
            [String(Number(id))]
        );

        res.json({ mensaje: 'Acceso guardado' });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'Ese usuario ya existe' });
        }

        console.error('Error al guardar el usuario:', error.message);
        res.status(500).json({ error: 'No se pudo guardar el acceso' });
    }
};
