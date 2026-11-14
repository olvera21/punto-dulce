const { getPool } = require('../config/db');

// GET /api/lista-compras -> productos activos ordenados por stock ascendente + categorías
async function listar(req, res) {
  const pool = await getPool();
  const productos = await pool.request().query(`
    SELECT p.id, p.nombre, p.stock_piezas, p.piezas_por_paquete, p.stock_minimo, p.categoria_id, p.proveedor_id,
           p.precio_compra_paquete, c.nombre AS cat_nombre, c.color AS cat_color,
           pv.nombre AS prov_nombre
    FROM productos p
    LEFT JOIN categorias  c  ON p.categoria_id = c.id
    LEFT JOIN proveedores pv ON p.proveedor_id  = pv.id
    WHERE p.activo=1 AND p.tipo_venta='pieza'
    ORDER BY p.stock_piezas ASC, c.nombre, p.nombre
  `);
  const categorias = await pool.request().query('SELECT * FROM categorias ORDER BY nombre');
  res.json({ ok: true, data: { productos: productos.recordset, categorias: categorias.recordset } });
}

module.exports = { listar };
