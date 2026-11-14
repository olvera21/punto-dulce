/**
 * Envuelve un controlador async para que cualquier error caiga
 * automáticamente en el middleware de errores (evita try/catch repetido).
 */
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = asyncHandler;
