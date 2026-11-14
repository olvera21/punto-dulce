const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/recompras.controller');

router.get('/', asyncHandler(ctrl.listar));
router.get('/form-data', asyncHandler(ctrl.formData));
router.get('/sugeridos', asyncHandler(ctrl.sugeridos));
router.get('/ultima', asyncHandler(ctrl.ultima));
router.get('/:id', asyncHandler(ctrl.obtenerDetalle));
router.post('/', asyncHandler(ctrl.crear));

module.exports = router;
