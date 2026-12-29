const express = require('express');
const router = express.Router();

const balanceController = require('../controllers/balanceController');
const movimientosController = require('../controllers/movimientosController');
const { esDueno } = require('../middleware/auth');

router.get('/', esDueno, balanceController.obtenerBalance);
router.post('/movimientos', esDueno, movimientosController.crearMovimiento);
router.delete(
    '/movimientos/:id', esDueno, movimientosController.eliminarMovimiento
);

module.exports = router;
