-- Horarios con nombre para reutilizar. Al aplicarlos se copian a
-- horarios_barberos: editar o borrar la plantilla no cambia lo ya aplicado.
-- dias: 0 = domingo. horarios: [["10:00", "13:00"], ...]
CREATE TABLE plantillas_horario (
    id SERIAL PRIMARY KEY,
    barberia_id INTEGER NOT NULL REFERENCES barberias(id) ON DELETE CASCADE,
    nombre VARCHAR(60) NOT NULL,
    dias INTEGER[] NOT NULL,
    horarios JSONB NOT NULL
);

CREATE UNIQUE INDEX plantillas_horario_nombre
    ON plantillas_horario (barberia_id, lower(nombre));
