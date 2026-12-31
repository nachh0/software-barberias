const pool = require('../config/db');
const {
    SEMANA, idsValidos, errorEnHorarios, reemplazarHorarios
} = require('./horariosController');

const COLUMNAS = 'id, nombre, dias, horarios';
const NO_ESTA = { error: 'Esa plantilla ya no existe' };

const enDias = (horarios, dias) => dias.flatMap((dia_semana) =>
    horarios.map(([hora_inicio, hora_fin]) =>
        ({ dia_semana, hora_inicio, hora_fin })));

// Devuelve { error } o los datos listos para guardar
function leerPlantilla({ nombre, dias, horarios } = {}) {
    if (
        typeof nombre !== 'string' || !nombre.trim() ||
        nombre.trim().length > 60
    ) {
        return { error: 'Poné un nombre de hasta 60 letras' };
    }

    if (
        !Array.isArray(dias) || dias.length === 0 ||
        !dias.every((dia) => SEMANA.includes(dia))
    ) {
        return { error: 'Elegí al menos un día' };
    }

    if (
        !Array.isArray(horarios) || horarios.length === 0 ||
        !horarios.every((h) => Array.isArray(h) && h.length === 2 &&
            h.every((hora) => typeof hora === 'string'))
    ) {
        return { error: 'Cargá al menos un horario' };
    }

    // Los días comparten horarios: con revisar uno alcanza
    const error = errorEnHorarios(enDias(horarios, [dias[0]]));

    return error ? { error } : {
        nombre: nombre.trim(),
        dias: SEMANA.filter((dia) => dias.includes(dia)),
        horarios: [...horarios].sort(([a], [b]) => a.localeCompare(b))
    };
}

const idDe = (req) => /^\d{1,9}$/.test(req.params.id) ? req.params.id : 0;

exports.listarPlantillas = async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT ${COLUMNAS} FROM plantillas_horario
             WHERE barberia_id = $1 ORDER BY lower(nombre)`,
            [req.barberia.id]
        );
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener plantillas:', error.message);
        res.status(500).json({
            error: 'No se pudieron obtener las plantillas'
        });
    }
};

// Crear y modificar solo cambian en la consulta
const guardar = (sql, estado) => async (req, res) => {
    const { error, nombre, dias, horarios } = leerPlantilla(req.body);
    if (error) return res.status(400).json({ error });

    const valores = [req.barberia.id, nombre, dias, JSON.stringify(horarios)];
    if (req.params.id) valores.push(idDe(req));

    try {
        const { rows } = await pool.query(
            `${sql} RETURNING ${COLUMNAS}`, valores
        );

        if (rows.length === 0) return res.status(404).json(NO_ESTA);

        res.status(estado).json(rows[0]);
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                error: 'Ya hay una plantilla con ese nombre'
            });
        }

        console.error('Error al guardar plantilla:', error.message);
        res.status(500).json({ error: 'No se pudo guardar la plantilla' });
    }
};

exports.crearPlantilla = guardar(
    `INSERT INTO plantillas_horario (barberia_id, nombre, dias, horarios)
     VALUES ($1, $2, $3, $4)`, 201
);

exports.actualizarPlantilla = guardar(
    `UPDATE plantillas_horario SET nombre = $2, dias = $3, horarios = $4
     WHERE barberia_id = $1 AND id = $5`, 200
);

exports.eliminarPlantilla = async (req, res) => {
    try {
        const { rowCount } = await pool.query(
            'DELETE FROM plantillas_horario WHERE barberia_id = $1 AND id = $2',
            [req.barberia.id, idDe(req)]
        );

        if (rowCount === 0) return res.status(404).json(NO_ESTA);

        res.json({ mensaje: 'Plantilla eliminada' });
    } catch (error) {
        console.error('Error al eliminar plantilla:', error.message);
        res.status(500).json({ error: 'No se pudo eliminar la plantilla' });
    }
};

// Copiar la plantilla al horario semanal de uno o más barberos, en sus días o
// en toda la semana. Los días que no incluye quedan como estaban
exports.aplicarPlantilla = async (req, res) => {
    const { barberos, todos_los_dias = false } = req.body || {};

    if (!idsValidos(barberos)) {
        return res.status(400).json({ error: 'Elegí un barbero' });
    }

    if (typeof todos_los_dias !== 'boolean') {
        return res.status(400).json({ error: 'Elegí en qué días aplicarla' });
    }

    try {
        const { rows: [plantilla] } = await pool.query(
            `SELECT dias, horarios FROM plantillas_horario
             WHERE barberia_id = $1 AND id = $2`,
            [req.barberia.id, idDe(req)]
        );

        if (!plantilla) return res.status(404).json(NO_ESTA);

        const dias = todos_los_dias ? SEMANA : plantilla.dias;
        const aplicada = await reemplazarHorarios(
            req.barberia.id, barberos, dias, enDias(plantilla.horarios, dias)
        );

        if (!aplicada) {
            return res.status(404).json({ error: 'Barbero no encontrado' });
        }

        res.json({ mensaje: 'Plantilla aplicada' });
    } catch (error) {
        console.error('Error al aplicar plantilla:', error.message);
        res.status(500).json({ error: 'No se pudo aplicar la plantilla' });
    }
};
