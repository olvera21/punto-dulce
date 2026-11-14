const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/ventas.controller');

router.get('/pos-data', asyncHandler(ctrl.posData));
router.get('/', asyncHandler(ctrl.listar));
router.get('/:id', asyncHandler(ctrl.obtener));
router.post('/', asyncHandler(ctrl.crear));

module.exports = router;
