const pool = require('../config/db');
const {
    enlaceCancelacion, enlaceConfirmacion, enlaceRecordatorio, mismoCelular
} = require('../utils/whatsapp');
const { medioValido, montoValido } = require('../utils/caja');
const { crearEvento } = require('../utils/evento');

const ZONA = 'America/Argentina/Buenos_Aires';

// El cliente reserva desde hoy y hasta esta cantidad de días adelante
exports.diasReserva = 7;

// Horarios de un barbero para un servicio desde un día ($3) y los $6 siguientes,
// con los ya ocupados marcados. No incluye los que pasaron ni los días cerrados.
// shortcut: zona horaria fija de Argentina, cambiar al sumar barberías de otro país
const SQL_HORARIOS = `
    SELECT to_char(inicio, 'YYYY-MM-DD') AS fecha,
           to_char(inicio, 'HH24:MI') AS hora,
           NOT EXISTS (
               SELECT 1 FROM turnos t
               JOIN servicios st ON st.id = t.servicio_id
               WHERE t.barbero_id = b.id AND t.estado <> 'cancelado'
                 AND t.fecha_hora < inicio + make_interval(mins => s.duracion)
                 AND t.fecha_hora + make_interval(mins => st.duracion) > inicio
           ) AS libre
    FROM barberos b
    JOIN barbero_servicio bs ON bs.barbero_id = b.id
    JOIN servicios s ON s.id = bs.servicio_id
        AND s.barberia_id = b.barberia_id
    CROSS JOIN generate_series(0, $6::int) AS n
    JOIN horarios_barberos h ON h.barbero_id = b.id
        AND h.dia_semana = EXTRACT(DOW FROM $3::date + n)
    CROSS JOIN LATERAL generate_series(
        $3::date + n + h.hora_inicio,
        $3::date + n + h.hora_fin - make_interval(mins => s.duracion),
        INTERVAL '30 minutes'
    ) AS inicio
    WHERE b.id = $1 AND s.id = $2 AND b.activo
      AND b.barberia_id = $4
      AND inicio > NOW() AT TIME ZONE '${ZONA}' - make_interval(mins => $5)
      AND ($7::int IS NULL OR
           inicio::date <= (NOW() AT TIME ZONE '${ZONA}')::date + $7)
      AND NOT EXISTS (
          SELECT 1 FROM bloqueos bl
          WHERE bl.barberia_id = b.barberia_id
            AND (bl.barbero_id IS NULL OR bl.barbero_id = b.id)
            AND bl.fecha_hora_inicio
                < inicio + make_interval(mins => s.duracion)
            AND bl.fecha_hora_fin > inicio
      )
    ORDER BY inicio
`;

async function buscarHorarios(
    db, req, barberoId, servicioId, desde, diasSiguientes = 0
) {
    // El dueño también puede usar la media hora en curso, para quien
    // llega al local sin turno, y reservar más adelante que un cliente
    const { rows } = await db.query(SQL_HORARIOS, [
        barberoId, servicioId, desde, req.barberia.id, req.publico ? 0 : 30,
        diasSiguientes, req.publico ? exports.diasReserva : null
    ]);

    return rows;
}

async function buscarDisponibles(...pedido) {
    return (await buscarHorarios(...pedido))
        .filter((horario) => horario.libre)
        .map((horario) => horario.hora);
}

async function ofreceServicio(barberiaId, barberoId, servicioId) {
    const { rows } = await pool.query(
        `SELECT 1 FROM barbero_servicio bs
         JOIN barberos b ON b.id = bs.barbero_id
         WHERE bs.barbero_id = $1 AND bs.servicio_id = $2
           AND b.barberia_id = $3`,
        [barberoId, servicioId, barberiaId]
    );

    return rows.length > 0;
}

function fechaValida(fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;

    // Descarta fechas inexistentes, como el 31 de febrero
    const dia = new Date(`${fecha}T00:00:00Z`);
    return !isNaN(dia) && dia.toISOString().startsWith(fecha);
}
exports.fechaValida = fechaValida;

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
        if (!await ofreceServicio(req.barberia.id, barberoId, servicioId)) {
            return res.status(400).json({
                error: 'Ese barbero no realiza ese servicio'
            });
        }

        res.json(await buscarDisponibles(
            pool, req, barberoId, servicioId, fecha
        ));
    } catch (error) {
        console.error('Error al buscar horarios:', error.message);
        res.status(500).json({
            error: 'No se pudieron obtener los horarios'
        });
    }
};

