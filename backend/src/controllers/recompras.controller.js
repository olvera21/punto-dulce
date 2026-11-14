const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { withTransaction } = require('../utils/tx');
const { round2 } = require('../services/pricing.service');
const { parseId, optionalId, parseInteger, parseNumber, optionalText } = require('../utils/validate');

async function listar(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request().query(`
    SELECT r.*, p.nombre AS prov_nombre, COUNT(rd.id) AS num_productos
    FROM recompras r
    LEFT JOIN proveedores p ON r.proveedor_id = p.id
    LEFT JOIN recompras_detalle rd ON rd.recompra_id = r.id
    GROUP BY r.id, r.proveedor_id, r.total_invertido, r.notas, r.fecha, p.nombre
    ORDER BY r.fecha DESC
  `);

  const totalInvertidoRs = await pool.request().query('SELECT COALESCE(SUM(total_invertido),0) AS t FROM recompras');
  const totalRecomprasRs = await pool.request().query('SELECT COUNT(*) AS n FROM recompras');
  const mesActualRs = await pool.request().query(`
    SELECT COALESCE(SUM(total_invertido),0) AS t FROM recompras WHERE fecha >= DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
  `);

  res.json({
    ok: true,
    data: {
      recompras: recordset,
      resumen: {
        total_invertido: totalInvertidoRs.recordset[0].t,
        total_recompras: totalRecomprasRs.recordset[0].n,
        mes_actual: mesActualRs.recordset[0].t,
      },
    },
  });
}

async function obtenerDetalle(req, res) {
  const pool = await getPool();
  const recompraRs = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`SELECT r.*, p.nombre AS prov_nombre FROM recompras r
            LEFT JOIN proveedores p ON r.proveedor_id = p.id WHERE r.id=@id`);
  if (!recompraRs.recordset[0]) throw new ApiError(404, 'Recompra no encontrada');

  const detalleRs = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`SELECT rd.*, pr.nombre AS prod_nombre
            FROM recompras_detalle rd JOIN productos pr ON rd.producto_id = pr.id
            WHERE rd.recompra_id=@id`);

  res.json({ ok: true, data: { ...recompraRs.recordset[0], detalle: detalleRs.recordset } });
}

// datos para el formulario: productos + proveedores
async function formData(req, res) {
  const pool = await getPool();
  const productos = await pool.request().query(`
    SELECT id, nombre, tipo_venta, precio_compra_paquete, piezas_por_paquete, stock_piezas, gramaje_paquete, stock_gramos
    FROM productos WHERE activo=1 ORDER BY nombre
  `);
  const proveedores = await pool.request().query('SELECT * FROM proveedores ORDER BY nombre');
  res.json({ ok: true, data: { productos: productos.recordset, proveedores: proveedores.recordset } });
}

const UMBRAL_PIEZAS_DEFAULT = 5;
const UMBRAL_GRAMOS_DEFAULT = 200;

/**
 * Cuántos paquetes conviene comprar de un producto.
 * Meta de stock = lo mayor entre: el doble de su umbral de alerta, lo que se vendió
 * en los últimos 7 días y un paquete completo. Se sugiere lo que falta para llegar
 * a la meta, redondeado hacia arriba a paquetes completos.
 */
function sugerirPaquetes(p) {
  const esGranel = p.tipo_venta === 'granel';
  const unidad = Number(esGranel ? p.gramaje_paquete : p.piezas_por_paquete) || 1;
  const stock = Number(esGranel ? p.stock_gramos : p.stock_piezas);
  const umbral = Number(esGranel
    ? (p.stock_minimo_gramos ?? UMBRAL_GRAMOS_DEFAULT)
    : (p.stock_minimo ?? UMBRAL_PIEZAS_DEFAULT));
  const vendido7 = Number(esGranel ? p.vendido_7d_gramos : p.vendido_7d);
  const meta = Math.max(umbral * 2, vendido7, unidad);
  const faltante = meta - stock;
  return {
    stock, umbral, vendido_7d: vendido7, unidad,
    bajo: stock <= umbral,
    paquetes_sugeridos: faltante > 0 ? Math.max(1, Math.ceil(faltante / unidad)) : 0,
  };
}

