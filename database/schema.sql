CREATE TABLE IF NOT EXISTS clientes (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    apellido VARCHAR(80) NOT NULL,
    telefono VARCHAR(30),
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS barberos (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    apellido VARCHAR(80) NOT NULL,
    telefono VARCHAR(30),
    activo BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS servicios (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    precio NUMERIC(12, 2) NOT NULL CHECK (precio >= 0),
    duracion INTEGER NOT NULL CHECK (duracion > 0)
);

CREATE TABLE IF NOT EXISTS turnos (
    id SERIAL PRIMARY KEY,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    barbero_id INTEGER NOT NULL REFERENCES barberos(id),
    servicio_id INTEGER NOT NULL REFERENCES servicios(id),
    fecha_hora TIMESTAMP NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN (
            'pendiente',
            'confirmado',
            'completado',
            'cancelado'
        ))
);

CREATE TABLE IF NOT EXISTS horarios_atencion (
    id SERIAL PRIMARY KEY,
    dia_semana INTEGER NOT NULL
        CHECK (dia_semana BETWEEN 1 AND 7),
    hora_apertura TIME NOT NULL,
    hora_cierre TIME NOT NULL,
    CHECK (hora_cierre > hora_apertura),
    UNIQUE (dia_semana, hora_apertura)
);

CREATE TABLE IF NOT EXISTS session (
    sid VARCHAR NOT NULL PRIMARY KEY,
    sess JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_expire
    ON session (expire);

CREATE TABLE IF NOT EXISTS usuarios (
    id SERIAL PRIMARY KEY,
    nombre_usuario VARCHAR(80) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    rol VARCHAR(20) NOT NULL CHECK (rol IN ('dueno', 'barbero')),
    barbero_id INTEGER UNIQUE REFERENCES barberos(id),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
        (rol = 'dueno' AND barbero_id IS NULL) OR
        (rol = 'barbero' AND barbero_id IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS barbero_servicio (
    barbero_id INTEGER NOT NULL REFERENCES barberos(id),
    servicio_id INTEGER NOT NULL REFERENCES servicios(id),
    PRIMARY KEY (barbero_id, servicio_id)
);

-- dia_semana: 0 = domingo ... 6 = sábado
CREATE TABLE IF NOT EXISTS horarios_barberos (
    id SERIAL PRIMARY KEY,
    barbero_id INTEGER NOT NULL REFERENCES barberos(id),
    dia_semana INTEGER NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    CHECK (hora_fin > hora_inicio),
    UNIQUE (barbero_id, dia_semana, hora_inicio)
);

CREATE TABLE IF NOT EXISTS bloqueos (
    id SERIAL PRIMARY KEY,
    barbero_id INTEGER NOT NULL REFERENCES barberos(id),
    fecha_hora_inicio TIMESTAMP NOT NULL,
    fecha_hora_fin TIMESTAMP NOT NULL,
    motivo VARCHAR(200),
    CHECK (fecha_hora_fin > fecha_hora_inicio)
);
