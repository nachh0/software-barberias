-- Además de gastos y adelantos, los pagos que saldan lo que se debe al barbero
ALTER TABLE movimientos
    DROP CONSTRAINT movimientos_tipo_check,
    DROP CONSTRAINT movimientos_check,
    ADD CONSTRAINT movimientos_tipo_check
        CHECK (tipo IN ('gasto', 'adelanto', 'pago')),
    ADD CONSTRAINT movimientos_gasto_sin_barbero
        CHECK ((tipo = 'gasto') = (barbero_id IS NULL));
