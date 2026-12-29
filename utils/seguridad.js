const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// Sin 0, 1, I ni O, que se confunden al copiar. Son 32 símbolos.
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const sha256 = (texto) =>
    crypto.createHash('sha256').update(texto).digest('hex');

exports.sha256 = sha256;

exports.nuevoToken = () => crypto.randomBytes(32).toString('base64url');

exports.nuevaClave = () => {
    const letras = Array.from(
        crypto.randomBytes(16),
        byte => ALFABETO[byte % 32]
    ).join('');

    return letras.match(/.{4}/g).join('-');
};

// Acepta la clave con o sin guiones, en mayúsculas o minúsculas
exports.hashClave = (clave) =>
    sha256(String(clave ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''));

exports.hashContrasena = async (contrasena) => {
    const sal = crypto.randomBytes(16);
    const hash = await scrypt(contrasena, sal, 64);

    return `${sal.toString('hex')}:${hash.toString('hex')}`;
};

exports.verificarContrasena = async (contrasena, guardada) => {
    const [sal, hash] = guardada.split(':');
    const calculado = await scrypt(contrasena, Buffer.from(sal, 'hex'), 64);

    return crypto.timingSafeEqual(calculado, Buffer.from(hash, 'hex'));
};
