const express = require('express');
const router = express.Router();

const horariosController = require('../controllers/horarios');

router.get('/', horariosController.obtenerHorarios);
router.put('/', horariosController.guardarHorarios);

module.exports = router;