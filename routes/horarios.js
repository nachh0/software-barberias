const express = require('express');
const router = express.Router();

const horariosController = require('../controllers/horariosController');
const { esDueno } = require('../middleware/auth');

router.use(esDueno);

router.get('/', horariosController.obtenerHorarios);
router.put('/', horariosController.guardarHorarios);

module.exports = router;
