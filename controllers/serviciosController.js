const pool = require('../config/db');

function datosValidos({ nombre, precio, duracion }) {
    return typeof nombre === 'string' &&
        nombre.trim().length > 0 &&
        nombre.trim().length <= 100 &&
        typeof precio === 'number' &&
        Number.isFinite(precio) &&
        precio >= 0 &&
        precio < 1e10 && // lo que entra en la columna
        Number.isInteger(duracion) &&
        duracion > 0 &&
        duracion <= 720;
}

// Listar servicios
exports.obtenerServicios = async (req, res) => {
    try {
        const resultado = await pool.query(
            `SELECT * FROM servicios WHERE barberia_id = $1
             ORDER BY nombre`,
            [req.barberia.id]
        );

        res.json(resultado.rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            error: 'Error al obtener los servicios'
        });
    }
};

// Registrar un servicio
exports.crearServicio = async (req, res) => {
    const datos = req.body || {};

    if (!datosValidos(datos)) {
        return res.status(400).json({
            error: 'Revisá el nombre, precio y duración'
        });
    }

    const { nombre, precio, duracion } = datos;

    try {
        const resultado = await pool.query(
            `INSERT INTO servicios (nombre, precio, duracion, barberia_id)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [nombre.trim(), precio, duracion, req.barberia.id]
        );

        res.status(201).json(resultado.rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            error: 'Error al registrar el servicio'
        });
    }
};

// Modificar un servicio
exports.actualizarServicio = async (req, res) => {
    const { id } = req.params;
    const datos = req.body || {};

    if (!datosValidos(datos)) {
        return res.status(400).json({
            error: 'Revisá el nombre, precio y duración'
        });
    }

    const { nombre, precio, duracion } = datos;

    try {
        const resultado = await pool.query(
            `UPDATE servicios
             SET nombre = $1, precio = $2, duracion = $3
             WHERE id = $4 AND barberia_id = $5
             RETURNING *`,
            [nombre.trim(), precio, duracion, id, req.barberia.id]
        );

        if (resultado.rowCount === 0) {
            return res.status(404).json({
                error: 'Servicio no encontrado'
            });
        }

        res.json(resultado.rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            error: 'Error al modificar el servicio'
        });
    }
};

// Eliminar un servicio
exports.eliminarServicio = async (req, res) => {
    const { id } = req.params;

    try {
        // Se quita también a los barberos; con turnos asociados no se borra nada
        const resultado = await pool.enTransaccion(async (db) => {
            await db.query(
                `DELETE FROM barbero_servicio
                 WHERE servicio_id = (SELECT id FROM servicios
                     WHERE id = $1 AND barberia_id = $2)`,
                [id, req.barberia.id]
            );
            return db.query(
                `DELETE FROM servicios
                 WHERE id = $1 AND barberia_id = $2 RETURNING id`,
                [id, req.barberia.id]
            );
        });

        if (resultado.rowCount === 0) {
            return res.status(404).json({
                error: 'Servicio no encontrado'
            });
        }

        res.json({ mensaje: 'Servicio eliminado' });
    } catch (error) {
        if (error.code === '23503') {
            return res.status(409).json({
                error: 'El servicio tiene turnos y no se puede eliminar. ' +
                    'Para dejar de ofrecerlo, quitáselo a los barberos.'
            });
        }

        console.error(error.message);
        res.status(500).json({
            error: 'Error al eliminar el servicio'
        });
    }
};
