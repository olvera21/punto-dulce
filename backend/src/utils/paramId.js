const { ApiError } = require('../middlewares/errorHandler');

/**
 * Valida parámetros de ruta numéricos (:id, :ventaId). Si no son un entero
 * positivo responde 400 en vez de dejar que SQL Server falle con un 500.
 * Uso: router.param('id', paramId);
 */
function paramId(req, res, next, value, name) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return next(new ApiError(400, `El parámetro ${name} no es válido`));
  req.params[name] = n;
  next();
}

module.exports = paramId;
