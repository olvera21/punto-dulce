class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function notFound(req, res, next) {
  next(new ApiError(404, `Ruta no encontrada: ${req.method} ${req.originalUrl}`));
}

/**
 * Traduce errores conocidos (de multer, del parser JSON y de SQL Server) a
 * respuestas 4xx con un mensaje entendible, en vez de un 500 genérico.
 */
function traducirError(err) {
  if (err instanceof ApiError || (err.status && err.status < 500)) {
    return { status: err.status, message: err.message };
  }

  // Subida de imágenes (multer)
  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') return { status: 400, message: 'La imagen pesa demasiado (máximo 5 MB)' };
    return { status: 400, message: `Error al subir el archivo: ${err.message}` };
  }

  // JSON mal formado en el body
  if (err.type === 'entity.parse.failed') return { status: 400, message: 'El cuerpo de la petición no es JSON válido' };
  if (err.type === 'entity.too.large') return { status: 413, message: 'La petición es demasiado grande' };

  // Parámetros que el driver mssql no pudo convertir (ej. id = "abc")
  if (err.code === 'EPARAM') return { status: 400, message: 'Uno de los datos enviados no tiene un formato válido' };

  // Errores de SQL Server
  switch (err.number) {
    case 547: // FK o CHECK
      if (/FOREIGN KEY/i.test(err.message)) {
        return /DELETE/i.test(err.message)
          ? { status: 409, message: 'No se puede eliminar: hay otros registros que dependen de este' }
          : { status: 400, message: 'Uno de los registros relacionados (categoría, proveedor, producto, cliente…) no existe' };
      }
      return { status: 400, message: 'Uno de los valores enviados no es válido para este campo' };
    case 515: return { status: 400, message: 'Falta un dato obligatorio' };
    case 2627: case 2601: return { status: 409, message: 'Ya existe un registro con esos datos' };
    case 8152: case 2628: return { status: 400, message: 'Uno de los textos es demasiado largo' };
    case 8016: case 8023: return { status: 400, message: 'Uno de los datos enviados no tiene un formato válido' };
    default: break;
  }

  return { status: 500, message: err.message || 'Error interno del servidor' };
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const { status, message } = traducirError(err);
  if (status >= 500) {
    console.error('[ERROR]', err);
  }
  res.status(status).json({ ok: false, error: message });
}

module.exports = { ApiError, notFound, errorHandler };
