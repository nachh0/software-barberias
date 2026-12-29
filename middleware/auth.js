const pool = require('../config/db');

// Verificar que exista una sesión
exports.estaAutenticado = (req, res, next) => {
    if (!req.session.usuario) {
        return res.status(401).json({
            error: 'Debés iniciar sesión'
        });
    }

    next();
};

// Permitir acceso exclusivo al dueño
exports.esDueno = (req, res, next) => {
    if (!req.session.usuario) {
        return res.status(401).json({
            error: 'Debés iniciar sesión'
        });
    }

    if (req.session.usuario.rol !== 'dueno') {
        return res.status(403).json({
            error: 'No tenés permisos para esta acción'
        });
    }

    next();
};

// Permitir acceso exclusivo al barbero
exports.esBarbero = (req, res, next) => {
    if (!req.session.usuario) {
        return res.status(401).json({
            error: 'Debés iniciar sesión'
        });
    }

    if (req.session.usuario.rol !== 'barbero') {
        return res.status(403).json({
            error: 'No tenés permisos para esta acción'
        });
    }

    next();
};

// Agenda: el dueño, o un barbero que siga activo
exports.puedeVerAgenda = async (req, res, next) => {
    const { usuario } = req.session;

    if (!usuario) {
        return res.status(401).json({ error: 'Debés iniciar sesión' });
    }

    if (usuario.rol === 'dueno') return next();

    try {
        const { rows } = await pool.query(
            'SELECT 1 FROM barberos WHERE id = $1 AND activo',
            [usuario.barbero_id]
        );

        if (rows.length === 0) {
            return res.status(403).json({
                error: 'No tenés permisos para esta acción'
            });
        }

        next();
    } catch (error) {
        console.error('Error al verificar permisos:', error.message);
        res.status(500).json({ error: 'No se pudo verificar el acceso' });
    }
};
