const express = require('express');
const router = express.Router();

const cuentaController = require('../controllers/cuentaController');
const { requiereDueno } = require('../middleware/sesion');

router.post('/registrar', cuentaController.registrar);
router.post('/ingresar', cuentaController.ingresar);
router.post('/salir', cuentaController.salir);

// Funcionan con la clave vencida, para que el dueño pueda renovarla
router.get('/', requiereDueno, cuentaController.obtenerSesion);
router.post('/renovar', requiereDueno, cuentaController.renovar);

module.exports = router;
