const pool = require('../config/db');

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const SEMANA = [0, 1, 2, 3, 4, 5, 6]; // 0 = domingo

// Horario semanal de todos los barberos. dia_semana: 0 = domingo
exports.obtenerHorarios = async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT h.barbero_id, h.dia_semana,
                    to_char(h.hora_inicio, 'HH24:MI') AS hora_inicio,
                    to_char(h.hora_fin, 'HH24:MI') AS hora_fin
             FROM horarios_barberos h
             JOIN barberos b ON b.id = h.barbero_id
             WHERE b.barberia_id = $1
             ORDER BY h.barbero_id, h.dia_semana, h.hora_inicio`,
            [req.barberia.id]
        );

        res.json(rows);
    } catch (error) {
        console.error('Error al obtener horarios:', error.message);
        res.status(500).json({
            error: 'No se pudieron obtener los horarios'
        });
    }
};

function errorEnHorarios(horarios) {
    if (!Array.isArray(horarios)) {
        return 'La configuración de horarios no es válida';
    }

    for (const h of horarios) {
        if (
            !Number.isInteger(h?.dia_semana) ||
            h.dia_semana < 0 || h.dia_semana > 6 ||
            !HORA.test(h.hora_inicio) || !HORA.test(h.hora_fin)
        ) {
            return 'Hay un día u horario inválido';
        }

        if (h.hora_inicio >= h.hora_fin) {
            return 'La hora de cierre tiene que ser posterior a la de inicio';
        }
    }

    const superpuestos = horarios.some((a, i) => horarios.slice(i + 1).some(
        (b) => a.dia_semana === b.dia_semana &&
            a.hora_inicio < b.hora_fin && b.hora_inicio < a.hora_fin
    ));

    return superpuestos ? 'Hay horarios superpuestos en un mismo día' : null;
}

const idsValidos = (ids) => Array.isArray(ids) && ids.length > 0 &&
    ids.every((id) => Number.isInteger(id) && id > 0 && id <= 2147483647);

// Reemplaza esos días de la semana y no toca los demás. Devuelve false si
// algún barbero no es de la barbería
const reemplazarHorarios = (barberia, barberos, dias, horarios) => {
    const ids = [...new Set(barberos)];

    return pool.enTransaccion(async (db) => {
        // Bloquearlos evita mezclar dos guardados simultáneos
        const { rowCount } = await db.query(
            `SELECT id FROM barberos
             WHERE id = ANY($1::int[]) AND barberia_id = $2
             ORDER BY id FOR UPDATE`,
            [ids, barberia]
        );

        if (rowCount !== ids.length) return false;

        await db.query(
            `DELETE FROM horarios_barberos
             WHERE barbero_id = ANY($1::int[]) AND dia_semana = ANY($2::int[])`,
            [ids, dias]
        );
        await db.query(
            `INSERT INTO horarios_barberos
                 (barbero_id, dia_semana, hora_inicio, hora_fin)
             SELECT barbero, dia, inicio, fin
             FROM unnest($1::int[]) AS barbero
             CROSS JOIN unnest($2::int[], $3::time[], $4::time[])
                 AS semana (dia, inicio, fin)`,
            [
                ids,
                horarios.map((h) => h.dia_semana),
                horarios.map((h) => h.hora_inicio),
                horarios.map((h) => h.hora_fin)
            ]
        );

        return true;
    });
};

// Reemplazar la semana completa de uno o más barberos
exports.guardarHorarios = async (req, res) => {
    const { barberos, horarios } = req.body || {};

    if (!idsValidos(barberos)) {
        return res.status(400).json({ error: 'Elegí un barbero' });
    }

    const error = errorEnHorarios(horarios);
    if (error) return res.status(400).json({ error });

    try {
        const guardado = await reemplazarHorarios(
            req.barberia.id, barberos, SEMANA, horarios
        );

        if (!guardado) {
            return res.status(404).json({ error: 'Barbero no encontrado' });
        }

        res.json({ mensaje: 'Horario guardado' });
    } catch (error) {
        console.error('Error al guardar horarios:', error.message);
        res.status(500).json({
            error: 'No se pudieron guardar los horarios'
        });
    }
};

// Los comparten las plantillas
Object.assign(exports, {
    SEMANA, idsValidos, errorEnHorarios, reemplazarHorarios
});
