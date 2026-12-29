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