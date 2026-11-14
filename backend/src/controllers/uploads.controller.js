const { ApiError } = require('../middlewares/errorHandler');

// POST /api/uploads/imagen  (form-data, campo "imagen")
async function subirImagen(req, res) {
  if (!req.file) throw new ApiError(400, 'No se recibió ninguna imagen');
  res.status(201).json({ ok: true, data: { filename: req.file.filename, url: `/uploads/${req.file.filename}` } });
}

module.exports = { subirImagen };
