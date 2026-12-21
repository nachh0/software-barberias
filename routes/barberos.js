const express = require('express');
const router = express.Router();

const barberosController = require(
    '../controllers/barberosController'
);

router.get('/', barberosController.obtenerBarberos);
router.post('/', barberosController.crearBarbero);
router.put('/:id', barberosController.actualizarBarbero);
router.patch('/:id/desactivar', barberosController.desactivarBarbero);

module.exports = router;