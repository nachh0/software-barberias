const pool = require('../config/db');

// Horarios libres de un barbero para un servicio y un día.
// shortcut: zona horaria fija de Argentina, cambiar al sumar barberías de otro país
const SQL_DISPONIBLES = `
    SELECT to_char(inicio, 'HH24:MI') AS hora
    FROM barberos b
    JOIN barbero_servicio bs ON bs.barbero_id = b.id
    JOIN servicios s ON s.id = bs.servicio_id
    JOIN horarios_barberos h ON h.barbero_id = b.id
        AND h.dia_semana = EXTRACT(DOW FROM $3::date)
    CROSS JOIN LATERAL generate_series(
        $3::date + h.hora_inicio,
        $3::date + h.hora_fin - make_interval(mins => s.duracion),
        INTERVAL '30 minutes'
    ) AS inicio
    WHERE b.id = $1 AND s.id = $2 AND b.activo
      AND inicio > NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'
      AND NOT EXISTS (
          SELECT 1 FROM turnos t
          JOIN servicios st ON st.id = t.servicio_id
          WHERE t.barbero_id = b.id AND t.estado <> 'cancelado'
            AND t.fecha_hora < inicio + make_interval(mins => s.duracion)
            AND t.fecha_hora + make_interval(mins => st.duracion) > inicio
      )
      AND NOT EXISTS (
          SELECT 1 FROM bloqueos bl
          WHERE bl.barbero_id = b.id
            AND bl.fecha_hora_inicio
                < inicio + make_interval(mins => s.duracion)
            AND bl.fecha_hora_fin > inicio
      )
    ORDER BY inicio
`;

async function buscarDisponibles(db, barberoId, servicioId, fecha) {
    const { rows } = await db.query(
        SQL_DISPONIBLES, [barberoId, servicioId, fecha]
    );

    return rows.map((fila) => fila.hora);
}

function fechaValida(fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;

    // Descarta fechas inexistentes, como el 31 de febrero
    const dia = new Date(`${fecha}T00:00:00Z`);
    return !isNaN(dia) && dia.toISOString().startsWith(fecha);
}

// Obtener los horarios libres
exports.obtenerDisponibles = async (req, res) => {
    const { fecha } = req.query;
    const barberoId = Number(req.query.barbero_id);
    const servicioId = Number(req.query.servicio_id);

    if (
        !Number.isInteger(barberoId) ||
        !Number.isInteger(servicioId) ||
        !fechaValida(fecha)
    ) {
        return res.status(400).json({
            error: 'Elegí barbero, servicio y día'
        });
    }

    try {
        const ofrece = await pool.query(
            `SELECT 1 FROM barbero_servicio
             WHERE barbero_id = $1 AND servicio_id = $2`,
            [barberoId, servicioId]
        );

        if (ofrece.rows.length === 0) {
            return res.status(400).json({
                error: 'Ese barbero no realiza ese servicio'
            });
        }

        res.json(await buscarDisponibles(pool, barberoId, servicioId, fecha));
    } catch (error) {
        console.error('Error al buscar horarios:', error.message);
        res.status(500).json({
            error: 'No se pudieron obtener los horarios'
        });
    }
};

// Reservar un turno sin cuenta: alcanza con nombre y celular
exports.crearTurno = async (req, res) => {
    const {
        nombre, telefono, barbero_id, servicio_id, fecha, horario
    } = req.body || {};

    const nombreLimpio = typeof nombre === 'string'
        ? nombre.trim().replace(/\s+/g, ' ') : '';
    const celular = typeof telefono === 'string'
        ? telefono.replace(/\D/g, '') : '';

    if (!nombreLimpio || nombreLimpio.length > 80) {
        return res.status(400).json({ error: 'Ingresá tu nombre' });
    }

    if (celular.length < 8 || celular.length > 15) {
        return res.status(400).json({
            error: 'Ingresá un número de celular válido'
        });
    }

    if (
        !Number.isInteger(barbero_id) ||
        !Number.isInteger(servicio_id) ||
        !fechaValida(fecha) ||
        typeof horario !== 'string'
    ) {
        return res.status(400).json({
            error: 'Elegí barbero, servicio, día y horario'
        });
    }

    let db;

    try {
        db = await pool.connect();
        await db.query('BEGIN');

        // Bloquear al barbero evita dos reservas simultáneas del mismo horario
        await db.query(
            'SELECT id FROM barberos WHERE id = $1 FOR UPDATE', [barbero_id]
        );

        const libres = await buscarDisponibles(
            db, barbero_id, servicio_id, fecha
        );

        if (!libres.includes(horario)) {
            await db.query('ROLLBACK');
            return res.status(409).json({
                error: 'Ese horario ya no está disponible. Elegí otro.'
            });
        }

        // Mismo celular y nombre: es el mismo cliente
        const existente = await db.query(
            `SELECT id FROM clientes
             WHERE regexp_replace(telefono, '\\D', '', 'g') = $1
               AND LOWER(TRIM(nombre || ' ' || apellido)) = LOWER($2)
             ORDER BY id LIMIT 1`,
            [celular, nombreLimpio]
        );

        let clienteId = existente.rows[0]?.id;

        if (!clienteId) {
            const [primero, ...resto] = nombreLimpio.split(' ');
            const nuevo = await db.query(
                `INSERT INTO clientes (nombre, apellido, telefono)
                 VALUES ($1, $2, $3)
                 RETURNING id`,
                [primero, resto.join(' '), celular]
            );
            clienteId = nuevo.rows[0].id;
        }

        await db.query(
            `INSERT INTO turnos
                 (cliente_id, barbero_id, servicio_id, fecha_hora)
             VALUES ($1, $2, $3, $4::date + $5::time)`,
            [clienteId, barbero_id, servicio_id, fecha, horario]
        );

        await db.query('COMMIT');

        res.status(201).json({ mensaje: 'Turno reservado' });
    } catch (error) {
        if (db) await db.query('ROLLBACK').catch(console.error);

        console.error('Error al reservar:', error.message);
        res.status(500).json({ error: 'No se pudo reservar el turno' });
    } finally {
        if (db) db.release();
    }
};
