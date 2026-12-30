-- Cuándo abrió el dueño cada mensaje de WhatsApp de un turno
ALTER TABLE turnos
    ADD COLUMN confirmacion_abierta TIMESTAMPTZ,
    ADD COLUMN recordatorio_abierto TIMESTAMPTZ;
