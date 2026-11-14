const { getPool } = require('../config/db');
const { LINEAS_NETAS } = require('../services/reportes.sql');

// Costo y ganancia potencial del stock actual (pieza y granel).
const COSTO_STOCK = `CASE WHEN tipo_venta='pieza'
    THEN stock_piezas * (precio_compra_paquete / NULLIF(piezas_por_paquete,0))
    ELSE (stock_gramos / NULLIF(gramaje_paquete,0)) * precio_compra_paquete END`;
const VENTA_STOCK = `CASE WHEN tipo_venta='pieza'
    THEN stock_piezas * precio_venta_pieza
    ELSE (stock_gramos / 100.0) * precio_venta_granel_100g END`;

// GET /api/ganancias -> todo el dashboard de ganancias en un solo request
async function resumen(req, res) {
  const pool = await getPool();

  // ventas.total / ganancia_total ya vienen netos de devoluciones.
  const escalares = await pool.request().query(`
    DECLARE @hoy DATE = CAST(GETDATE() AS DATE);
    DECLARE @mes DATE = DATEFROMPARTS(YEAR(@hoy), MONTH(@hoy), 1);
    SELECT
      (SELECT COALESCE(SUM(ganancia_total),0) FROM ventas WHERE fecha >= @hoy AND fecha < DATEADD(day,1,@hoy)) AS gan_hoy,
      (SELECT COALESCE(SUM(total),0)          FROM ventas WHERE fecha >= @hoy AND fecha < DATEADD(day,1,@hoy)) AS ventas_hoy,
      (SELECT COALESCE(SUM(ganancia_total),0) FROM ventas WHERE fecha >= DATEADD(day,-7,GETDATE())) AS gan_semana,
      (SELECT COALESCE(SUM(ganancia_total),0) FROM ventas WHERE fecha >= @mes) AS gan_mes,
      (SELECT COALESCE(SUM(total),0)          FROM ventas WHERE fecha >= @mes) AS ventas_mes,
      (SELECT COALESCE(SUM(ganancia_total),0) FROM ventas) AS gan_total,
      (SELECT COALESCE(SUM(total),0)          FROM ventas) AS ventas_total,
      (SELECT MIN(fecha) FROM ventas) AS primera_venta,
      (SELECT COALESCE(SUM((${VENTA_STOCK}) - (${COSTO_STOCK})),0) FROM productos WHERE activo=1) AS gan_potencial,
      (SELECT COALESCE(SUM(${COSTO_STOCK}),0) FROM productos WHERE activo=1) AS inversion_inventario
  `);
  const s = escalares.recordset[0];

  // Antes se unía proveedores x productos x detalle_ventas en un solo JOIN y la inversión
  // en stock se sumaba una vez por cada venta del producto (salía ~26 veces más alta).
  // Ahora ventas e inversión se agregan por separado.
  const porProveedor = await pool.request().query(`
    SELECT pv.nombre AS proveedor,
           COALESCE(vt.costo_vendido,0)       AS costo_vendido,
           COALESCE(vt.ganancia_realizada,0)  AS ganancia_realizada,
           COALESCE(vt.ventas_realizadas,0)   AS ventas_realizadas,
           COALESCE(inv.inversion_stock,0)    AS inversion_stock
    FROM proveedores pv
    LEFT JOIN (
      SELECT p.proveedor_id,
             SUM(ln.subtotal - ln.ganancia) AS costo_vendido,
             SUM(ln.ganancia)               AS ganancia_realizada,
             SUM(ln.subtotal)               AS ventas_realizadas
      FROM (${LINEAS_NETAS}) ln JOIN productos p ON p.id = ln.producto_id
      GROUP BY p.proveedor_id
    ) vt ON vt.proveedor_id = pv.id
    LEFT JOIN (
      SELECT proveedor_id, SUM(${COSTO_STOCK}) AS inversion_stock
      FROM productos WHERE activo=1 GROUP BY proveedor_id
    ) inv ON inv.proveedor_id = pv.id
    ORDER BY inversion_stock DESC, pv.nombre
  `);

  const topGanancia = await pool.request().query(`
    SELECT TOP 15 p.nombre, pv.nombre AS proveedor,
           SUM(ln.piezas)                 AS piezas_vendidas,
           SUM(ln.gramos)                 AS gramos_vendidos,
           SUM(ln.subtotal)               AS ingresos,
           SUM(ln.ganancia)               AS ganancia,
           SUM(ln.subtotal - ln.ganancia) AS costo_total_prov,
           MAX(v.fecha)                   AS ultima_venta
    FROM (${LINEAS_NETAS}) ln
    JOIN productos p ON p.id = ln.producto_id
    JOIN ventas v ON v.id = ln.venta_id
    LEFT JOIN proveedores pv ON pv.id = p.proveedor_id
    WHERE p.activo=1
    GROUP BY p.id, p.nombre, pv.nombre
    HAVING SUM(ln.ganancia) > 0
    ORDER BY ganancia DESC
  `);

  const porCategoria = await pool.request().query(`
    SELECT c.nombre, c.color,
           COALESCE(SUM(ln.ganancia),0) AS ganancia,
           COALESCE(SUM(ln.subtotal),0) AS ventas,
           COALESCE(SUM(ln.piezas),0)   AS piezas
    FROM categorias c
    LEFT JOIN productos p ON p.categoria_id = c.id
    LEFT JOIN (${LINEAS_NETAS}) ln ON ln.producto_id = p.id
    GROUP BY c.id, c.nombre, c.color
    ORDER BY ganancia DESC
  `);

  const gananciaDiaria = await pool.request().query(`
    SELECT CAST(fecha AS DATE) AS dia,
           SUM(total) AS ventas,
           SUM(ganancia_total) AS ganancia,
           SUM(total) - SUM(ganancia_total) AS costo_proveedor
    FROM ventas
    WHERE fecha >= DATEADD(day,-30,CAST(GETDATE() AS DATE))
    GROUP BY CAST(fecha AS DATE)
    ORDER BY dia
  `);

  const diasOperando = s.primera_venta
    ? Math.max(1, Math.ceil((Date.now() - new Date(s.primera_venta).getTime()) / 86400000))
    : 1;

  res.json({
    ok: true,
    data: {
      resumen: { ...s, costo_total: s.ventas_total - s.gan_total, dias_operando: diasOperando },
      por_proveedor: porProveedor.recordset,
      top_ganancia: topGanancia.recordset,
      por_categoria: porCategoria.recordset,
      ganancia_diaria: gananciaDiaria.recordset,
    },
  });
}

module.exports = { resumen };
