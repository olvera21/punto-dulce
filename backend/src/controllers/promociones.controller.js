const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { withTransaction } = require('../utils/tx');
const { parseId, parseInteger, parseNumber, parseFecha, optionalText, requiredText } = require('../utils/validate');

async function listar(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request().query(`
    SELECT pr.*, STRING_AGG(p.nombre, ', ') AS productos_nombres, STRING_AGG(CAST(p.id AS NVARCHAR), ',') AS productos_ids
    FROM promociones pr
    LEFT JOIN promociones_productos pp ON pp.promocion_id = pr.id
    LEFT JOIN productos p ON pp.producto_id = p.id
    GROUP BY pr.id, pr.nombre, pr.descripcion, pr.tipo, pr.cantidad_minima, pr.cantidad_promo,
             pr.precio_promo, pr.descuento_pct, pr.mezcla_productos, pr.activa, pr.fecha_inicio, pr.fecha_fin, pr.notas, pr.created_at
    ORDER BY pr.created_at DESC
  `);
  res.json({ ok: true, data: recordset });
}

async function obtener(req, res) {
  const pool = await getPool();
  const promoRs = await pool.request().input('id', sql.Int, req.params.id).query('SELECT * FROM promociones WHERE id=@id');
  if (!promoRs.recordset[0]) throw new ApiError(404, 'Promoción no encontrada');
  const prodsRs = await pool.request().input('id', sql.Int, req.params.id)
    .query('SELECT producto_id, rol FROM promociones_productos WHERE promocion_id=@id');
  res.json({ ok: true, data: { ...promoRs.recordset[0], productos: prodsRs.recordset } });
}

// productos disponibles para asignar a una promo
async function productosDisponibles(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request().query(`
    SELECT p.id, p.nombre, p.precio_venta_pieza, c.nombre AS cat
    FROM productos p LEFT JOIN categorias c ON p.categoria_id = c.id
    WHERE p.activo = 1 AND p.tipo_venta = 'pieza' ORDER BY c.nombre, p.nombre
  `);
  res.json({ ok: true, data: recordset });
}

const TIPOS = ["cantidad", "combo", "descuento_pct", "precio_especial"];

/** Valida y normaliza una promoción según su tipo (mismas reglas al crear y al editar). */
function leerPromo(body) {
  const nombre = requiredText(body.nombre, "el nombre", 150);
  const tipo = body.tipo;
  if (!TIPOS.includes(tipo)) throw new ApiError(400, "Tipo de promoción inválido");
  const mezcla = !!body.mezcla_productos;
  if (mezcla && tipo !== "cantidad" && tipo !== "combo") {
    throw new ApiError(400, "Mezclar productos solo aplica para promociones de tipo cantidad o combo");
  }

  const p = {
    nombre, tipo, mezcla,
    descripcion: optionalText(body.descripcion),
    notas: optionalText(body.notas),
    cantidad_minima: parseInteger(body.cantidad_minima ?? 1, "la cantidad mínima", { min: 1 }),
    cantidad_promo: 1,
    precio_promo: 0,
    descuento_pct: 0,
    fecha_inicio: parseFecha(body.fecha_inicio, "la fecha de inicio", { opcional: true }),
    fecha_fin: parseFecha(body.fecha_fin, "la fecha de fin", { opcional: true }),
  };
  if (tipo === "cantidad" || tipo === "combo") {
    p.cantidad_promo = parseInteger(body.cantidad_promo, "las piezas de la promo", { min: 1 });
    p.precio_promo = parseNumber(body.precio_promo, "el precio de la promo", { min: 0, mayorQue: true });
  } else if (tipo === "precio_especial") {
    p.precio_promo = parseNumber(body.precio_promo, "el precio especial por pieza", { min: 0, mayorQue: true });
  } else {
    p.descuento_pct = parseNumber(body.descuento_pct, "el porcentaje de descuento", { min: 0, mayorQue: true, max: 100 });
  }
  if (p.fecha_inicio && p.fecha_fin && p.fecha_fin < p.fecha_inicio) {
    throw new ApiError(400, "La fecha de fin no puede ser anterior a la fecha de inicio");
  }

  const ids = Array.isArray(body.producto_ids) ? body.producto_ids : [];
  p.producto_ids = [...new Set(ids.map((id) => parseId(id, "producto")))];
  if (p.producto_ids.length === 0) throw new ApiError(400, "Selecciona al menos un producto");
  return p;
}

