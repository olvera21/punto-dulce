const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { requiredText, optionalText, optionalId } = require('../utils/validate');

function leerProveedor(body = {}) {
  return {
    nombre: requiredText(body.nombre, 'el nombre', 150),
    telefono: optionalText(body.telefono, 20),
    contacto: optionalText(body.contacto, 100),
    notas: optionalText(body.notas),
    categoria_id: optionalId(body.categoria_id, 'id de categoría'),
    // false = no se suma en "Reinversión por proveedor" (ej. servicios, copias, consumo propio)
    incluir_en_reposicion: body.incluir_en_reposicion === undefined ? true : !!body.incluir_en_reposicion,
  };
}

async function listar(req, res) {
  const { buscar = '' } = req.query;
  const categoria_id = optionalId(req.query.categoria_id, 'id de categoría');
  const pool = await getPool();
  const request = pool.request();

  let where = 'WHERE 1=1';
  if (buscar) { where += ' AND p.nombre LIKE @buscar'; request.input('buscar', sql.NVarChar(160), `%${String(buscar).trim()}%`); }
  if (categoria_id) { where += ' AND p.categoria_id=@categoria_id'; request.input('categoria_id', sql.Int, categoria_id); }

  const { recordset } = await request.query(`
    SELECT p.*, c.nombre AS cat_nombre, c.color AS cat_color,
           (SELECT COUNT(*) FROM productos pr WHERE pr.proveedor_id = p.id AND pr.activo = 1) AS num_productos
    FROM proveedores p
    LEFT JOIN categorias c ON p.categoria_id = c.id
    ${where}
    ORDER BY p.nombre
  `);
  res.json({ ok: true, data: recordset });
}

async function obtener(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('SELECT * FROM proveedores WHERE id=@id');
  if (!recordset[0]) throw new ApiError(404, 'Proveedor no encontrado');
  res.json({ ok: true, data: recordset[0] });
}

async function crear(req, res) {
  const { nombre, telefono, contacto, notas, categoria_id, incluir_en_reposicion } = leerProveedor(req.body);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('nombre', sql.NVarChar(150), nombre)
    .input('telefono', sql.NVarChar(20), telefono)
    .input('contacto', sql.NVarChar(100), contacto)
    .input('notas', sql.NVarChar(sql.MAX), notas)
    .input('categoria_id', sql.Int, categoria_id)
    .input('incluir', sql.Bit, incluir_en_reposicion ? 1 : 0)
    .query(`INSERT INTO proveedores (nombre,telefono,contacto,notas,categoria_id,incluir_en_reposicion)
            OUTPUT INSERTED.*
            VALUES (@nombre,@telefono,@contacto,@notas,@categoria_id,@incluir)`);

  res.status(201).json({ ok: true, data: recordset[0] });
}

async function actualizar(req, res) {
  const { nombre, telefono, contacto, notas, categoria_id, incluir_en_reposicion } = leerProveedor(req.body);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .input('nombre', sql.NVarChar(150), nombre)
    .input('telefono', sql.NVarChar(20), telefono)
    .input('contacto', sql.NVarChar(100), contacto)
    .input('notas', sql.NVarChar(sql.MAX), notas)
    .input('categoria_id', sql.Int, categoria_id)
    .input('incluir', sql.Bit, incluir_en_reposicion ? 1 : 0)
    .query(`UPDATE proveedores SET nombre=@nombre, telefono=@telefono, contacto=@contacto,
            notas=@notas, categoria_id=@categoria_id, incluir_en_reposicion=@incluir
            OUTPUT INSERTED.* WHERE id=@id`);

  if (!recordset[0]) throw new ApiError(404, 'Proveedor no encontrado');
  res.json({ ok: true, data: recordset[0] });
}

async function eliminar(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('SELECT COUNT(*) AS n FROM productos WHERE proveedor_id=@id AND activo=1');

  if (recordset[0].n > 0) {
    throw new ApiError(409, 'No puedes eliminar un proveedor con productos activos asociados');
  }

  const result = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('DELETE FROM proveedores WHERE id=@id');

  if (result.rowsAffected[0] === 0) throw new ApiError(404, 'Proveedor no encontrado');
  res.json({ ok: true, message: 'Proveedor eliminado' });
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
