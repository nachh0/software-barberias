const pool = require('../config/db');
const { hashClave } = require('../utils/claves');
const { ERROR_PASSWORD, passwordValida, hashear } = require('../utils/password');
const { abrirSesion } = require('./authController');

const ERROR_CLAVE = 'La clave no existe o ya fue usada';
const ERROR_NOMBRE = 'Escribí el nombre de la barbería (hasta 100 letras)';

const nombreValido = (nombre) => typeof nombre === 'string' &&
    nombre.trim().length > 0 && nombre.trim().length <= 100;

function crearSlug(nombre) {
    return nombre
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 60)
        .replace(/^-|-$/g, '') || 'barberia';
}

// Reconoce la imagen por su contenido, no por lo que dice el navegador
function tipoDeImagen(datos) {
    if (!Buffer.isBuffer(datos)) return null;
    if (datos.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
        return 'image/png';
    }
    if (datos.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
    if (
        datos.subarray(0, 4).toString('latin1') === 'RIFF' &&
        datos.subarray(8, 12).toString('latin1') === 'WEBP'
    ) {
        return 'image/webp';
    }
    return null;
}

// Crear la barbería y su dueño con una clave sin usar
exports.registrar = async (req, res) => {
    const { clave, nombre, nombre_usuario, password } = req.body || {};
    const usuario = typeof nombre_usuario === 'string'
        ? nombre_usuario.trim() : '';

    if (!nombreValido(nombre)) {
        return res.status(400).json({ error: ERROR_NOMBRE });
    }

    if (!usuario || usuario.length > 50) {
        return res.status(400).json({ error: 'Elegí un usuario' });
    }

    if (!passwordValida(password)) {
        return res.status(400).json({ error: ERROR_PASSWORD });
    }

    try {
        const dueno = await pool.enTransaccion(async (db) => {
            // Bloquear la clave evita que se use dos veces a la vez
            const { rows: [activacion] } = await db.query(
                `SELECT id FROM claves_activacion
                 WHERE codigo_hash = $1 AND usada_en IS NULL
                 FOR UPDATE`,
                [hashClave(clave)]
            );

            if (!activacion) return null;

            // Si otra barbería ya usa ese link, se le agrega un final al azar
            const base = crearSlug(nombre);
            const { rows: [barberia] } = await db.query(
                `INSERT INTO barberias (nombre, slug, activa_hasta)
                 VALUES ($1, CASE
                     WHEN EXISTS (SELECT 1 FROM barberias WHERE slug = $2)
                     THEN $2 || '-' || substr(md5(random()::text), 1, 6)
                     ELSE $2 END,
                     now() + interval '1 month')
                 RETURNING id`,
                [nombre.trim(), base]
            );
            const { rows: [creado] } = await db.query(
                `INSERT INTO usuarios
                     (nombre_usuario, password_hash, rol, barberia_id)
                 VALUES ($1, $2, 'dueno', $3)
                 RETURNING id, nombre_usuario, rol, barbero_id, barberia_id`,
                [usuario, await hashear(password), barberia.id]
            );
            await db.query(
                `UPDATE claves_activacion
                 SET usada_en = now(), barberia_id = $1 WHERE id = $2`,
                [barberia.id, activacion.id]
            );

            return creado;
        });

        if (!dueno) return res.status(400).json({ error: ERROR_CLAVE });

        abrirSesion(req, res, dueno);
    } catch (error) {
        if (error.constraint === 'usuarios_nombre_usuario_key') {
            return res.status(409).json({ error: 'Ese usuario ya existe' });
        }

        console.error('Error al crear la barbería:', error.message);
        res.status(500).json({ error: 'No se pudo crear la barbería' });
    }
};

exports.obtenerBarberia = (req, res) => {
    res.json({ ...req.barberia, rol: req.session.usuario.rol });
};

// Lo que ve un cliente al entrar a reservar
exports.obtenerPublica = (req, res) => {
    const { nombre, slug, tiene_logo, logo_version } = req.barberia;
    res.json({ nombre, slug, tiene_logo, logo_version });
};

exports.actualizarNombre = async (req, res) => {
    const nombre = req.body?.nombre;

    if (!nombreValido(nombre)) {
        return res.status(400).json({ error: ERROR_NOMBRE });
    }

    // El slug no cambia, para no romper links ya repartidos
    await pool.query(
        'UPDATE barberias SET nombre = $1 WHERE id = $2',
        [nombre.trim(), req.barberia.id]
    );
    res.json({ mensaje: 'Barbería guardada' });
};

exports.actualizarLogo = async (req, res) => {
    const tipo = tipoDeImagen(req.body);

    if (!tipo) {
        return res.status(400).json({
            error: 'El logo tiene que ser una imagen PNG, JPG o WebP'
        });
    }

    await pool.query(
        `UPDATE barberias
         SET logo = $1, logo_tipo = $2, logo_version = logo_version + 1
         WHERE id = $3`,
        [req.body, tipo, req.barberia.id]
    );
    res.json({ mensaje: 'Logo guardado' });
};

exports.obtenerLogo = async (req, res) => {
    const { rows: [barberia] } = await pool.query(
        `SELECT logo, logo_tipo, logo_version FROM barberias
         WHERE slug = $1 AND logo IS NOT NULL`,
        [req.params.slug]
    );

    if (!barberia) {
        return res.status(404).json({ error: 'La barbería no tiene logo' });
    }

    // El link lleva la versión: mientras sea la actual, no se vuelve a bajar
    res.set('Cache-Control', req.query.v === String(barberia.logo_version)
        ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.set('X-Content-Type-Options', 'nosniff');
    res.type(barberia.logo_tipo).send(barberia.logo);
};

// Sumar un mes con una clave nueva. Si no venció, se suma al final.
exports.renovar = async (req, res) => {
    const renovada = await pool.enTransaccion(async (db) => {
        const { rowCount } = await db.query(
            `UPDATE claves_activacion
             SET usada_en = now(), barberia_id = $1
             WHERE codigo_hash = $2 AND usada_en IS NULL`,
            [req.barberia.id, hashClave(req.body?.clave)]
        );

        if (rowCount === 0) return null;

        const { rows } = await db.query(
            `UPDATE barberias
             SET activa_hasta = GREATEST(activa_hasta, now()) + interval '1 month'
             WHERE id = $1 RETURNING activa_hasta`,
            [req.barberia.id]
        );

        return rows[0];
    });

    if (!renovada) return res.status(400).json({ error: ERROR_CLAVE });

    res.json({ mensaje: 'Clave activada', ...renovada });
};
