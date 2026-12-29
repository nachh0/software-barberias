-- Cada barbería es una cuenta separada
CREATE TABLE barberias (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    -- Identificador para el link y el QR de reservas
    slug VARCHAR(80) NOT NULL UNIQUE,
    -- El logo va en la base: el disco de Render se borra en cada deploy
    logo BYTEA,
    logo_tipo VARCHAR(20),
    activa_hasta TIMESTAMPTZ NOT NULL,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE duenos (
    id SERIAL PRIMARY KEY,
    barberia_id INTEGER NOT NULL REFERENCES barberias(id),
    email VARCHAR(254) NOT NULL UNIQUE,
    contrasena_hash TEXT NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sesiones (
    token_hash CHAR(64) PRIMARY KEY,
    dueno_id INTEGER NOT NULL REFERENCES duenos(id) ON DELETE CASCADE,
    expira_en TIMESTAMPTZ NOT NULL
);

-- Cada clave sirve una sola vez y suma un mes
CREATE TABLE claves_activacion (
    id SERIAL PRIMARY KEY,
    codigo_hash CHAR(64) NOT NULL UNIQUE,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    usada_en TIMESTAMPTZ,
    barberia_id INTEGER REFERENCES barberias(id)
);

-- Los datos existentes pasan a tener barbería. NOT VALID exige la barbería
-- en las filas nuevas y conserva las anteriores, que quedan sin asignar.
ALTER TABLE clientes
    ADD COLUMN barberia_id INTEGER REFERENCES barberias(id),
    ADD CONSTRAINT clientes_con_barberia CHECK (barberia_id IS NOT NULL) NOT VALID,
    ADD CONSTRAINT clientes_barberia_id_key UNIQUE (barberia_id, id);

ALTER TABLE barberos
    ADD COLUMN barberia_id INTEGER REFERENCES barberias(id),
    ADD CONSTRAINT barberos_con_barberia CHECK (barberia_id IS NOT NULL) NOT VALID,
    ADD CONSTRAINT barberos_barberia_id_key UNIQUE (barberia_id, id);

ALTER TABLE servicios
    ADD COLUMN barberia_id INTEGER REFERENCES barberias(id),
    ADD CONSTRAINT servicios_con_barberia CHECK (barberia_id IS NOT NULL) NOT VALID,
    ADD CONSTRAINT servicios_barberia_id_key UNIQUE (barberia_id, id);

-- Un turno solo puede unir cliente, barbero y servicio de la misma barbería
ALTER TABLE turnos
    ADD COLUMN barberia_id INTEGER REFERENCES barberias(id),
    ADD CONSTRAINT turnos_con_barberia CHECK (barberia_id IS NOT NULL) NOT VALID,
    ADD CONSTRAINT turnos_cliente_misma_barberia
        FOREIGN KEY (barberia_id, cliente_id) REFERENCES clientes (barberia_id, id),
    ADD CONSTRAINT turnos_barbero_misma_barberia
        FOREIGN KEY (barberia_id, barbero_id) REFERENCES barberos (barberia_id, id),
    ADD CONSTRAINT turnos_servicio_misma_barberia
        FOREIGN KEY (barberia_id, servicio_id) REFERENCES servicios (barberia_id, id);

CREATE INDEX turnos_barberia_fecha ON turnos (barberia_id, fecha_hora);
