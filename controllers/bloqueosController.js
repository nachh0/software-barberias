const pool = require('../config/db');
const { fechaValida } = require('./turnosController');

const AHORA = "NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'";
const UN_DIA = 24 * 60 * 60 * 1000;

// Días cerrados que no terminaron, cada uno con los turnos que ya estaban
// reservados. Esos turnos no se cancelan solos: el dueño decide.
// barbero_id vacío: cierra toda la barbería
exports.listarBloqueos = async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT bl.id, bl.barbero_id, bl.motivo,
                    TRIM(b.nombre || ' ' || b.apellido) AS barbero,
                    to_char(bl.fecha_hora_inicio, 'YYYY-MM-DD') AS desde,
                    to_char(bl.fecha_hora_fin - INTERVAL '1 second',
                        'YYYY-MM-DD') AS hasta,
                    COALESCE(json_agg(json_build_object(
                        'fecha', to_char(t.fecha_hora, 'YYYY-MM-DD'),
                        'hora', to_char(t.fecha_hora, 'HH24:MI'),
                        'cliente', TRIM(c.nombre || ' ' || c.apellido),
                        'telefono', c.telefono,
                        'barbero', TRIM(bt.nombre || ' ' || bt.apellido)
                    ) ORDER BY t.fecha_hora, t.id)
                        FILTER (WHERE t.id IS NOT NULL), '[]') AS turnos
             FROM bloqueos bl
             LEFT JOIN barberos b ON b.id = bl.barbero_id
             LEFT JOIN turnos t ON t.barberia_id = bl.barberia_id
                 AND (bl.barbero_id IS NULL OR t.barbero_id = bl.barbero_id)
                 AND t.estado IN ('pendiente', 'confirmado')
                 AND t.fecha_hora >= bl.fecha_hora_inicio
                 AND t.fecha_hora < bl.fecha_hora_fin
                 AND t.fecha_hora > ${AHORA}
             LEFT JOIN clientes c ON c.id = t.cliente_id
             LEFT JOIN barberos bt ON bt.id = t.barbero_id
             WHERE bl.barberia_id = $1 AND bl.fecha_hora_fin > ${AHORA}
             GROUP BY bl.id, b.id
             ORDER BY bl.fecha_hora_inicio, bl.id`,
            [req.barberia.id]
        );

        res.json(rows);
    } catch (error) {
        console.error('Error al obtener días cerrados:', error.message);
        res.status(500).json({
            error: 'No se pudieron obtener los días cerrados'
        });
    }
};

// Cerrar uno o más días completos, para toda la barbería o un barbero
exports.crearBloqueo = async (req, res) => {
    const { barbero_id = null, desde, hasta, motivo = '' } = req.body || {};

    if (
        barbero_id !== null &&
        !(Number.isInteger(barbero_id) &&
            barbero_id > 0 && barbero_id <= 2147483647)
    ) {
        return res.status(400).json({ error: 'Elegí quién no atiende' });
    }

    if (!fechaValida(desde) || !fechaValida(hasta)) {
        return res.status(400).json({ error: 'Elegí los días' });
    }

    if (hasta < desde) {
        return res.status(400).json({
            error: 'El último día no puede ser anterior al primero'
        });
    }

    // Frena un año mal escrito, que cerraría la agenda sin que se note
    if (new Date(hasta) - new Date(desde) > 366 * UN_DIA) {
        return res.status(400).json({
            error: 'Se puede cerrar hasta un año por vez'
        });
    }

    if (typeof motivo !== 'string' || motivo.trim().length > 200) {
        return res.status(400).json({
            error: 'El motivo puede tener hasta 200 letras'
        });
    }

    try {
        const error = await pool.enTransaccion(async (db) => {
            // Quien reserva bloquea a su barbero: así ninguna reserva en
            // curso queda dentro de los días cerrados sin que se vea
            const { rowCount } = await db.query(
                `SELECT id FROM barberos
                 WHERE barberia_id = $1 AND ($2::int IS NULL OR id = $2)
                 ORDER BY id FOR UPDATE`,
                [req.barberia.id, barbero_id]
            );

            if (barbero_id !== null && rowCount === 0) {
                return [404, 'Barbero no encontrado'];
            }

            const { rows: [dia] } = await db.query(
                `SELECT $1::date < (${AHORA})::date AS paso`, [hasta]
            );

            if (dia.paso) return [400, 'Esos días ya pasaron'];

            // Repetido, borrar uno solo no volvería a abrir el día
            const { rowCount: repetidos } = await db.query(
                `SELECT 1 FROM bloqueos
                 WHERE barberia_id = $1 AND barbero_id IS NOT DISTINCT FROM $2
                   AND fecha_hora_inicio < $4::date + 1
                   AND fecha_hora_fin > $3::date`,
                [req.barberia.id, barbero_id, desde, hasta]
            );

            if (repetidos > 0) {
                return [409, 'Alguno de esos días ya está cerrado. ' +
                    'Revisá la lista.'];
            }

            await db.query(
                `INSERT INTO bloqueos
                     (barberia_id, barbero_id, fecha_hora_inicio,
                      fecha_hora_fin, motivo)
                 VALUES ($1, $2, $3::date, $4::date + 1, $5)`,
                [
                    req.barberia.id, barbero_id, desde, hasta,
                    motivo.trim() || null
                ]
            );

            return null;
        });

        if (error) return res.status(error[0]).json({ error: error[1] });

        res.status(201).json({ mensaje: 'Días cerrados' });
    } catch (error) {
        console.error('Error al cerrar días:', error.message);
        res.status(500).json({ error: 'No se pudieron cerrar los días' });
    }
};

// Volver a abrir los días
exports.eliminarBloqueo = async (req, res) => {
    const { id } = req.params;

    try {
        const { rowCount } = /^\d{1,9}$/.test(id) ? await pool.query(
            'DELETE FROM bloqueos WHERE id = $1 AND barberia_id = $2',
            [id, req.barberia.id]
        ) : { rowCount: 0 };

        if (rowCount === 0) {
            return res.status(404).json({
                error: 'Esos días ya no estaban cerrados'
            });
        }

        res.json({ mensaje: 'Los días volvieron a abrirse' });
    } catch (error) {
        console.error('Error al abrir días:', error.message);
        res.status(500).json({ error: 'No se pudieron abrir los días' });
    }
};