// Los días que puede elegir un cliente, de hoy a 7 días, cada uno con sus
// horarios. Sin horarios, ese día no se atiende.
exports.obtenerCalendario = async (req, res) => {
    const barberoId = Number(req.query.barbero_id);
    const servicioId = Number(req.query.servicio_id);

    if (!Number.isInteger(barberoId) || !Number.isInteger(servicioId)) {
        return res.status(400).json({ error: 'Elegí barbero y servicio' });
    }

    try {
        if (!await ofreceServicio(req.barberia.id, barberoId, servicioId)) {
            return res.status(400).json({
                error: 'Ese barbero no realiza ese servicio'
            });
        }

        // El formato sueco es AAAA-MM-DD
        const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: ZONA });
        const horarios = await buscarHorarios(
            pool, req, barberoId, servicioId, hoy, exports.diasReserva
        );

        res.json(Array.from({ length: exports.diasReserva + 1 }, (_, n) => {
            const dia = new Date(`${hoy}T00:00:00Z`);
            dia.setUTCDate(dia.getUTCDate() + n);
            const fecha = dia.toISOString().slice(0, 10);

            return {
                fecha,
                horarios: horarios.filter((h) => h.fecha === fecha)
                    .map(({ hora, libre }) => ({ hora, libre }))
            };
        }));
    } catch (error) {
        console.error('Error al buscar el calendario:', error.message);
        res.status(500).json({ error: 'No se pudieron obtener los días' });
    }
};

// Reservar un turno. El cliente lo hace sin cuenta, con nombre y celular, y
// queda por confirmar. El que carga el dueño ya queda confirmado, puede no
// tener celular y no cuenta para el límite por número.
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

    const sinCelular = !req.publico &&
        (telefono === undefined || telefono === '');

    if (!sinCelular && (celular.length < 8 || celular.length > 15)) {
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

    const barberiaId = req.barberia.id;
    let db;

    try {
        db = await pool.connect();
        await db.query('BEGIN');

        // Bloquear al barbero evita dos reservas simultáneas del mismo horario
        await db.query(
            `SELECT id FROM barberos
             WHERE id = $1 AND barberia_id = $2 FOR UPDATE`,
            [barbero_id, barberiaId]
        );

        const libres = await buscarDisponibles(
            db, req, barbero_id, servicio_id, fecha
        );

        if (!libres.includes(horario)) {
            await db.query('ROLLBACK');
            return res.status(409).json({
                error: 'Ese horario ya no está disponible. Elegí otro.'
            });
        }

        // Un mismo celular no puede acaparar la agenda
        const { rows: [{ activos }] } = await db.query(
            `SELECT COUNT(*)::int AS activos
             FROM turnos t
             JOIN clientes c ON c.id = t.cliente_id
             WHERE regexp_replace(c.telefono, '\\D', '', 'g') = $1
               AND t.barberia_id = $2
               AND t.estado IN ('pendiente', 'confirmado')
               AND t.fecha_hora > NOW() AT TIME ZONE
                   'America/Argentina/Buenos_Aires'`,
            [celular, barberiaId]
        );

        if (req.publico && activos >= 3) {
            await db.query('ROLLBACK');
            return res.status(409).json({
                error: 'Ese celular ya tiene 3 turnos reservados. ' +
                    'Comunicate con la barbería para sumar otro.'
            });
        }

        // Mismo celular y nombre: es el mismo cliente
        const existente = await db.query(
            `SELECT id FROM clientes
             WHERE COALESCE(regexp_replace(telefono, '\\D', '', 'g'), '') = $1
               AND barberia_id = $3
               AND LOWER(TRIM(nombre || ' ' || apellido)) = LOWER($2)
             ORDER BY id LIMIT 1`,
            [celular, nombreLimpio, barberiaId]
        );

        let clienteId = existente.rows[0]?.id;

        if (!clienteId) {
            const [primero, ...resto] = nombreLimpio.split(' ');
            const nuevo = await db.query(
                `INSERT INTO clientes (nombre, apellido, telefono, barberia_id)
                 VALUES ($1, $2, $3, $4)
                 RETURNING id`,
                [primero, resto.join(' '), celular || null, barberiaId]
            );
            clienteId = nuevo.rows[0].id;
        }

        const { rows: [turno] } = await db.query(
            `INSERT INTO turnos
                 (cliente_id, barbero_id, servicio_id, fecha_hora, barberia_id,
                  estado)
             VALUES ($1, $2, $3, $4::date + $5::time, $6, $7)
             RETURNING id`,
            [
                clienteId, barbero_id, servicio_id, fecha, horario, barberiaId,
                req.publico ? 'pendiente' : 'confirmado'
            ]
        );

        await db.query('COMMIT');

        res.status(201).json({
            mensaje: 'Turno reservado',
            // Con el id, el panel encuentra el turno en la agenda
            ...(!req.publico && { id: turno.id })
        });
    } catch (error) {
        if (db) await db.query('ROLLBACK').catch(console.error);

        console.error('Error al reservar:', error.message);
        res.status(500).json({ error: 'No se pudo reservar el turno' });
    } finally {
        if (db) db.release();
    }
};

