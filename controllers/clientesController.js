const pool = require('../config/db');

// Obtener todos los clientes
exports.obtenerClientes = async (req, res) => {
    try {
        const resultado = await pool.query(
            `SELECT * FROM clientes WHERE barberia_id = $1
             ORDER BY nombre, apellido`,
            [req.barberia.id]
        );

        res.json(resultado.rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: 'Error al obtener clientes' });
    }
};

// Registrar un cliente
exports.crearCliente = async (req, res) => {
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
            `INSERT INTO clientes (nombre, apellido, telefono, barberia_id)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [nombre.trim(), apellido.trim(), telefono || null, req.barberia.id]
        );

        res.status(201).json(resultado.rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: 'Error al registrar cliente' });
    }
};

// Modificar un cliente
exports.actualizarCliente = async (req, res) => {
    const { id } = req.params;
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
            `UPDATE clientes
             SET nombre = $1, apellido = $2, telefono = $3
             WHERE id = $4 AND barberia_id = $5
             RETURNING *`,
            [
                nombre.trim(), apellido.trim(), telefono || null,
                id, req.barberia.id
            ]
        );

        if (resultado.rowCount === 0) {
            return res.status(404).json({
                error: 'Cliente no encontrado'
            });
        }

        res.json(resultado.rows[0]);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ error: 'Error al modificar cliente' });
    }
};

// Eliminar un cliente
exports.eliminarCliente = async (req, res) => {
    const { id } = req.params;

    try {
        const resultado = await pool.query(
            `DELETE FROM clientes
             WHERE id = $1 AND barberia_id = $2 RETURNING id`,
            [id, req.barberia.id]
        );

        if (resultado.rowCount === 0) {
            return res.status(404).json({
                error: 'Cliente no encontrado'
            });
        }

        res.json({ mensaje: 'Cliente eliminado correctamente' });
    } catch (error) {
        if (error.code === '23503') {
            return res.status(409).json({
                error: 'El cliente tiene turnos asociados'
            });
        }

        console.error(error.message);
        res.status(500).json({ error: 'Error al eliminar cliente' });
    }
};