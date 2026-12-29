const express = require('express');
const router = express.Router();

const clientesController = require('../controllers/clientesController');
const { esDueno } = require('../middleware/auth');

router.use(esDueno);

router.get('/', clientesController.obtenerClientes);
router.post('/', clientesController.crearCliente);
router.put('/:id', clientesController.actualizarCliente);
router.delete('/:id', clientesController.eliminarCliente);

module.exports = router;