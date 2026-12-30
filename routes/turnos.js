const express = require('express');
const router = express.Router();

const turnosController = require('../controllers/turnosController');
const {
    esDueno, esPublico, publicoODueno, puedeVerAgenda
} = require('../middleware/auth');
const limite = require('../middleware/limite');

const limiteReservas = limite(
    20, 60, 'Hay demasiadas reservas desde esta conexión. Probá más tarde.'
);

// Un solo límite para buscar y cancelar: frena a quien prueba números ajenos
const limiteCancelar = limite(
    30, 60, 'Hay demasiados intentos desde esta conexión. Probá más tarde.'
);

router.get(
    '/disponibles', publicoODueno, turnosController.obtenerDisponibles
);
router.get('/calendario', publicoODueno, turnosController.obtenerCalendario);
router.get('/evento', publicoODueno, turnosController.descargarEvento);
router.post('/', limiteReservas, esPublico, turnosController.crearTurno);
router.post('/panel', esDueno, turnosController.crearTurno);
router.post(
    '/buscar', limiteCancelar, esPublico, turnosController.buscarTurnosCliente
);
router.post(
    '/cancelar', limiteCancelar, esPublico,
    turnosController.cancelarTurnoCliente
);
router.get('/', puedeVerAgenda, turnosController.listarTurnos);
router.get('/cantidades', puedeVerAgenda, turnosController.contarTurnos);
router.patch('/:id/estado', esDueno, turnosController.cambiarEstado);
router.patch('/:id/aviso', esDueno, turnosController.anotarAviso);

module.exports = router;