// Archivo para el calendario del celular. No lleva datos del cliente: el link
// solo dice barbero, servicio, día y hora
exports.descargarEvento = async (req, res) => {
    const { fecha, horario } = req.query;
    const barberoId = Number(req.query.barbero_id);
    const servicioId = Number(req.query.servicio_id);

    if (
        !Number.isInteger(barberoId) || !Number.isInteger(servicioId) ||
        !fechaValida(fecha) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horario)
    ) {
        return res.status(400).json({ error: 'El turno no es válido' });
    }

    try {
        const { rows: [turno] } = await pool.query(
            `SELECT s.nombre AS servicio, s.duracion,
                    TRIM(b.nombre || ' ' || b.apellido) AS barbero
             FROM barbero_servicio bs
             JOIN barberos b ON b.id = bs.barbero_id
             JOIN servicios s ON s.id = bs.servicio_id
             WHERE b.id = $1 AND s.id = $2 AND b.barberia_id = $3`,
            [barberoId, servicioId, req.barberia.id]
        );

        if (!turno) {
            return res.status(404).json({ error: 'El turno no es válido' });
        }

        res.set('Content-Type', 'text/calendar; charset=utf-8');
        res.set('Content-Disposition', 'attachment; filename="turno.ics"');
        res.send(crearEvento({
            ...turno, fecha, hora: horario, barberia: req.barberia.nombre,
            uid: `${req.barberia.slug}-${barberoId}-${fecha}-${horario}`,
            link: linkCancelar(req)
        }));
    } catch (error) {
        console.error('Error al crear el evento:', error.message);
        res.status(500).json({ error: 'No se pudo crear el evento' });
    }
};

// Pantalla de la reserva donde el cliente cancela con su celular
const linkCancelar = (req) =>
    `${req.protocol}://${req.get('host')}/reservas/${req.barberia.slug}#cancelar`;

function celularValido(telefono) {
    if (typeof telefono !== 'string') return false;

    const { length } = telefono.replace(/\D/g, '');
    return length >= 8 && length <= 15;
}

// Turnos que todavía no empezaron y se reservaron con ese celular
async function buscarPorCelular(barberiaId, celular) {
    const { rows } = await pool.query(
        `SELECT t.id, c.telefono, t.estado,
                to_char(t.fecha_hora, 'YYYY-MM-DD') AS fecha,
                to_char(t.fecha_hora, 'HH24:MI') AS hora,
                s.nombre AS servicio,
                TRIM(b.nombre || ' ' || b.apellido) AS barbero
         FROM turnos t
         JOIN clientes c ON c.id = t.cliente_id
         JOIN servicios s ON s.id = t.servicio_id
         JOIN barberos b ON b.id = t.barbero_id
         WHERE t.barberia_id = $1
           AND t.estado IN ('pendiente', 'confirmado')
           AND t.fecha_hora > NOW() AT TIME ZONE
               'America/Argentina/Buenos_Aires'
         ORDER BY t.fecha_hora`,
        [barberiaId]
    );

    return rows.filter((turno) => mismoCelular(turno.telefono, celular));
}

// El cliente ve sus próximos turnos con solo su celular.
// No se devuelve el nombre: cualquiera puede escribir un número ajeno.
exports.buscarTurnosCliente = async (req, res) => {
    const { telefono } = req.body || {};

    if (!celularValido(telefono)) {
        return res.status(400).json({
            error: 'Ingresá un número de celular válido'
        });
    }

    try {
        const turnos = await buscarPorCelular(req.barberia.id, telefono);

        res.json(turnos.map(({ id, fecha, hora, servicio, barbero, estado }) =>
            ({ id, fecha, hora, servicio, barbero, estado })));
    } catch (error) {
        console.error('Error al buscar turnos:', error.message);
        res.status(500).json({ error: 'No se pudieron buscar tus turnos' });
    }
};

