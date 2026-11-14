const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/promociones.controller');

router.get('/', asyncHandler(ctrl.listar));
router.get('/productos-disponibles', asyncHandler(ctrl.productosDisponibles));
router.get('/:id', asyncHandler(ctrl.obtener));
router.post('/', asyncHandler(ctrl.crear));
router.put('/:id', asyncHandler(ctrl.actualizar));
router.patch('/:id/estado', asyncHandler(ctrl.cambiarEstado));
router.delete('/:id', asyncHandler(ctrl.eliminar));

module.exports = router;