// GET /api/recompras/sugeridos?proveedor_id=&categoria_id=&todos=1
// Productos a resurtir de un proveedor y/o categoría, con los paquetes sugeridos.
// Por defecto solo los que están en stock bajo o agotados; con todos=1, todo el surtido.
async function sugeridos(req, res) {
  const proveedorId = optionalId(req.query.proveedor_id, 'id de proveedor');
  const categoriaId = optionalId(req.query.categoria_id, 'id de categoría');
  const todos = req.query.todos === '1' || req.query.todos === 'true';
  if (!proveedorId && !categoriaId && todos) throw new ApiError(400, 'Elige un proveedor o una categoría para ver todo su surtido');

  const pool = await getPool();
  const request = pool.request();
  let where = 'WHERE p.activo = 1';
  if (proveedorId) { where += ' AND p.proveedor_id = @proveedor_id'; request.input('proveedor_id', sql.Int, proveedorId); }
  if (categoriaId) { where += ' AND p.categoria_id = @categoria_id'; request.input('categoria_id', sql.Int, categoriaId); }
  if (!todos) {
    where += ` AND ((p.tipo_venta='pieza' AND p.stock_piezas <= COALESCE(p.stock_minimo, ${UMBRAL_PIEZAS_DEFAULT}))
                 OR (p.tipo_venta='granel' AND p.stock_gramos <= COALESCE(p.stock_minimo_gramos, ${UMBRAL_GRAMOS_DEFAULT})))`;
  }

  const { recordset } = await request.query(`
    SELECT p.id, p.nombre, p.tipo_venta, p.stock_piezas, p.stock_gramos, p.piezas_por_paquete, p.gramaje_paquete,
           p.precio_compra_paquete, p.stock_minimo, p.stock_minimo_gramos, p.proveedor_id, p.categoria_id,
           c.nombre AS cat_nombre, pv.nombre AS prov_nombre,
           COALESCE(v7.piezas,0) AS vendido_7d, COALESCE(v7.gramos,0) AS vendido_7d_gramos
    FROM productos p
    LEFT JOIN categorias c ON c.id = p.categoria_id
    LEFT JOIN proveedores pv ON pv.id = p.proveedor_id
    OUTER APPLY (
      SELECT SUM(dv.cantidad) AS piezas, SUM(dv.cantidad_gramos) AS gramos
      FROM detalle_ventas dv JOIN ventas v ON v.id = dv.venta_id
      WHERE dv.producto_id = p.id AND v.fecha >= DATEADD(day, -7, CAST(GETDATE() AS DATE))
    ) v7
    ${where}
    ORDER BY p.nombre
  `);

  const items = recordset
    .map((p) => ({ ...p, ...sugerirPaquetes(p) }))
    // Primero lo agotado, luego lo bajo, luego lo demás
    .sort((a, b) => (a.stock <= 0 ? 0 : a.bajo ? 1 : 2) - (b.stock <= 0 ? 0 : b.bajo ? 1 : 2) || a.nombre.localeCompare(b.nombre));

  res.json({ ok: true, data: items });
}

// GET /api/recompras/ultima?proveedor_id=   -> la recompra más reciente (de ese proveedor) para repetirla
async function ultima(req, res) {
  const proveedorId = optionalId(req.query.proveedor_id, 'id de proveedor');
  const pool = await getPool();
  const request = pool.request();
  if (proveedorId) request.input('proveedor_id', sql.Int, proveedorId);
  const { recordset: cab } = await request.query(`
    SELECT TOP 1 r.*, pv.nombre AS prov_nombre FROM recompras r
    LEFT JOIN proveedores pv ON pv.id = r.proveedor_id
    ${proveedorId ? 'WHERE r.proveedor_id = @proveedor_id' : ''}
    ORDER BY r.fecha DESC, r.id DESC
  `);
  if (!cab[0]) return res.json({ ok: true, data: null });

  const { recordset: detalle } = await pool.request()
    .input('id', sql.Int, cab[0].id)
    .query(`SELECT rd.producto_id, rd.paquetes, rd.precio_compra_paquete AS precio_anterior,
                   p.nombre, p.tipo_venta, p.stock_piezas, p.stock_gramos, p.piezas_por_paquete, p.gramaje_paquete,
                   p.precio_compra_paquete
            FROM recompras_detalle rd JOIN productos p ON p.id = rd.producto_id
            WHERE rd.recompra_id = @id AND p.activo = 1
            ORDER BY p.nombre`);
  res.json({ ok: true, data: { ...cab[0], detalle } });
}

