-- Cómo se cobró cada turno y cuánto dejó de propina.
-- De los ya completados no se sabe el medio: queda vacío
ALTER TABLE turnos
    ADD COLUMN medio_pago VARCHAR(20) CHECK (medio_pago IN (
        'efectivo', 'transferencia', 'mercado_pago', 'debito', 'credito'
    )),
    ADD COLUMN propina NUMERIC(12, 2) NOT NULL DEFAULT 0
        CHECK (propina >= 0);

-- Plata que sale: gastos de la barbería y adelantos a sus barberos
CREATE TABLE movimientos (
    id SERIAL PRIMARY KEY,
    barberia_id INTEGER NOT NULL REFERENCES barberias(id),
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('gasto', 'adelanto')),
    fecha DATE NOT NULL,
    monto NUMERIC(12, 2) NOT NULL CHECK (monto > 0),
    medio_pago VARCHAR(20) NOT NULL CHECK (medio_pago IN (
        'efectivo', 'transferencia', 'mercado_pago', 'debito', 'credito'
    )),
    detalle VARCHAR(200) NOT NULL DEFAULT '',
    barbero_id INTEGER,
    CHECK ((tipo = 'adelanto') = (barbero_id IS NOT NULL)),
    CONSTRAINT movimientos_barbero_misma_barberia
        FOREIGN KEY (barberia_id, barbero_id) REFERENCES barberos (barberia_id, id)
);

CREATE INDEX movimientos_barberia_fecha ON movimientos (barberia_id, fecha);
