const pool = require('../config/db');

async function buscarBarberia(columna, valor) {
    const { rows } = await pool.query(
        `SELECT id, nombre, slug, logo IS NOT NULL AS tiene_logo,
                logo_version,
                activa_hasta, activa_hasta > now() AS activa
         FROM barberias WHERE ${columna} = $1`,
        [valor]
    );

    return rows[0];
}

// Verificar que exista una sesión
exports.estaAutenticado = (req, res, next) => {
    if (!req.session.usuario) {
        return res.status(401).json({
            error: 'Debés iniciar sesión'
        });
    }

    next();
};

// Exige sesión con uno de los roles y deja en req.barberia la del usuario.
// Con la clave mensual vencida bloquea, salvo que se permita con `vencida`.
const exigir = (roles, { vencida = false } = {}) => async (req, res, next) => {
    const { usuario } = req.session;

    // Las sesiones anteriores a las barberías no la tienen: vuelven a entrar
    if (!usuario?.barberia_id) {
        return res.status(401).json({ error: 'Debés iniciar sesión' });
    }

    if (!roles.includes(usuario.rol)) {
        return res.status(403).json({
            error: 'No tenés permisos para esta acción'
        });
    }

    try {
        req.barberia = await buscarBarberia('id', usuario.barberia_id);

        if (!req.barberia) {
            return res.status(401).json({ error: 'Debés iniciar sesión' });
        }

        if (!req.barberia.activa && !vencida) {
            return res.status(402).json({
                error: 'La clave mensual de la barbería venció'
            });
        }

        if (usuario.rol === 'barbero') {
            const { rows } = await pool.query(
                'SELECT 1 FROM barberos WHERE id = $1 AND activo',
                [usuario.barbero_id]
            );

            if (rows.length === 0) {
                return res.status(403).json({
                    error: 'No tenés permisos para esta acción'
                });
            }
        }

        next();
    } catch (error) {
        console.error('Error al verificar permisos:', error.message);
        res.status(500).json({ error: 'No se pudo verificar el acceso' });
    }
};

// Permitir acceso exclusivo al dueño
const esDueno = exigir(['dueno']);
exports.esDueno = esDueno;

// Permitir acceso exclusivo al barbero
exports.esBarbero = exigir(['barbero']);

// Agenda: el dueño, o un barbero que siga activo
exports.puedeVerAgenda = exigir(['dueno', 'barbero']);

// Siguen disponibles con la clave vencida, para poder verlo y renovarla
exports.puedeVerBarberia = exigir(['dueno', 'barbero'], { vencida: true });
exports.puedeRenovar = exigir(['dueno'], { vencida: true });

// Reserva sin cuenta: la barbería sale del link (?barberia=slug)
const esPublico = async (req, res, next) => {
    const { barberia: slug } = req.query;

    try {
        req.barberia = typeof slug === 'string'
            ? await buscarBarberia('slug', slug) : undefined;
    } catch (error) {
        console.error('Error al buscar la barbería:', error.message);
        return res.status(500).json({ error: 'No se pudo cargar la barbería' });
    }

    if (!req.barberia) {
        return res.status(404).json({
            error: 'No encontramos esa barbería. Pedile el link de reservas.'
        });
    }

    if (!req.barberia.activa) {
        return res.status(402).json({
            error: 'Esta barbería no está tomando reservas por la web. ' +
                'Comunicate con ella.'
        });
    }

    req.publico = true;
    next();
};
exports.esPublico = esPublico;

// Con ?barberia responde como público, aunque quien mira sea dueño de otra
exports.publicoODueno = (req, res, next) =>
    (req.query.barberia === undefined ? esDueno : esPublico)(req, res, next);
