const express = require('express');
const router = express.Router();

const plantillasController = require('../controllers/plantillasController');
const { esDueno } = require('../middleware/auth');

router.use(esDueno);

router.get('/', plantillasController.listarPlantillas);
router.post('/', plantillasController.crearPlantilla);
router.put('/:id', plantillasController.actualizarPlantilla);
router.delete('/:id', plantillasController.eliminarPlantilla);
router.post('/:id/aplicar', plantillasController.aplicarPlantilla);

module.exports = router;