// POST /api/recompras { proveedor_id, notas, items: [{ producto_id, paquetes, precio_compra_paquete }] }
// Pieza: suma paquetes x piezas_por_paquete. Granel: suma paquetes x gramaje_paquete.
async function crear(req, res) {
  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) throw new ApiError(400, "Agrega al menos un producto");
  const proveedorId = optionalId(req.body?.proveedor_id, "id de proveedor");
  const notas = optionalText(req.body?.notas);

  // Validación de cada renglón antes de tocar la base
  const pedidos = items.map((item, i) => ({
    producto_id: parseId(item?.producto_id, `producto del renglón ${i + 1}`),
    paquetes: parseInteger(item?.paquetes, `los paquetes del renglón ${i + 1}`, { min: 1 }),
    precio_compra_paquete: round2(parseNumber(item?.precio_compra_paquete, `el precio de compra del renglón ${i + 1}`, { min: 0, mayorQue: true })),
  }));

  const pool = await getPool();
  const recompra = await withTransaction(pool, async (tx) => {
    if (proveedorId) {
      const pv = await new sql.Request(tx).input("id", sql.Int, proveedorId).query("SELECT id FROM proveedores WHERE id=@id");
      if (!pv.recordset[0]) throw new ApiError(404, "El proveedor seleccionado no existe");
    }

    let totalInvertido = 0;
    const detalles = [];
    for (const item of pedidos) {
      const prodRs = await new sql.Request(tx)
        .input("id", sql.Int, item.producto_id)
        .query("SELECT id, nombre, tipo_venta, piezas_por_paquete, gramaje_paquete FROM productos WITH (UPDLOCK, ROWLOCK) WHERE id=@id AND activo=1");
      const prod = prodRs.recordset[0];
      if (!prod) throw new ApiError(400, `El producto ${item.producto_id} no existe o está dado de baja`);

      const esGranel = prod.tipo_venta === "granel";
      const piezasAgregadas = esGranel ? null : item.paquetes * Number(prod.piezas_por_paquete);
      const gramosAgregados = esGranel ? round2(item.paquetes * Number(prod.gramaje_paquete)) : null;
      totalInvertido = round2(totalInvertido + item.paquetes * item.precio_compra_paquete);
      detalles.push({ ...item, esGranel, piezasAgregadas, gramosAgregados });
    }

    const recompraRs = await new sql.Request(tx)
      .input("proveedor_id", sql.Int, proveedorId)
      .input("total_invertido", sql.Decimal(10, 2), totalInvertido)
      .input("notas", sql.NVarChar(sql.MAX), notas)
      .query(`INSERT INTO recompras (proveedor_id,total_invertido,notas)
              OUTPUT INSERTED.* VALUES (@proveedor_id,@total_invertido,@notas)`);
    const nueva = recompraRs.recordset[0];

    for (const d of detalles) {
      await new sql.Request(tx)
        .input("recompra_id", sql.Int, nueva.id)
        .input("producto_id", sql.Int, d.producto_id)
        .input("paquetes", sql.Int, d.paquetes)
        .input("precio_c", sql.Decimal(10, 2), d.precio_compra_paquete)
        .input("piezas_ag", sql.Int, d.piezasAgregadas)
        .input("gramos_ag", sql.Decimal(10, 2), d.gramosAgregados)
        .query(`INSERT INTO recompras_detalle (recompra_id,producto_id,paquetes,precio_compra_paquete,piezas_agregadas,gramos_agregados)
                VALUES (@recompra_id,@producto_id,@paquetes,@precio_c,@piezas_ag,@gramos_ag)`);

      await new sql.Request(tx)
        .input("id", sql.Int, d.producto_id)
        .input("piezas", sql.Int, d.piezasAgregadas ?? 0)
        .input("gramos", sql.Decimal(10, 2), d.gramosAgregados ?? 0)
        .input("precio_c", sql.Decimal(10, 2), d.precio_compra_paquete)
        .query("UPDATE productos SET stock_piezas = stock_piezas + @piezas, stock_gramos = stock_gramos + @gramos, precio_compra_paquete=@precio_c WHERE id=@id");

      await new sql.Request(tx)
        .input("producto_id", sql.Int, d.producto_id)
        .input("paquetes", sql.Int, d.paquetes)
        .input("precio_c", sql.Decimal(10, 2), d.precio_compra_paquete)
        .input("piezas_ag", sql.Int, d.piezasAgregadas)
        .input("gramos_ag", sql.Decimal(10, 2), d.gramosAgregados)
        .input("notas", sql.NVarChar(255), "Recompra a proveedor")
        .query(`INSERT INTO entradas (producto_id,paquetes_comprados,precio_compra_paquete,piezas_agregadas,gramos_agregados,notas)
                VALUES (@producto_id,@paquetes,@precio_c,@piezas_ag,@gramos_ag,@notas)`);
    }
    return nueva;
  });

  res.status(201).json({ ok: true, data: recompra });
}

module.exports = { listar, obtenerDetalle, formData, sugeridos, ultima, crear };
