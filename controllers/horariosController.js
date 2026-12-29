const pool = require('../config/db');

// Obtener los horarios de atención
exports.obtenerHorarios = async (req, res) => {
    try {
        const resultado = await pool.query(`
            SELECT id, dia_semana, hora_apertura, hora_cierre
            FROM horarios_atencion
            WHERE barberia_id = $1
            ORDER BY dia_semana, hora_apertura
        `, [req.barberia.id]);

        res.json(resultado.rows);

    } catch (error) {
        console.error('Error al obtener horarios:', error.message);

        res.status(500).json({
            error: 'No se pudieron obtener los horarios'
        });
    }
};

// Guardar la configuración semanal completa
exports.guardarHorarios = async (req, res) => {
    const { horarios } = req.body;

    if (!Array.isArray(horarios)) {
        return res.status(400).json({
            error: 'La configuración de horarios no es válida'
        });
    }

    const horaValida = /^([01]\d|2[0-3]):[0-5]\d$/;

    for (const h of horarios) {
        if (
            !h ||
            !Number.isInteger(h.dia_semana) ||
            h.dia_semana < 1 ||
            h.dia_semana > 7 ||
            !horaValida.test(h.hora_apertura) ||
            !horaValida.test(h.hora_cierre) ||
            h.hora_apertura >= h.hora_cierre
        ) {
            return res.status(400).json({
                error: 'Hay un día o intervalo de horario inválido'
            });
        }
    }

    // Comprobar que los intervalos no se superpongan
    for (let i = 0; i < horarios.length; i++) {
        for (let j = i + 1; j < horarios.length; j++) {
            const a = horarios[i];
            const b = horarios[j];

            if (
                a.dia_semana === b.dia_semana &&
                a.hora_apertura < b.hora_cierre &&
                b.hora_apertura < a.hora_cierre
            ) {
                return res.status(400).json({
                    error: 'Hay horarios superpuestos en un mismo día'
                });
            }
        }
    }

    let cliente;

    try {
        cliente = await pool.connect();
        await cliente.query('BEGIN');

        // Reemplazar la configuración semanal anterior
        await cliente.query(
            'DELETE FROM horarios_atencion WHERE barberia_id = $1',
            [req.barberia.id]
        );

        for (const h of horarios) {
            await cliente.query(`
                INSERT INTO horarios_atencion
                    (dia_semana, hora_apertura, hora_cierre, barberia_id)
                VALUES ($1, $2, $3, $4)
            `, [
                h.dia_semana,
                h.hora_apertura,
                h.hora_cierre,
                req.barberia.id
            ]);
        }

        await cliente.query('COMMIT');

        res.json({
            mensaje: 'Horarios guardados correctamente'
        });

    } catch (error) {
        if (cliente) {
            await cliente.query('ROLLBACK').catch(console.error);
        }

        console.error('Error al guardar horarios:', error.message);

        res.status(500).json({
            error: 'No se pudieron guardar los horarios'
        });

    } finally {
        if (cliente) cliente.release();
    }
};