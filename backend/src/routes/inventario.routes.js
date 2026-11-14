const router = require('express').Router();
const paramId = require('../utils/paramId');

router.param('id', paramId);
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/inventario.controller');

router.get('/', asyncHandler(ctrl.listar));
router.patch('/:id', asyncHandler(ctrl.ajustar));

module.exports = router;
