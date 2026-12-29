-- Cada barbería es una cuenta separada
CREATE TABLE barberias (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    -- Identifica a la barbería en su link de reservas
    slug VARCHAR(80) NOT NULL UNIQUE,
    -- El logo va en la base: el disco de Render se borra en cada deploy
    logo BYTEA,
    logo_tipo VARCHAR(20),
    activa_hasta TIMESTAMPTZ NOT NULL,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cada clave sirve una sola vez y suma un mes
CREATE TABLE claves_activacion (
    id SERIAL PRIMARY KEY,
    codigo_hash CHAR(64) NOT NULL UNIQUE,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    usada_en TIMESTAMPTZ,
    barberia_id INTEGER REFERENCES barberias(id)
);

ALTER TABLE usuarios ADD COLUMN barberia_id INTEGER REFERENCES barberias(id);
ALTER TABLE clientes ADD COLUMN barberia_id INTEGER REFERENCES barberias(id);
ALTER TABLE barberos ADD COLUMN barberia_id INTEGER REFERENCES barberias(id);
ALTER TABLE servicios ADD COLUMN barberia_id INTEGER REFERENCES barberias(id);
ALTER TABLE turnos ADD COLUMN barberia_id INTEGER REFERENCES barberias(id);
ALTER TABLE horarios_atencion
    ADD COLUMN barberia_id INTEGER REFERENCES barberias(id);

-- Lo cargado hasta ahora era de una única barbería: pasa a una con un mes activo
DO $$
DECLARE
    inicial INTEGER;
BEGIN
    IF EXISTS (SELECT 1 FROM usuarios)
        OR EXISTS (SELECT 1 FROM clientes)
        OR EXISTS (SELECT 1 FROM barberos)
        OR EXISTS (SELECT 1 FROM servicios)
        OR EXISTS (SELECT 1 FROM horarios_atencion)
    THEN
        INSERT INTO barberias (nombre, slug, activa_hasta)
        VALUES ('Mi barbería', 'mi-barberia', now() + interval '1 month')
        RETURNING id INTO inicial;

        UPDATE usuarios SET barberia_id = inicial;
        UPDATE clientes SET barberia_id = inicial;
        UPDATE barberos SET barberia_id = inicial;
        UPDATE servicios SET barberia_id = inicial;
        UPDATE turnos SET barberia_id = inicial;
        UPDATE horarios_atencion SET barberia_id = inicial;
    END IF;
END $$;

ALTER TABLE clientes
    ALTER COLUMN barberia_id SET NOT NULL,
    ADD CONSTRAINT clientes_barberia_id_key UNIQUE (barberia_id, id);
ALTER TABLE barberos
    ALTER COLUMN barberia_id SET NOT NULL,
    ADD CONSTRAINT barberos_barberia_id_key UNIQUE (barberia_id, id);
ALTER TABLE servicios
    ALTER COLUMN barberia_id SET NOT NULL,
    ADD CONSTRAINT servicios_barberia_id_key UNIQUE (barberia_id, id);

-- El acceso de un barbero es de su misma barbería
ALTER TABLE usuarios
    ALTER COLUMN barberia_id SET NOT NULL,
    ADD CONSTRAINT usuarios_barbero_misma_barberia
        FOREIGN KEY (barberia_id, barbero_id) REFERENCES barberos (barberia_id, id);

-- Un turno solo puede unir cliente, barbero y servicio de la misma barbería
ALTER TABLE turnos
    ALTER COLUMN barberia_id SET NOT NULL,
    ADD CONSTRAINT turnos_cliente_misma_barberia
        FOREIGN KEY (barberia_id, cliente_id) REFERENCES clientes (barberia_id, id),
    ADD CONSTRAINT turnos_barbero_misma_barberia
        FOREIGN KEY (barberia_id, barbero_id) REFERENCES barberos (barberia_id, id),
    ADD CONSTRAINT turnos_servicio_misma_barberia
        FOREIGN KEY (barberia_id, servicio_id) REFERENCES servicios (barberia_id, id);

CREATE INDEX turnos_barberia_fecha ON turnos (barberia_id, fecha_hora);

ALTER TABLE horarios_atencion
    ALTER COLUMN barberia_id SET NOT NULL,
    DROP CONSTRAINT IF EXISTS horarios_atencion_dia_semana_hora_apertura_key,
    ADD CONSTRAINT horarios_atencion_barberia_dia_hora_key
        UNIQUE (barberia_id, dia_semana, hora_apertura);
