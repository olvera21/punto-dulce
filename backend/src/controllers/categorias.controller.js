const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { requiredText, isBlank } = require('../utils/validate');

function leerCategoria(body = {}) {
  const nombre = requiredText(body.nombre, 'el nombre', 100);
  const color = isBlank(body.color) ? '#6c757d' : String(body.color).trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new ApiError(400, 'El color debe tener formato #RRGGBB (ej. #e74c3c)');
  return { nombre, color };
}

// GET /api/categorias  -> lista con conteo de productos activos
async function listar(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request().query(`
    SELECT c.*, COUNT(p.id) AS num_productos,
           SUM(CASE WHEN (p.tipo_venta='pieza' AND p.stock_piezas <= 0) OR (p.tipo_venta='granel' AND p.stock_gramos <= 0) THEN 1 ELSE 0 END) AS agotados
    FROM categorias c
    LEFT JOIN productos p ON p.categoria_id = c.id AND p.activo = 1
    GROUP BY c.id, c.nombre, c.color, c.created_at
    ORDER BY c.nombre
  `);
  res.json({ ok: true, data: recordset });
}

// GET /api/categorias/:id
async function obtener(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('SELECT * FROM categorias WHERE id = @id');
  if (!recordset[0]) throw new ApiError(404, 'Categoría no encontrada');
  res.json({ ok: true, data: recordset[0] });
}

// POST /api/categorias
async function crear(req, res) {
  const { nombre, color } = leerCategoria(req.body);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('nombre', sql.NVarChar(100), nombre)
    .input('color', sql.NVarChar(7), color)
    .query(`INSERT INTO categorias (nombre, color) OUTPUT INSERTED.* VALUES (@nombre, @color)`);

  res.status(201).json({ ok: true, data: recordset[0] });
}

// PUT /api/categorias/:id
async function actualizar(req, res) {
  const { nombre, color } = leerCategoria(req.body);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .input('nombre', sql.NVarChar(100), nombre)
    .input('color', sql.NVarChar(7), color)
    .query(`UPDATE categorias SET nombre=@nombre, color=@color
            OUTPUT INSERTED.* WHERE id=@id`);

  if (!recordset[0]) throw new ApiError(404, 'Categoría no encontrada');
  res.json({ ok: true, data: recordset[0] });
}

// DELETE /api/categorias/:id  (bloquea si tiene productos activos)
async function eliminar(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('SELECT COUNT(*) AS n FROM productos WHERE categoria_id=@id AND activo=1');

  if (recordset[0].n > 0) {
    throw new ApiError(409, 'No puedes eliminar una categoría con productos activos');
  }

  const result = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('DELETE FROM categorias WHERE id=@id');

  if (result.rowsAffected[0] === 0) throw new ApiError(404, 'Categoría no encontrada');
  res.json({ ok: true, message: 'Categoría eliminada' });
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
