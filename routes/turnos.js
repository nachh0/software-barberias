const express = require('express');
const router = express.Router();

const turnosController = require('../controllers/turnosController');
const { esDueno, esPublico, puedeVerAgenda } = require('../middleware/auth');
const limite = require('../middleware/limite');

const limiteReservas = limite(
    20, 60, 'Hay demasiadas reservas desde esta conexión. Probá más tarde.'
);

router.get('/disponibles', esPublico, turnosController.obtenerDisponibles);
router.post('/', limiteReservas, esPublico, turnosController.crearTurno);
router.get('/', puedeVerAgenda, turnosController.listarTurnos);
router.patch('/:id/estado', esDueno, turnosController.cambiarEstado);

module.exports = router;