const pool = require('../config/db');

// Obtener los barberos: el público solo ve los activos y sin teléfono
exports.obtenerBarberos = async (req, res) => {
    try {
        const resultado = await pool.query(
            req.publico
                ? `SELECT id, nombre, apellido FROM barberos
                   WHERE barberia_id = $1 AND activo
                   ORDER BY nombre, apellido`
                : `SELECT * FROM barberos WHERE barberia_id = $1
                   ORDER BY nombre, apellido`,
            [req.barberia.id]
        );

        res.json(resultado.rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            error: 'Error al obtener los barberos'
        });
    }
};

// Registrar un barbero
exports.crearBarbero = async (req, res) => {
    const { nombre, apellido, telefono } = req.body || {};

    if (
        typeof nombre !== 'string' || !nombre.trim() ||
        typeof apellido !== 'string' || !apellido.trim()
    ) {
        return res.status(400).json({
            error: 'El nombre y el apellido son obligatorios'
        });
    }

    try {
        const resultado = await pool.query(
            `INSERT INTO barberos (nombre, apellido, telefono, barberia_id)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [nombre.trim(), apellido.trim(), telefono || null, req.barberia.id]
        );

        res.status(201).json(resultado.rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            error: 'Error al registrar el barbero'
        });
    }
};

// Modificar un barbero
exports.actualizarBarbero = async (req, res) => {
    const { id } = req.params;
    const { nombre, apellido, telefono, activo } = req.body || {};

    if (
        typeof nombre !== 'string' || !nombre.trim() ||
        typeof apellido !== 'string' || !apellido.trim() ||
        typeof activo !== 'boolean'
    ) {
        return res.status(400).json({
            error: 'Datos del barbero inválidos'
        });
    }

    try {
        const resultado = await pool.query(
            `UPDATE barberos
             SET nombre = $1,
                 apellido = $2,
                 telefono = $3,
                 activo = $4
             WHERE id = $5 AND barberia_id = $6
             RETURNING *`,
            [
                nombre.trim(),
                apellido.trim(),
                telefono || null,
                activo,
                id,
                req.barberia.id
            ]
        );

        if (resultado.rowCount === 0) {
            return res.status(404).json({
                error: 'Barbero no encontrado'
            });
        }

        res.json(resultado.rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            error: 'Error al modificar el barbero'
        });
    }
};

// Desactivar un barbero sin borrar su historial
exports.desactivarBarbero = async (req, res) => {
    const { id } = req.params;

    try {
        const resultado = await pool.query(
            `UPDATE barberos
             SET activo = false
             WHERE id = $1 AND barberia_id = $2
             RETURNING *`,
            [id, req.barberia.id]
        );

        if (resultado.rowCount === 0) {
            return res.status(404).json({
                error: 'Barbero no encontrado'
            });
        }

        res.json(resultado.rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            error: 'Error al desactivar el barbero'
        });
    }
};