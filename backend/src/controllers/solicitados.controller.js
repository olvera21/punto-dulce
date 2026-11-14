const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { requiredText, optionalText, optionalId, parseInteger } = require('../utils/validate');

const PRIORIDADES = ['alta', 'media', 'baja'];
const ESTADOS = ['pendiente', 'surtido', 'cancelado'];

function leerSolicitud(body = {}) {
  const prioridad = body.prioridad || 'media';
  if (!PRIORIDADES.includes(prioridad)) throw new ApiError(400, 'La prioridad debe ser alta, media o baja');
  return {
    nombre: requiredText(body.nombre, 'el nombre', 150),
    descripcion: optionalText(body.descripcion),
    cantidad_estimada: parseInteger(body.cantidad_estimada ?? 1, 'la cantidad estimada', { min: 1 }),
    prioridad,
    categoria_id: optionalId(body.categoria_id, 'id de categoría'),
    proveedor_id: optionalId(body.proveedor_id, 'id de proveedor'),
    notas: optionalText(body.notas),
  };
}

async function listar(req, res) {
  const { estado } = req.query;
  const pool = await getPool();
  const request = pool.request();
  let where = '';
  if (estado && !ESTADOS.includes(estado)) throw new ApiError(400, 'Estado inválido');
  if (estado) { where = 'WHERE s.estado=@estado'; request.input('estado', sql.NVarChar(10), estado); }

  const { recordset } = await request.query(`
    SELECT s.*, c.nombre AS cat_nombre, p.nombre AS prov_nombre
    FROM productos_solicitados s
    LEFT JOIN categorias c ON s.categoria_id = c.id
    LEFT JOIN proveedores p ON s.proveedor_id = p.id
    ${where}
    ORDER BY CASE s.prioridad WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END, s.fecha_solicitud DESC
  `);

  const resumenRs = await pool.request().query('SELECT estado, COUNT(*) AS n FROM productos_solicitados GROUP BY estado');
  res.json({ ok: true, data: { items: recordset, resumen: resumenRs.recordset } });
}

async function crear(req, res) {
  const { nombre, descripcion, cantidad_estimada, prioridad, categoria_id, proveedor_id, notas } = leerSolicitud(req.body);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('nombre', sql.NVarChar(150), nombre)
    .input('descripcion', sql.NVarChar(sql.MAX), descripcion)
    .input('cantidad', sql.Int, cantidad_estimada)
    .input('prioridad', sql.NVarChar(10), prioridad)
    .input('categoria_id', sql.Int, categoria_id)
    .input('proveedor_id', sql.Int, proveedor_id)
    .input('notas', sql.NVarChar(sql.MAX), notas)
    .query(`INSERT INTO productos_solicitados (nombre,descripcion,cantidad_estimada,prioridad,categoria_id,proveedor_id,notas)
            OUTPUT INSERTED.*
            VALUES (@nombre,@descripcion,@cantidad,@prioridad,@categoria_id,@proveedor_id,@notas)`);

  res.status(201).json({ ok: true, data: recordset[0] });
}

async function actualizar(req, res) {
  const { nombre, descripcion, cantidad_estimada, prioridad, categoria_id, proveedor_id, notas } = leerSolicitud(req.body);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .input('nombre', sql.NVarChar(150), nombre)
    .input('descripcion', sql.NVarChar(sql.MAX), descripcion)
    .input('cantidad', sql.Int, cantidad_estimada)
    .input('prioridad', sql.NVarChar(10), prioridad)
    .input('categoria_id', sql.Int, categoria_id)
    .input('proveedor_id', sql.Int, proveedor_id)
    .input('notas', sql.NVarChar(sql.MAX), notas)
    .query(`UPDATE productos_solicitados SET nombre=@nombre, descripcion=@descripcion, cantidad_estimada=@cantidad,
            prioridad=@prioridad, categoria_id=@categoria_id, proveedor_id=@proveedor_id, notas=@notas
            OUTPUT INSERTED.* WHERE id=@id`);

  if (!recordset[0]) throw new ApiError(404, 'Solicitud no encontrada');
  res.json({ ok: true, data: recordset[0] });
}

// PATCH /api/solicitados/:id/surtir
async function marcarSurtido(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`UPDATE productos_solicitados SET estado='surtido', fecha_surtido=SYSDATETIME()
            OUTPUT INSERTED.* WHERE id=@id`);
  if (!recordset[0]) throw new ApiError(404, 'Solicitud no encontrada');
  res.json({ ok: true, data: recordset[0] });
}

async function eliminar(req, res) {
  const pool = await getPool();
  const result = await pool.request().input('id', sql.Int, req.params.id).query('DELETE FROM productos_solicitados WHERE id=@id');
  if (result.rowsAffected[0] === 0) throw new ApiError(404, 'Solicitud no encontrada');
  res.json({ ok: true, message: 'Solicitud eliminada' });
}

module.exports = { listar, crear, actualizar, marcarSurtido, eliminar };
