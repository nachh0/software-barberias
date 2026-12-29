const pool = require('../config/db');
const { COOKIE, leerToken } = require('../middleware/sesion');
const {
    sha256,
    nuevoToken,
    hashClave,
    hashContrasena,
    verificarContrasena
} = require('../utils/seguridad');

const DIAS_SESION = 30;
const MAX_INTENTOS = 10;
const VENTANA_MS = 15 * 60 * 1000;

const opcionesCookie = {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/'
};

// Para tardar lo mismo exista o no el email
const hashFicticio = hashContrasena(nuevoToken());

// Contraseñas fallidas por email. Se reinicia con el servidor.
const intentos = new Map();

function registrarIntento(email) {
    const ahora = Date.now();

    for (const [clave, dato] of intentos) {
        if (dato.hasta <= ahora) intentos.delete(clave);
    }

    const dato = intentos.get(email) || { cantidad: 0, hasta: ahora + VENTANA_MS };
    dato.cantidad += 1;
    intentos.set(email, dato);

    return dato.cantidad <= MAX_INTENTOS;
}

const limpiarEmail = (email) =>
    typeof email === 'string' ? email.trim().toLowerCase() : '';

const contrasenaValida = (contrasena) =>
    typeof contrasena === 'string' &&
    contrasena.length >= 8 &&
    contrasena.length <= 200;

function crearSlug(nombre) {
    return nombre
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 60)
        .replace(/^-|-$/g, '') || 'barberia';
}

async function iniciarSesion(res, duenoId) {
    const token = nuevoToken();

    await pool.query('DELETE FROM sesiones WHERE expira_en <= now()');
    await pool.query(
        `INSERT INTO sesiones (token_hash, dueno_id, expira_en)
         VALUES ($1, $2, now() + make_interval(days => $3))`,
        [sha256(token), duenoId, DIAS_SESION]
    );

    res.cookie(COOKIE, token, {
        ...opcionesCookie,
        maxAge: DIAS_SESION * 24 * 60 * 60 * 1000
    });
}

// Crear la barbería y su dueño con una clave sin usar
exports.registrar = async (req, res) => {
    const { clave, nombre, contrasena } = req.body || {};
    const email = limpiarEmail(req.body?.email);

    if (
        typeof nombre !== 'string' || !nombre.trim() ||
        nombre.trim().length > 100
    ) {
        return res.status(400).json({
            error: 'Escribí el nombre de la barbería (hasta 100 letras)'
        });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Revisá el email' });
    }

    if (!contrasenaValida(contrasena)) {
        return res.status(400).json({
            error: 'La contraseña debe tener al menos 8 caracteres'
        });
    }

    try {
        const duenoId = await pool.enTransaccion(async (cliente) => {
            // Bloquea la clave para que no se use dos veces a la vez
            const { rows: [activacion] } = await cliente.query(
                `SELECT id FROM claves_activacion
                 WHERE codigo_hash = $1 AND usada_en IS NULL
                 FOR UPDATE`,
                [hashClave(clave)]
            );

            if (!activacion) return null;

            const base = crearSlug(nombre);
            const { rows: [{ existe }] } = await cliente.query(
                'SELECT EXISTS (SELECT 1 FROM barberias WHERE slug = $1) AS existe',
                [base]
            );
            const slug = existe
                ? `${base}-${sha256(nuevoToken()).slice(0, 6)}`
                : base;

            const { rows: [barberia] } = await cliente.query(
                `INSERT INTO barberias (nombre, slug, activa_hasta)
                 VALUES ($1, $2, now() + interval '1 month')
                 RETURNING id`,
                [nombre.trim(), slug]
            );
            const { rows: [dueno] } = await cliente.query(
                `INSERT INTO duenos (barberia_id, email, contrasena_hash)
                 VALUES ($1, $2, $3)
                 RETURNING id`,
                [barberia.id, email, await hashContrasena(contrasena)]
            );
            await cliente.query(
                `UPDATE claves_activacion
                 SET usada_en = now(), barberia_id = $1
                 WHERE id = $2`,
                [barberia.id, activacion.id]
            );

            return dueno.id;
        });

        if (!duenoId) {
            return res.status(400).json({
                error: 'La clave no existe o ya fue usada'
            });
        }

        await iniciarSesion(res, duenoId);
        res.status(201).json({ mensaje: 'Barbería creada' });
    } catch (error) {
        if (error.constraint === 'duenos_email_key') {
            return res.status(409).json({
                error: 'Ya hay una cuenta con ese email'
            });
        }

        throw error;
    }
};

exports.ingresar = async (req, res) => {
    const email = limpiarEmail(req.body?.email);
    const contrasena = req.body?.contrasena;

    if (!email || email.length > 254 || !contrasenaValida(contrasena)) {
        return res.status(401).json({
            error: 'Email o contraseña incorrectos'
        });
    }

    if (!registrarIntento(email)) {
        return res.status(429).json({
            error: 'Demasiados intentos. Probá de nuevo en 15 minutos.'
        });
    }

    const { rows: [dueno] } = await pool.query(
        'SELECT id, contrasena_hash FROM duenos WHERE email = $1',
        [email]
    );
    const correcta = await verificarContrasena(
        contrasena,
        dueno ? dueno.contrasena_hash : await hashFicticio
    );

    if (!dueno || !correcta) {
        return res.status(401).json({
            error: 'Email o contraseña incorrectos'
        });
    }

    intentos.delete(email);
    await iniciarSesion(res, dueno.id);
    res.json({ mensaje: 'Sesión iniciada' });
};

exports.salir = async (req, res) => {
    const token = leerToken(req);

    if (token) {
        await pool.query(
            'DELETE FROM sesiones WHERE token_hash = $1',
            [sha256(token)]
        );
    }

    res.clearCookie(COOKIE, opcionesCookie);
    res.json({ mensaje: 'Sesión cerrada' });
};

exports.obtenerSesion = (req, res) => {
    res.json({ email: req.dueno.email, barberia: req.barberia });
};

// Sumar un mes con una clave nueva. Si no venció, se suma al final.
exports.renovar = async (req, res) => {
    const activaHasta = await pool.enTransaccion(async (cliente) => {
        const usada = await cliente.query(
            `UPDATE claves_activacion
             SET usada_en = now(), barberia_id = $1
             WHERE codigo_hash = $2 AND usada_en IS NULL`,
            [req.barberia.id, hashClave(req.body?.clave)]
        );

        if (usada.rowCount === 0) return null;

        const { rows: [barberia] } = await cliente.query(
            `UPDATE barberias
             SET activa_hasta = GREATEST(activa_hasta, now()) + interval '1 month'
             WHERE id = $1
             RETURNING activa_hasta`,
            [req.barberia.id]
        );

        return barberia.activa_hasta;
    });

    if (!activaHasta) {
        return res.status(400).json({
            error: 'La clave no existe o ya fue usada'
        });
    }

    res.json({ activa_hasta: activaHasta });
};
