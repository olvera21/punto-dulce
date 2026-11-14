const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/listaCompras.controller');

router.get('/', asyncHandler(ctrl.listar));

module.exports = router;