// El cliente cancela un turno suyo: el celular tiene que coincidir
exports.cancelarTurnoCliente = async (req, res) => {
    const { telefono, turno_id } = req.body || {};

    if (!celularValido(telefono) || !Number.isInteger(turno_id)) {
        return res.status(400).json({ error: 'El pedido no es válido' });
    }

    try {
        const turnos = await buscarPorCelular(req.barberia.id, telefono);
        const esSuyo = turnos.some((turno) => turno.id === turno_id);

        // Se vuelve a mirar el estado: la barbería pudo cambiarlo recién
        const { rowCount } = esSuyo ? await pool.query(
            `UPDATE turnos SET estado = 'cancelado'
             WHERE id = $1 AND barberia_id = $2
               AND estado IN ('pendiente', 'confirmado')`,
            [turno_id, req.barberia.id]
        ) : { rowCount: 0 };

        if (rowCount === 0) {
            return res.status(409).json({
                error: 'Ese turno ya no se puede cancelar. ' +
                    'Buscá de nuevo tus turnos.'
            });
        }

        res.json({ mensaje: 'Turno cancelado' });
    } catch (error) {
        console.error('Error al cancelar:', error.message);
        res.status(500).json({ error: 'No se pudo cancelar el turno' });
    }
};

// Turnos de un día o, sin fecha, los próximos por confirmar.
// El dueño ve todos; cada barbero, solo los suyos.
exports.listarTurnos = async (req, res) => {
    const { fecha } = req.query;
    const { rol, barbero_id } = req.session.usuario;

    if (fecha !== undefined && !fechaValida(fecha)) {
        return res.status(400).json({ error: 'La fecha no es válida' });
    }

    try {
        const { rows } = await pool.query(
            `SELECT t.id, t.estado,
                    to_char(t.fecha_hora, 'YYYY-MM-DD') AS fecha,
                    to_char(t.fecha_hora, 'HH24:MI') AS hora,
                    TRIM(c.nombre || ' ' || c.apellido) AS cliente,
                    c.telefono,
                    s.nombre AS servicio,
                    COALESCE(t.precio, s.precio)::float8 AS precio,
                    t.medio_pago, t.propina::float8 AS propina,
                    t.barbero_id,
                    TRIM(b.nombre || ' ' || b.apellido) AS barbero,
                    to_char(t.confirmacion_abierta AT TIME ZONE '${ZONA}',
                        'YYYY-MM-DD HH24:MI') AS confirmacion_abierta,
                    to_char(t.recordatorio_abierto AT TIME ZONE '${ZONA}',
                        'YYYY-MM-DD HH24:MI') AS recordatorio_abierto
             FROM turnos t
             JOIN clientes c ON c.id = t.cliente_id
             JOIN servicios s ON s.id = t.servicio_id
             JOIN barberos b ON b.id = t.barbero_id
             WHERE t.barberia_id = $3
               AND ($2::int IS NULL OR t.barbero_id = $2)
               AND (t.fecha_hora::date = $1::date
                OR ($1::date IS NULL
                    AND t.estado = 'pendiente'
                    AND t.fecha_hora::date >= (NOW() AT TIME ZONE
                        'America/Argentina/Buenos_Aires')::date))
             ORDER BY t.fecha_hora, barbero`,
            [
                fecha ?? null,
                rol === 'dueno' ? null : barbero_id,
                req.barberia.id
            ]
        );

        const { nombre } = req.barberia;
        const link = linkCancelar(req);

        res.json(rows.map((turno) => ({
            ...turno,
            whatsapp: enlaceConfirmacion(turno),
            recordatorio: enlaceRecordatorio(turno, nombre, link),
            cancelacion: enlaceCancelacion(turno, nombre, link)
        })));
    } catch (error) {
        console.error('Error al listar turnos:', error.message);
        res.status(500).json({ error: 'No se pudieron obtener los turnos' });
    }
};

