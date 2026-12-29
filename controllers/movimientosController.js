const pool = require('../config/db');
const { fechaValida } = require('./turnosController');
const { medioValido, montoValido } = require('../utils/caja');

// Cargar un gasto, o un adelanto o pago a un barbero
exports.crearMovimiento = async (req, res) => {
    const {
        tipo, fecha, monto, medio_pago, detalle = '', barbero_id
    } = req.body || {};
    const esGasto = tipo === 'gasto';

    if (
        !['gasto', 'adelanto', 'pago'].includes(tipo) ||
        !fechaValida(fecha) ||
        !montoValido(monto, 0.01) ||
        !medioValido(medio_pago)
    ) {
        return res.status(400).json({
            error: 'Revisá el día, el monto y el medio de pago'
        });
    }

    if (
        typeof detalle !== 'string' || detalle.trim().length > 200 ||
        (esGasto && !detalle.trim())
    ) {
        return res.status(400).json({ error: 'Escribí en qué se gastó' });
    }

    if (!esGasto && !Number.isInteger(barbero_id)) {
        return res.status(400).json({ error: 'Elegí el barbero' });
    }

    try {
        const { rows } = await pool.query(
            `INSERT INTO movimientos (barberia_id, tipo, fecha, monto,
                                      medio_pago, detalle, barbero_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id`,
            [
                req.barberia.id, tipo, fecha, monto, medio_pago,
                detalle.trim(), esGasto ? null : barbero_id
            ]
        );

        res.status(201).json(rows[0]);
    } catch (error) {
        // Un barbero inexistente o de otra barbería
        if (error.constraint === 'movimientos_barbero_misma_barberia') {
            return res.status(400).json({ error: 'Elegí el barbero' });
        }

        console.error('Error al guardar el movimiento:', error.message);
        res.status(500).json({ error: 'No se pudo guardar' });
    }
};

// Borrar uno cargado por error
exports.eliminarMovimiento = async (req, res) => {
    const { id } = req.params;

    if (!/^\d{1,9}$/.test(id)) {
        return res.status(400).json({ error: 'El pedido no es válido' });
    }

    try {
        const { rowCount } = await pool.query(
            'DELETE FROM movimientos WHERE id = $1 AND barberia_id = $2',
            [id, req.barberia.id]
        );

        if (rowCount === 0) {
            return res.status(404).json({ error: 'Ya no existe' });
        }

        res.json({ mensaje: 'Eliminado' });
    } catch (error) {
        console.error('Error al eliminar el movimiento:', error.message);
        res.status(500).json({ error: 'No se pudo eliminar' });
    }
};
