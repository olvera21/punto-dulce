const { ApiError } = require('../middlewares/errorHandler');

const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** ID entero positivo (de la URL o del body). Lanza 400 si no lo es. */
function parseId(value, nombre = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(400, `El ${nombre} no es válido`);
  return n;
}

/** ID opcional: vacío/null -> null; si viene, debe ser entero positivo. */
function optionalId(value, nombre = 'id') {
  return isBlank(value) ? null : parseId(value, nombre);
}

/** Entero >= min. `opcional` permite vacío -> null. */
function parseInteger(value, nombre, { min = 0, opcional = false } = {}) {
  if (isBlank(value)) {
    if (opcional) return null;
    throw new ApiError(400, `Indica ${nombre}`);
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) {
    throw new ApiError(400, `${capital(nombre)} debe ser un número entero${min > 0 ? ` mayor o igual a ${min}` : ' sin decimales'}`);
  }
  return n;
}

/** Número (admite decimales) con mínimo; `mayorQue` lo hace estricto. */
function parseNumber(value, nombre, { min = 0, mayorQue = false, max, opcional = false } = {}) {
  if (isBlank(value)) {
    if (opcional) return null;
    throw new ApiError(400, `Indica ${nombre}`);
  }
  const n = Number(value);
  if (!Number.isFinite(n) || (mayorQue ? n <= min : n < min) || (max !== undefined && n > max)) {
    const regla = mayorQue ? `mayor a ${min}` : `de al menos ${min}`;
    throw new ApiError(400, `${capital(nombre)} debe ser un número ${regla}${max !== undefined ? ` y máximo ${max}` : ''}`);
  }
  return n;
}

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha 'YYYY-MM-DD' válida. `opcional` permite vacío -> null. */
function parseFecha(value, nombre = 'la fecha', { opcional = false } = {}) {
  if (isBlank(value)) {
    if (opcional) return null;
    throw new ApiError(400, `Indica ${nombre}`);
  }
  const s = String(value).slice(0, 10);
  if (!RE_FECHA.test(s)) throw new ApiError(400, `${capital(nombre)} debe tener formato AAAA-MM-DD`);
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    throw new ApiError(400, `${capital(nombre)} no es una fecha válida`);
  }
  return s;
}

/** Texto opcional recortado a `max` caracteres; vacío -> null. */
function optionalText(value, max) {
  if (isBlank(value)) return null;
  const s = String(value).trim();
  return max ? s.slice(0, max) : s;
}

/** Texto obligatorio. */
function requiredText(value, nombre, max) {
  if (isBlank(value)) throw new ApiError(400, `${capital(nombre)} es obligatorio`);
  const s = String(value).trim();
  if (max && s.length > max) throw new ApiError(400, `${capital(nombre)} no puede tener más de ${max} caracteres`);
  return s;
}

function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

module.exports = { isBlank, parseId, optionalId, parseInteger, parseNumber, parseFecha, optionalText, requiredText };
