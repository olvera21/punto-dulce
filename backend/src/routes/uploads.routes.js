const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { upload } = require('../middlewares/upload');
const ctrl = require('../controllers/uploads.controller');

router.post('/imagen', upload.single('imagen'), asyncHandler(ctrl.subirImagen));

module.exports = router;
