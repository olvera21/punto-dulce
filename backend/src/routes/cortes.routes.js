const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/cortes.controller');

router.get('/', asyncHandler(ctrl.resumen));
router.get('/ventas', asyncHandler(ctrl.ventasDelRango));
router.get('/top-productos', asyncHandler(ctrl.topProductos));
router.get('/venta/:id', asyncHandler(ctrl.detalleVenta));

module.exports = router;
