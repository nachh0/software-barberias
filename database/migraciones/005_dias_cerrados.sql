-- Un bloqueo sin barbero cierra toda la barbería, también para los barberos
-- que se agreguen después
ALTER TABLE bloqueos
    ADD COLUMN barberia_id INTEGER REFERENCES barberias(id),
    ALTER COLUMN barbero_id DROP NOT NULL;

UPDATE bloqueos bl SET barberia_id = b.barberia_id
FROM barberos b WHERE b.id = bl.barbero_id;

ALTER TABLE bloqueos
    ALTER COLUMN barberia_id SET NOT NULL,
    ADD CONSTRAINT bloqueos_barbero_misma_barberia
        FOREIGN KEY (barberia_id, barbero_id) REFERENCES barberos (barberia_id, id);

CREATE INDEX bloqueos_barberia_fin ON bloqueos (barberia_id, fecha_hora_fin);
