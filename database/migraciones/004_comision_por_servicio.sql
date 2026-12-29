-- Porcentaje propio de un barbero para un servicio.
-- Vacío: vale el porcentaje general del barbero
ALTER TABLE barbero_servicio
    ADD COLUMN comision NUMERIC(5, 2) CHECK (comision BETWEEN 0 AND 100);
