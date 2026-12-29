-- Porcentaje de cada barbero; vacío hasta que el dueño lo carga
ALTER TABLE barberos
    ADD COLUMN comision NUMERIC(5, 2) CHECK (comision BETWEEN 0 AND 100);

-- Al completar un turno se copian el precio y el porcentaje de ese momento:
-- si después cambian, los balances anteriores quedan igual
ALTER TABLE turnos
    ADD COLUMN precio NUMERIC(12, 2),
    ADD COLUMN comision NUMERIC(5, 2);

-- De los ya completados no quedó el precio: se toma el actual
UPDATE turnos t SET precio = s.precio
FROM servicios s
WHERE s.id = t.servicio_id AND t.estado = 'completado';

ALTER TABLE turnos ADD CONSTRAINT turnos_completado_con_precio
    CHECK (estado <> 'completado' OR precio IS NOT NULL);
