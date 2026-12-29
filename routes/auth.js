const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const { estaAutenticado } = require('../middleware/auth');
const limite = require('../middleware/limite');

const limiteLogin = limite(
    10, 15, 'Demasiados intentos. Esperá 15 minutos y probá de nuevo.',
    (req) => `${req.ip} ${String(req.body?.nombre_usuario).trim()}`
);

router.post('/login', limiteLogin, authController.login);

router.get(
    '/sesion',
    estaAutenticado,
    authController.sesionActual
);

router.post('/logout', authController.logout);

module.exports = router;