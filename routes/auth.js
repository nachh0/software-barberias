const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const { estaAutenticado } = require('../middleware/auth');

router.post('/login', authController.login);

router.get(
    '/sesion',
    estaAutenticado,
    authController.sesionActual
);

router.post('/logout', authController.logout);

module.exports = router;