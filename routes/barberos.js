const express = require('express');
const router = express.Router();

const barberosController = require(
    '../controllers/barberosController'
);
const { esDueno, publicoODueno } = require('../middleware/auth');

router.get('/', publicoODueno, barberosController.obtenerBarberos);
router.post('/', esDueno, barberosController.crearBarbero);
router.put('/:id', esDueno, barberosController.actualizarBarbero);
router.patch(
    '/:id/desactivar',
    esDueno,
    barberosController.desactivarBarbero
);

module.exports = router;