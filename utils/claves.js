const crypto = require('crypto');

// Sin 0, 1, I ni O, que se confunden al copiar. Son 32 símbolos.
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

exports.nuevaClave = () => Array.from(
    crypto.randomBytes(16), (byte) => ALFABETO[byte % 32]
).join('').match(/.{4}/g).join('-');

// Acepta la clave con o sin guiones, en mayúsculas o minúsculas
exports.hashClave = (clave) => crypto.createHash('sha256')
    .update(String(clave ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .digest('hex');
