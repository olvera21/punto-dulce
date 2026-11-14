const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/solicitados.controller');

router.get('/', asyncHandler(ctrl.listar));
router.post('/', asyncHandler(ctrl.crear));
router.put('/:id', asyncHandler(ctrl.actualizar));
router.patch('/:id/surtir', asyncHandler(ctrl.marcarSurtido));
router.delete('/:id', asyncHandler(ctrl.eliminar));

module.exports = router;
