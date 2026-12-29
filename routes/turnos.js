const express = require('express');
const router = express.Router();

const turnosController = require('../controllers/turnosController');

router.get('/disponibles', turnosController.obtenerDisponibles);
router.post('/', turnosController.crearTurno);

module.exports = router;