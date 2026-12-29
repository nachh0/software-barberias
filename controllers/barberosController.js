const pool = require('../config/db');

const SERVICIOS = `ARRAY(
        SELECT servicio_id FROM barbero_servicio
        WHERE barbero_id = b.id ORDER BY servicio_id
    ) AS servicios`;
// Solo los servicios con un porcentaje propio: { servicio_id: porcentaje }
const COMISIONES = `(
        SELECT COALESCE(jsonb_object_agg(servicio_id, comision), '{}')
        FROM barbero_servicio
        WHERE barbero_id = b.id AND comision IS NOT NULL
    ) AS comisiones`;
const TIENE_HORARIO =
    'EXISTS (SELECT 1 FROM horarios_barberos WHERE barbero_id = b.id)';

const serviciosValidos = (servicios) => servicios === undefined ||
    (Array.isArray(servicios) && servicios.every(
        (id) => Number.isInteger(id) && id > 0 && id <= 2147483647
    ));

const comisionValida = (comision) => comision === undefined ||
    (typeof comision === 'number' && comision >= 0 && comision <= 100);

const comisionesValidas = (comisiones) => comisiones === undefined ||
    (comisiones !== null && typeof comisiones === 'object' &&
        Object.values(comisiones).every(
            (valor) => valor !== undefined && comisionValida(valor)
        ));

// Reemplaza los servicios que realiza; sin lista, no los toca.
// Sin comisiones conserva el porcentaje propio de los que ya realizaba
async function guardarServicios(
    db, barberoId, barberiaId, servicios, comisiones
) {
    if (servicios === undefined) return;

    await db.query(
        `DELETE FROM barbero_servicio
         WHERE barbero_id = $1 AND servicio_id <> ALL($2::int[])`,
        [barberoId, servicios]
    );
    const { rowCount } = await db.query(
        `INSERT INTO barbero_servicio (barbero_id, servicio_id, comision)
         SELECT $1, id, ($4::jsonb ->> id::text)::numeric FROM servicios
         WHERE id = ANY($2::int[]) AND barberia_id = $3
         ON CONFLICT (barbero_id, servicio_id) DO UPDATE
         SET comision = CASE WHEN $4::jsonb IS NULL
             THEN barbero_servicio.comision ELSE EXCLUDED.comision END`,
        [
            barberoId, servicios, barberiaId,
            comisiones ? JSON.stringify(comisiones) : null
        ]
    );

    // Uno ajeno, o que se eliminó mientras tanto: se deshace todo
    if (rowCount !== new Set(servicios).size) {
        throw Object.assign(new Error('Servicio inexistente'), {
            servicioInexistente: true
        });
    }
}

function responderError(res, error, mensaje) {
    if (error.servicioInexistente) {
        return res.status(400).json({
            error: 'Uno de los servicios ya no existe. Recargá la página.'
        });
    }

    console.error(error.message);
    res.status(500).json({ error: mensaje });
}

// Obtener los barberos: el público solo ve los que puede reservar, sin teléfono
exports.obtenerBarberos = async (req, res) => {
    try {
        const resultado = await pool.query(
            req.publico
                ? `SELECT id, nombre, apellido, ${SERVICIOS} FROM barberos b
                   WHERE barberia_id = $1 AND activo AND ${TIENE_HORARIO}
                     AND EXISTS (SELECT 1 FROM barbero_servicio
                                 WHERE barbero_id = b.id)
                   ORDER BY nombre, apellido`
                : `SELECT b.*, ${SERVICIOS}, ${COMISIONES},
                          ${TIENE_HORARIO} AS tiene_horario
                   FROM barberos b WHERE barberia_id = $1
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
    const {
        nombre, apellido, telefono, servicios, comision, comisiones
    } = req.body || {};

    if (
        typeof nombre !== 'string' || !nombre.trim() ||
        typeof apellido !== 'string' || !apellido.trim() ||
        !serviciosValidos(servicios) ||
        !comisionValida(comision) ||
        !comisionesValidas(comisiones)
    ) {
        return res.status(400).json({
            error: 'Revisá el nombre, el apellido, los servicios y la comisión'
        });
    }

    try {
        const barbero = await pool.enTransaccion(async (db) => {
            const { rows: [creado] } = await db.query(
                `INSERT INTO barberos
                     (nombre, apellido, telefono, barberia_id, comision)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING *`,
                [
                    nombre.trim(),
                    apellido.trim(),
                    telefono || null,
                    req.barberia.id,
                    comision ?? null
                ]
            );
            await guardarServicios(
                db, creado.id, req.barberia.id, servicios, comisiones
            );
            return creado;
        });

        res.status(201).json(barbero);
    } catch (error) {
        responderError(res, error, 'Error al registrar el barbero');
    }
};

// Modificar un barbero
exports.actualizarBarbero = async (req, res) => {
    const { id } = req.params;
    const {
        nombre, apellido, telefono, activo, servicios, comision, comisiones
    } = req.body || {};

    if (
        typeof nombre !== 'string' || !nombre.trim() ||
        typeof apellido !== 'string' || !apellido.trim() ||
        typeof activo !== 'boolean' ||
        !serviciosValidos(servicios) ||
        !comisionValida(comision) ||
        !comisionesValidas(comisiones)
    ) {
        return res.status(400).json({
            error: 'Datos del barbero inválidos'
        });
    }

    try {
        const barbero = await pool.enTransaccion(async (db) => {
            const { rows: [guardado] } = await db.query(
                `UPDATE barberos
                 SET nombre = $1,
                     apellido = $2,
                     telefono = $3,
                     activo = $4,
                     comision = COALESCE($7, comision)
                 WHERE id = $5 AND barberia_id = $6
                 RETURNING *`,
                [
                    nombre.trim(),
                    apellido.trim(),
                    telefono || null,
                    activo,
                    id,
                    req.barberia.id,
                    comision ?? null
                ]
            );

            if (guardado) {
                await guardarServicios(
                    db, id, req.barberia.id, servicios, comisiones
                );

                // El primer porcentaje vale también para los turnos que se
                // completaron sin ninguno; los demás conservan el suyo
                await db.query(
                    `UPDATE turnos t SET comision = COALESCE(
                         (SELECT bs.comision FROM barbero_servicio bs
                          WHERE bs.barbero_id = t.barbero_id
                            AND bs.servicio_id = t.servicio_id),
                         $1::numeric
                     )
                     WHERE t.barbero_id = $2 AND t.estado = 'completado'
                       AND t.comision IS NULL`,
                    [guardado.comision, id]
                );
            }
            return guardado;
        });

        if (!barbero) {
            return res.status(404).json({
                error: 'Barbero no encontrado'
            });
        }

        res.json(barbero);
    } catch (error) {
        responderError(res, error, 'Error al modificar el barbero');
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
