const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/reinversion.controller');

router.get('/', asyncHandler(ctrl.resumen));

module.exports = router;
