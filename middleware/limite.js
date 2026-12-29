// Permite como máximo `maximo` pedidos por clave en cada ventana de tiempo.
// shortcut: cuenta en memoria, pasar a la base si hay más de un servidor
module.exports = (maximo, minutos, error, clave = (req) => req.ip) => {
    const cuentas = new Map();
    setInterval(() => cuentas.clear(), minutos * 60 * 1000).unref();

    return (req, res, next) => {
        const quien = clave(req);
        const cuenta = (cuentas.get(quien) || 0) + 1;
        cuentas.set(quien, cuenta);

        if (cuenta > maximo) return res.status(429).json({ error });

        next();
    };
};
