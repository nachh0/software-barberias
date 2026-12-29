const express = require('express');
const router = express.Router();

const bloqueosController = require('../controllers/bloqueosController');
const { esDueno } = require('../middleware/auth');

router.use(esDueno);

router.get('/', bloqueosController.listarBloqueos);
router.post('/', bloqueosController.crearBloqueo);
router.delete('/:id', bloqueosController.eliminarBloqueo);

module.exports = router;
