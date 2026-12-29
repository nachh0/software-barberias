const bcrypt = require('bcrypt');

exports.ERROR_PASSWORD = 'La contraseña debe tener entre 10 y 72 caracteres';

// bcrypt ignora lo que pase de 72 bytes
exports.passwordValida = (password) =>
    typeof password === 'string' &&
    password.length >= 10 &&
    Buffer.byteLength(password) <= 72;

exports.hashear = (password) => bcrypt.hash(password, 12);
