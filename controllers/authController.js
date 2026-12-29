const bcrypt = require('bcrypt');
const pool = require('../config/db');

// Abrir la sesión de un usuario ya verificado
function abrirSesion(req, res, usuario) {
    req.session.regenerate((error) => {
        if (error) {
            return res.status(500).json({
                error: 'No se pudo iniciar la sesión'
            });
        }

        req.session.usuario = {
            id: usuario.id,
            nombre_usuario: usuario.nombre_usuario,
            rol: usuario.rol,
            barbero_id: usuario.barbero_id,
            barberia_id: usuario.barberia_id
        };

        req.session.save((error) => {
            if (error) {
                return res.status(500).json({
                    error: 'No se pudo guardar la sesión'
                });
            }

            res.json({
                mensaje: 'Sesión iniciada',
                usuario: req.session.usuario
            });
        });
    });
}

exports.abrirSesion = abrirSesion;

// Iniciar sesión
exports.login = async (req, res) => {
    const { nombre_usuario, password } = req.body || {};

    if (
        typeof nombre_usuario !== 'string' ||
        typeof password !== 'string' ||
        !nombre_usuario.trim() ||
        !password
    ) {
        return res.status(400).json({
            error: 'Ingresá el usuario y la contraseña'
        });
    }

    try {
        const resultado = await pool.query(`
            SELECT u.id, u.nombre_usuario, u.password_hash,
                   u.rol, u.barbero_id, u.barberia_id
            FROM usuarios u
            LEFT JOIN barberos b ON b.id = u.barbero_id
            WHERE u.nombre_usuario = $1 AND u.activo
              AND COALESCE(b.activo, TRUE)
        `, [nombre_usuario.trim()]);

        if (resultado.rows.length === 0) {
            return res.status(401).json({
                error: 'Usuario o contraseña incorrectos'
            });
        }

        const usuario = resultado.rows[0];

        const coincide = await bcrypt.compare(
            password,
            usuario.password_hash
        );

        if (!coincide) {
            return res.status(401).json({
                error: 'Usuario o contraseña incorrectos'
            });
        }

        abrirSesion(req, res, usuario);
    } catch (error) {
        console.error('Error de login:', error.message);

        res.status(500).json({
            error: 'Error al iniciar sesión'
        });
    }
};

// Consultar el usuario conectado
exports.sesionActual = (req, res) => {
    if (!req.session.usuario) {
        return res.status(401).json({
            error: 'No hay una sesión activa'
        });
    }

    res.json(req.session.usuario);
};

// Cerrar sesión
exports.logout = (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                error: 'No se pudo cerrar la sesión'
            });
        }

        res.clearCookie('barberia.sid');
        res.json({ mensaje: 'Sesión cerrada' });
    });
};