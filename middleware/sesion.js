const pool = require('../config/db');
const { sha256 } = require('../utils/seguridad');

const COOKIE = 'sesion';

function leerToken(req) {
    const par = (req.headers.cookie || '')
        .split(';')
        .map(texto => texto.trim())
        .find(texto => texto.startsWith(`${COOKIE}=`));

    return par ? par.slice(COOKIE.length + 1) : null;
}

// Exige que haya un dueño con la sesión iniciada
async function requiereDueno(req, res, next) {
    const token = leerToken(req);

    if (token) {
        const { rows } = await pool.query(
            `SELECT d.id AS dueno_id, d.email, b.id, b.nombre, b.slug,
                    b.logo IS NOT NULL AS tiene_logo,
                    b.activa_hasta, b.activa_hasta > now() AS activa
             FROM sesiones s
             JOIN duenos d ON d.id = s.dueno_id
             JOIN barberias b ON b.id = d.barberia_id
             WHERE s.token_hash = $1 AND s.expira_en > now()`,
            [sha256(token)]
        );

        if (rows[0]) {
            const { dueno_id, email, ...barberia } = rows[0];
            req.dueno = { id: dueno_id, email };
            req.barberia = barberia;
            return next();
        }
    }

    res.status(401).json({ error: 'Tenés que iniciar sesión' });
}

// Exige que la clave mensual esté vigente. Va después de requiereDueno.
function requiereClaveVigente(req, res, next) {
    if (req.barberia.activa) return next();

    res.status(402).json({
        error: 'La clave mensual venció. Ingresá una nueva para continuar.'
    });
}

module.exports = { COOKIE, leerToken, requiereDueno, requiereClaveVigente };
