const express = require('express');
const router = express.Router();

const serviciosController = require(
    '../controllers/serviciosController'
);
const { esDueno, publicoODueno } = require('../middleware/auth');

router.get('/', publicoODueno, serviciosController.obtenerServicios);
router.post('/', esDueno, serviciosController.crearServicio);
router.put('/:id', esDueno, serviciosController.actualizarServicio);
router.delete('/:id', esDueno, serviciosController.eliminarServicio);

module.exports = router;