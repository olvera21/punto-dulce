const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/productos.controller');

router.get('/', asyncHandler(ctrl.listar));
router.get('/:id', asyncHandler(ctrl.obtener));
router.post('/', asyncHandler(ctrl.crear));
router.put('/:id', asyncHandler(ctrl.actualizar));
router.patch('/:id/entrada', asyncHandler(ctrl.agregarEntrada));
router.delete('/:id', asyncHandler(ctrl.eliminar));

module.exports = router;
