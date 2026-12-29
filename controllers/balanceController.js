const pool = require('../config/db');
const { fechaValida } = require('./turnosController');

// Cobrado y comisiones de los turnos completados, según el día del turno.
// Una sola consulta da el total, cada barbero y cada día: siempre coinciden.
const SQL_BALANCE = `
    SELECT GROUPING(t.barbero_id) = 0 AS es_barbero,
           GROUPING(t.fecha_hora::date) = 0 AS es_dia,
           to_char(t.fecha_hora::date, 'YYYY-MM-DD') AS fecha,
           MIN(TRIM(b.nombre || ' ' || b.apellido)) AS barbero,
           COUNT(*)::int AS turnos,
           COALESCE(SUM(t.precio), 0)::float8 AS cobrado,
           COALESCE(SUM(ROUND(t.precio * t.comision / 100, 2)), 0)::float8
               AS comisiones,
           (COALESCE(SUM(t.precio), 0)
               - COALESCE(SUM(ROUND(t.precio * t.comision / 100, 2)), 0)
           )::float8 AS barberia,
           COALESCE(BOOL_OR(t.comision IS NULL), FALSE) AS falta_comision
    FROM turnos t
    JOIN barberos b ON b.id = t.barbero_id
    WHERE t.barberia_id = $1 AND t.estado = 'completado'
      AND t.fecha_hora >= $2::date
      AND t.fecha_hora < $2::date + $3::interval
    GROUP BY GROUPING SETS ((), (t.barbero_id), (t.fecha_hora::date))
    ORDER BY fecha, barbero, t.barbero_id
`;

// Día de cada turno que ya pasó y nadie completó ni canceló: no suman
const SQL_SIN_COMPLETAR = `
    SELECT to_char(fecha_hora, 'YYYY-MM-DD') AS fecha FROM turnos
    WHERE barberia_id = $1 AND estado IN ('pendiente', 'confirmado')
      AND fecha_hora >= $2::date
      AND fecha_hora < $2::date + $3::interval
      AND fecha_hora < NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'
    ORDER BY fecha_hora
`;

// Balance de un día (?fecha=2030-01-07) o de un mes (?mes=2030-01)
exports.obtenerBalance = async (req, res) => {
    const { fecha, mes } = req.query;
    const desde = mes === undefined ? fecha : `${mes}-01`;

    if (!fechaValida(desde)) {
        return res.status(400).json({ error: 'Elegí un día o un mes' });
    }

    const periodo = [
        req.barberia.id, desde, mes === undefined ? '1 day' : '1 month'
    ];

    try {
        const [{ rows }, { rows: sinCompletar }] = await Promise.all([
            pool.query(SQL_BALANCE, periodo),
            pool.query(SQL_SIN_COMPLETAR, periodo)
        ]);
        const cifras = ({ turnos, cobrado, comisiones, barberia }) =>
            ({ turnos, cobrado, comisiones, barberia });

        res.json({
            total: cifras(rows.find((f) => !f.es_barbero && !f.es_dia)),
            barberos: rows.filter((f) => f.es_barbero).map((f) => ({
                barbero: f.barbero,
                falta_comision: f.falta_comision,
                ...cifras(f)
            })),
            dias: rows.filter((f) => f.es_dia)
                .map((f) => ({ fecha: f.fecha, ...cifras(f) })),
            sin_completar: sinCompletar.map((f) => f.fecha)
        });
    } catch (error) {
        console.error('Error al calcular el balance:', error.message);
        res.status(500).json({ error: 'No se pudo calcular el balance' });
    }
};
