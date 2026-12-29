const express = require('express');
const router = express.Router();

const usuariosController = require('../controllers/usuariosController');
const { esDueno } = require('../middleware/auth');

router.use(esDueno);

router.get('/barberos', usuariosController.obtenerBarberos);
router.put('/barberos/:id', usuariosController.guardarBarbero);

module.exports = router;
