const express = require('express');
const router = express.Router();

const barberiaController = require('../controllers/barberiaController');

router.put('/', barberiaController.actualizarNombre);
router.get('/logo', barberiaController.obtenerLogo);
router.put(
    '/logo',
    express.raw({ type: 'image/*', limit: '1mb' }),
    barberiaController.actualizarLogo
);

module.exports = router;
