const pool = require('../config/db');
const { fechaValida } = require('./turnosController');

// Turnos completados, según el día del turno, más gastos, adelantos y pagos.
// Una sola consulta da el total y cada barbero, día y medio de pago:
// siempre coinciden.
// La propina es del barbero: no suma en lo cobrado ni en lo que queda para
// la barbería. Adelantos y pagos bajan lo que falta pagarle al barbero, no la
// ganancia. Lo que quedó sin pagar, o adelantado de más, antes del período
// llega como saldo anterior.
const SQL_BALANCE = `
    WITH hechos AS (
        SELECT barbero_id, fecha_hora::date AS dia, medio_pago, 1 AS turnos,
               precio AS cobrado,
               COALESCE(ROUND(precio * comision / 100, 2), 0) AS comision,
               propina, 0 AS gasto, 0 AS pagado, 0 AS anterior,
               comision IS NULL AS falta_comision
        FROM turnos
        WHERE barberia_id = $1 AND estado = 'completado'
          AND fecha_hora >= $2::date
          AND fecha_hora < $2::date + $3::interval
        UNION ALL
        SELECT barbero_id, fecha, medio_pago, 0, 0, 0, 0,
               CASE WHEN tipo = 'gasto' THEN monto ELSE 0 END,
               CASE WHEN tipo = 'gasto' THEN 0 ELSE monto END,
               0, FALSE
        FROM movimientos
        WHERE barberia_id = $1
          AND fecha >= $2::date AND fecha < $2::date + $3::interval
        UNION ALL
        SELECT barbero_id, NULL, NULL, 0, 0, 0, 0, 0, 0, SUM(monto), FALSE
        FROM (
            SELECT barbero_id, propina
                + COALESCE(ROUND(precio * comision / 100, 2), 0) AS monto
            FROM turnos
            WHERE barberia_id = $1 AND estado = 'completado'
              AND fecha_hora < $2::date
            UNION ALL
            SELECT barbero_id, -monto FROM movimientos
            WHERE barberia_id = $1 AND tipo <> 'gasto' AND fecha < $2::date
        ) previos
        GROUP BY barbero_id
        HAVING SUM(monto) <> 0
    )
    SELECT CASE WHEN GROUPING(h.barbero_id) = 0 THEN 'barbero'
                WHEN GROUPING(h.dia) = 0 THEN 'dia'
                WHEN GROUPING(h.medio_pago) = 0 THEN 'medio'
                ELSE 'total' END AS grupo,
           h.barbero_id,
           to_char(h.dia, 'YYYY-MM-DD') AS fecha,
           h.medio_pago AS medio,
           MIN(TRIM(b.nombre || ' ' || b.apellido)) AS barbero,
           COALESCE(SUM(turnos), 0)::int AS turnos,
           COALESCE(SUM(cobrado), 0)::float8 AS cobrado,
           COALESCE(SUM(h.comision), 0)::float8 AS comisiones,
           COALESCE(SUM(gasto), 0)::float8 AS gastos,
           COALESCE(SUM(cobrado - h.comision - gasto), 0)::float8 AS barberia,
           COALESCE(SUM(propina), 0)::float8 AS propinas,
           COALESCE(SUM(pagado), 0)::float8 AS pagado,
           COALESCE(SUM(anterior), 0)::float8 AS anterior,
           COALESCE(SUM(anterior + h.comision + propina - pagado), 0)::float8
               AS a_pagar,
           COALESCE(SUM(cobrado + propina), 0)::float8 AS entro,
           COALESCE(SUM(gasto + pagado), 0)::float8 AS salio,
           COALESCE(SUM(cobrado + propina - gasto - pagado), 0)::float8
               AS saldo,
           COALESCE(BOOL_OR(falta_comision), FALSE) AS falta_comision
    FROM hechos h
    LEFT JOIN barberos b ON b.id = h.barbero_id
    GROUP BY GROUPING SETS ((), (h.barbero_id), (h.dia), (h.medio_pago))
    ORDER BY fecha, barbero, h.barbero_id, medio
`;

const SQL_MOVIMIENTOS = `
    SELECT m.id, m.tipo, to_char(m.fecha, 'YYYY-MM-DD') AS fecha,
           m.monto::float8 AS monto, m.medio_pago AS medio, m.detalle,
           TRIM(b.nombre || ' ' || b.apellido) AS barbero
    FROM movimientos m
    LEFT JOIN barberos b ON b.id = m.barbero_id
    WHERE m.barberia_id = $1
      AND m.fecha >= $2::date AND m.fecha < $2::date + $3::interval
    ORDER BY m.fecha, m.id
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
        const [{ rows }, { rows: movimientos }, { rows: sinCompletar }] =
            await Promise.all([
                pool.query(SQL_BALANCE, periodo),
                pool.query(SQL_MOVIMIENTOS, periodo),
                pool.query(SQL_SIN_COMPLETAR, periodo)
            ]);
        const grupo = (nombre) => rows.filter((f) => f.grupo === nombre);
        const cifras = ({
            turnos, cobrado, comisiones, gastos, barberia, propinas, pagado
        }) => ({
            turnos, cobrado, comisiones, gastos, barberia, propinas, pagado
        });

        res.json({
            total: cifras(grupo('total')[0]),
            // Los gastos no son de ningún barbero
            barberos: grupo('barbero').filter((f) => f.barbero_id !== null)
                .map((f) => ({
                    barbero: f.barbero,
                    falta_comision: f.falta_comision,
                    anterior: f.anterior,
                    a_pagar: f.a_pagar,
                    ...cifras(f)
                })),
            // El saldo anterior no tiene día ni medio de pago
            dias: grupo('dia').filter((f) => f.fecha !== null).map((f) => ({ fecha: f.fecha, ...cifras(f) })),
            // Sin medio: turnos completados antes de que se guardara
            medios: grupo('medio').filter((f) => f.entro || f.salio)
                .map(({ medio, entro, salio, saldo }) =>
                    ({ medio, entro, salio, saldo })),
            movimientos,
            sin_completar: sinCompletar.map((f) => f.fecha)
        });
    } catch (error) {
        console.error('Error al calcular el balance:', error.message);
        res.status(500).json({ error: 'No se pudo calcular el balance' });
    }
};
