const express = require('express');
const router = express.Router();

const barberosController = require(
    '../controllers/barberosController'
);
const { esDueno } = require('../middleware/auth');

router.get('/', barberosController.obtenerBarberos);
router.post('/', esDueno, barberosController.crearBarbero);
router.put('/:id', esDueno, barberosController.actualizarBarbero);
router.patch(
    '/:id/desactivar',
    esDueno,
    barberosController.desactivarBarbero
);

module.exports = router;