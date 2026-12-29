const pool = require('../config/db');

// Reconoce la imagen por su contenido, no por lo que dice el navegador
function tipoDeImagen(datos) {
    if (!Buffer.isBuffer(datos)) return null;
    if (datos.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
        return 'image/png';
    }
    if (datos.subarray(0, 3).toString('hex') === 'ffd8ff') {
        return 'image/jpeg';
    }
    if (
        datos.subarray(0, 4).toString('latin1') === 'RIFF' &&
        datos.subarray(8, 12).toString('latin1') === 'WEBP'
    ) {
        return 'image/webp';
    }
    return null;
}

exports.actualizarNombre = async (req, res) => {
    const nombre = req.body?.nombre;

    if (
        typeof nombre !== 'string' || !nombre.trim() ||
        nombre.trim().length > 100
    ) {
        return res.status(400).json({
            error: 'Escribí el nombre de la barbería (hasta 100 letras)'
        });
    }

    // El slug no cambia, para no romper links y códigos QR ya repartidos
    await pool.query(
        'UPDATE barberias SET nombre = $1 WHERE id = $2',
        [nombre.trim(), req.barberia.id]
    );
    res.json({ nombre: nombre.trim() });
};

exports.actualizarLogo = async (req, res) => {
    const tipo = tipoDeImagen(req.body);

    if (!tipo) {
        return res.status(400).json({
            error: 'El logo tiene que ser una imagen PNG, JPG o WebP'
        });
    }

    await pool.query(
        'UPDATE barberias SET logo = $1, logo_tipo = $2 WHERE id = $3',
        [req.body, tipo, req.barberia.id]
    );
    res.json({ mensaje: 'Logo actualizado' });
};

exports.obtenerLogo = async (req, res) => {
    const { rows: [barberia] } = await pool.query(
        'SELECT logo, logo_tipo FROM barberias WHERE id = $1',
        [req.barberia.id]
    );

    if (!barberia.logo) {
        return res.status(404).json({ error: 'La barbería no tiene logo' });
    }

    res.set('Cache-Control', 'private, no-cache');
    res.set('X-Content-Type-Options', 'nosniff');
    res.type(barberia.logo_tipo).send(barberia.logo);
};