// Cuántos turnos sin cancelar tiene cada barbero, por día, entre dos fechas
exports.contarTurnos = async (req, res) => {
    const { desde, hasta } = req.query;
    const { rol, barbero_id } = req.session.usuario;

    if (!fechaValida(desde) || !fechaValida(hasta)) {
        return res.status(400).json({ error: 'La fecha no es válida' });
    }

    try {
        const { rows } = await pool.query(
            `SELECT to_char(fecha_hora, 'YYYY-MM-DD') AS fecha, barbero_id,
                    COUNT(*)::int AS cantidad
             FROM turnos
             WHERE barberia_id = $1 AND ($2::int IS NULL OR barbero_id = $2)
               AND fecha_hora::date BETWEEN $3::date AND $4::date
               AND estado <> 'cancelado'
             GROUP BY 1, 2 ORDER BY 1, 2`,
            [
                req.barberia.id, rol === 'dueno' ? null : barbero_id,
                desde, hasta
            ]
        );

        res.json(rows);
    } catch (error) {
        console.error('Error al contar turnos:', error.message);
        res.status(500).json({ error: 'No se pudieron obtener los turnos' });
    }
};

const AVISOS = new Map([
    ['confirmacion', 'confirmacion_abierta'],
    ['recordatorio', 'recordatorio_abierto']
]);

// Anota que el dueño abrió un mensaje de WhatsApp. Si llegó a enviarlo no se
// puede saber
exports.anotarAviso = async (req, res) => {
    const { id } = req.params;
    const columna = AVISOS.get(req.body?.aviso);

    if (!/^\d{1,9}$/.test(id) || !columna) {
        return res.status(400).json({ error: 'El aviso no es válido' });
    }

    try {
        const { rowCount } = await pool.query(
            `UPDATE turnos SET ${columna} = now()
             WHERE id = $1 AND barberia_id = $2`,
            [id, req.barberia.id]
        );

        if (rowCount === 0) {
            return res.status(404).json({ error: 'El turno no existe' });
        }

        res.json({ mensaje: 'Aviso anotado' });
    } catch (error) {
        console.error('Error al anotar el aviso:', error.message);
        res.status(500).json({ error: 'No se pudo anotar el aviso' });
    }
};

// Estado nuevo -> estados desde los que se puede llegar.
// Un cancelado no se reactiva: su horario puede estar ocupado por otro turno.
const CAMBIOS = new Map([
    ['confirmado', ['pendiente']],
    ['completado', ['confirmado']],
    ['cancelado', ['pendiente', 'confirmado']]
]);

// Al completar, el turno guarda su precio, su comisión, el medio de pago y la
// propina para el balance.
// Con `deshacer`, uno completado vuelve a confirmado y los pierde; se pide
// aparte para que "Confirmar" en una agenda desactualizada no lo deshaga
exports.cambiarEstado = async (req, res) => {
    const { id } = req.params;
    const { estado, deshacer, medio_pago, propina = 0 } = req.body || {};
    const completa = estado === 'completado';
    const desde = deshacer === true
        ? estado === 'confirmado' && ['completado']
        : CAMBIOS.get(estado);

    if (!/^\d{1,9}$/.test(id) || !desde) {
        return res.status(400).json({ error: 'El cambio no es válido' });
    }

    if (completa && medio_pago !== undefined && !medioValido(medio_pago)) {
        return res.status(400).json({ error: 'Elegí el medio de pago' });
    }

    if (completa && !montoValido(propina, 0)) {
        return res.status(400).json({ error: 'Revisá la propina' });
    }

    try {
        const { rowCount } = await pool.query(
            `UPDATE turnos t
             SET estado = $1::varchar,
                 precio = CASE WHEN $1 = 'completado' THEN s.precio END,
                 comision = CASE WHEN $1 = 'completado' THEN COALESCE(
                     (SELECT bs.comision FROM barbero_servicio bs
                      WHERE bs.barbero_id = b.id AND bs.servicio_id = s.id),
                     b.comision
                 ) END,
                 medio_pago = $5,
                 propina = $6
             FROM servicios s, barberos b
             WHERE s.id = t.servicio_id AND b.id = t.barbero_id
               AND t.id = $2 AND t.estado = ANY($3) AND t.barberia_id = $4`,
            [
                estado, id, desde, req.barberia.id,
                completa ? medio_pago ?? null : null, completa ? propina : 0
            ]
        );

        if (rowCount === 0) {
            return res.status(409).json({
                error: 'El turno cambió o ya no existe. Revisá la agenda.'
            });
        }

        res.json({ mensaje: `Turno ${estado}` });
    } catch (error) {
        console.error('Error al cambiar el turno:', error.message);
        res.status(500).json({ error: 'No se pudo cambiar el turno' });
    }
};
