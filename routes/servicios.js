const express = require('express');
const router = express.Router();

const serviciosController = require(
    '../controllers/serviciosController'
);

router.get('/', serviciosController.obtenerServicios);
router.post('/', serviciosController.crearServicio);
router.put('/:id', serviciosController.actualizarServicio);
router.delete('/:id', serviciosController.eliminarServicio);

module.exports = router;