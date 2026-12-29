const express = require('express');
const router = express.Router();

const barberiaController = require('../controllers/barberiaController');
const {
    esDueno, esPublico, puedeVerBarberia, puedeRenovar
} = require('../middleware/auth');

router.post('/registrar', barberiaController.registrar);
router.get('/publica', esPublico, barberiaController.obtenerPublica);
router.get('/logo/:slug', barberiaController.obtenerLogo);

router.get('/', puedeVerBarberia, barberiaController.obtenerBarberia);
router.post('/renovar', puedeRenovar, barberiaController.renovar);
router.put('/', esDueno, barberiaController.actualizarNombre);
router.put(
    '/logo',
    esDueno,
    express.raw({ type: 'image/*', limit: '1mb' }),
    barberiaController.actualizarLogo
);

module.exports = router;
