const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
router.param('ventaId', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/devoluciones.controller');

router.get('/', asyncHandler(ctrl.listar));
router.get('/venta/:ventaId', asyncHandler(ctrl.buscarVenta));
router.post('/', asyncHandler(ctrl.crear));

module.exports = router;