function inputsPromo(request, p) {
  return request
    .input("nombre", sql.NVarChar(150), p.nombre)
    .input("descripcion", sql.NVarChar(sql.MAX), p.descripcion)
    .input("tipo", sql.NVarChar(20), p.tipo)
    .input("cmin", sql.Int, p.cantidad_minima)
    .input("cpromo", sql.Int, p.cantidad_promo)
    .input("ppromo", sql.Decimal(10, 2), p.precio_promo)
    .input("dpct", sql.Decimal(5, 2), p.descuento_pct)
    .input("mezcla", sql.Bit, p.mezcla ? 1 : 0)
    .input("fi", sql.VarChar(10), p.fecha_inicio)
    .input("ff", sql.VarChar(10), p.fecha_fin)
    .input("notas", sql.NVarChar(sql.MAX), p.notas);
}

/** Inserta los productos de la promo, verificando que existan y se vendan por pieza. */
async function guardarProductos(tx, promoId, productoIds) {
  const ok = await new sql.Request(tx).query(
    `SELECT id FROM productos WHERE tipo_venta='pieza' AND id IN (${productoIds.join(",")})`);
  if (ok.recordset.length !== productoIds.length) {
    throw new ApiError(400, "Alguno de los productos seleccionados no existe o se vende a granel (las promociones son solo para productos por pieza)");
  }
  for (const pid of productoIds) {
    await new sql.Request(tx)
      .input("promocion_id", sql.Int, promoId)
      .input("producto_id", sql.Int, pid)
      .query("INSERT INTO promociones_productos (promocion_id,producto_id) VALUES (@promocion_id,@producto_id)");
  }
}

async function crear(req, res) {
  const p = leerPromo(req.body || {});
  const pool = await getPool();
  const promo = await withTransaction(pool, async (tx) => {
    const { recordset } = await inputsPromo(new sql.Request(tx), p)
      .query(`INSERT INTO promociones
              (nombre,descripcion,tipo,cantidad_minima,cantidad_promo,precio_promo,descuento_pct,mezcla_productos,fecha_inicio,fecha_fin,notas,activa)
              OUTPUT INSERTED.*
              VALUES (@nombre,@descripcion,@tipo,@cmin,@cpromo,@ppromo,@dpct,@mezcla,@fi,@ff,@notas,1)`);
    await guardarProductos(tx, recordset[0].id, p.producto_ids);
    return recordset[0];
  });
  res.status(201).json({ ok: true, data: promo });
}

async function actualizar(req, res) {
  const p = leerPromo(req.body || {});
  const pool = await getPool();
  const promo = await withTransaction(pool, async (tx) => {
    const { recordset } = await inputsPromo(new sql.Request(tx), p)
      .input("id", sql.Int, req.params.id)
      .query(`UPDATE promociones SET nombre=@nombre, descripcion=@descripcion, tipo=@tipo,
              cantidad_minima=@cmin, cantidad_promo=@cpromo, precio_promo=@ppromo, descuento_pct=@dpct,
              mezcla_productos=@mezcla, fecha_inicio=@fi, fecha_fin=@ff, notas=@notas
              OUTPUT INSERTED.* WHERE id=@id`);
    if (!recordset[0]) throw new ApiError(404, "Promoción no encontrada");

    await new sql.Request(tx).input("id", sql.Int, req.params.id)
      .query("DELETE FROM promociones_productos WHERE promocion_id=@id");
    await guardarProductos(tx, req.params.id, p.producto_ids);
    return recordset[0];
  });
  res.json({ ok: true, data: promo });
}

// PATCH /api/promociones/:id/estado  { activa: boolean }
async function cambiarEstado(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .input('activa', sql.Bit, req.body.activa ? 1 : 0)
    .query('UPDATE promociones SET activa=@activa OUTPUT INSERTED.* WHERE id=@id');
  if (!recordset[0]) throw new ApiError(404, 'Promoción no encontrada');
  res.json({ ok: true, data: recordset[0] });
}

async function eliminar(req, res) {
  const pool = await getPool();
  const result = await pool.request().input('id', sql.Int, req.params.id).query('DELETE FROM promociones WHERE id=@id');
  if (result.rowsAffected[0] === 0) throw new ApiError(404, 'Promoción no encontrada');
  res.json({ ok: true, message: 'Promoción eliminada' });
}

module.exports = { listar, obtener, productosDisponibles, crear, actualizar, cambiarEstado, eliminar };
