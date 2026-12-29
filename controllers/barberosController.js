const pool = require('../config/db');

// Obtener los barberos: el público solo ve los activos y sin teléfono
exports.obtenerBarberos = async (req, res) => {
    const esDueno = req.session.usuario?.rol === 'dueno';

    try {
        const resultado = await pool.query(
            esDueno
                ? 'SELECT * FROM barberos ORDER BY nombre, apellido'
                : `SELECT id, nombre, apellido FROM barberos
                   WHERE activo ORDER BY nombre, apellido`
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
            `INSERT INTO barberos (nombre, apellido, telefono)
             VALUES ($1, $2, $3)
             RETURNING *`,
            [nombre.trim(), apellido.trim(), telefono || null]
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
             WHERE id = $5
             RETURNING *`,
            [
                nombre.trim(),
                apellido.trim(),
                telefono || null,
                activo,
                id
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
             WHERE id = $1
             RETURNING *`,
            [id]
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