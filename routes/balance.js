const express = require('express');
const router = express.Router();

const balanceController = require('../controllers/balanceController');
const { esDueno } = require('../middleware/auth');

router.get('/', esDueno, balanceController.obtenerBalance);

module.exports = router;
