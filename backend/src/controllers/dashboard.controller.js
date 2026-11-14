const { sql, getPool } = require('../config/db');

// GET /api/dashboard
async function resumen(req, res) {
  const pool = await getPool();

  const ventasHoy = await pool.request().query(`
    SELECT COALESCE(SUM(total),0) AS total, COALESCE(SUM(ganancia_total),0) AS ganancia, COUNT(*) AS num
    FROM ventas WHERE fecha >= CAST(GETDATE() AS DATE) AND fecha < DATEADD(day, 1, CAST(GETDATE() AS DATE))
  `);

  const escalares = await pool.request().query(`
    SELECT
      (SELECT COUNT(*) FROM productos WHERE activo=1) AS total_productos,
      (SELECT COALESCE(SUM(
          CASE WHEN tipo_venta='pieza' THEN stock_piezas * precio_venta_pieza
               ELSE (stock_gramos/100.0) * precio_venta_granel_100g END
        ),0) FROM productos WHERE activo=1) AS valor_inv,
      (SELECT COALESCE(SUM(
          CASE WHEN tipo_venta='pieza' THEN
            stock_piezas * precio_venta_pieza - (stock_piezas * (precio_compra_paquete / NULLIF(piezas_por_paquete,0)))
          ELSE
            (stock_gramos/100.0) * precio_venta_granel_100g - (stock_gramos / NULLIF(gramaje_paquete,0)) * precio_compra_paquete
          END
        ),0) FROM productos WHERE activo=1 AND ((tipo_venta='pieza' AND piezas_por_paquete > 0) OR (tipo_venta='granel' AND gramaje_paquete > 0))) AS ganancia_potencial,
      (SELECT COUNT(*) FROM productos WHERE activo=1 AND (
          (tipo_venta='pieza'  AND stock_piezas <= COALESCE(stock_minimo, 5))
          OR (tipo_venta='granel' AND stock_gramos <= COALESCE(stock_minimo_gramos, 200))
        )) AS poco_stock,
      (SELECT COUNT(*) FROM productos WHERE activo=1 AND fecha_caducidad IS NOT NULL
          AND fecha_caducidad BETWEEN CAST(GETDATE() AS DATE) AND DATEADD(day,30,CAST(GETDATE() AS DATE))) AS por_caducar,
      (SELECT COUNT(*) FROM productos WHERE activo=1 AND fecha_caducidad IS NOT NULL
          AND fecha_caducidad < CAST(GETDATE() AS DATE)) AS caducados,
      (SELECT COALESCE(SUM(total),0) FROM ventas WHERE fecha >= DATEADD(day,-7,GETDATE())) AS ventas_semana
  `);

  const ultimasVentas = await pool.request().query(`
    SELECT TOP 5 v.id, v.total, v.ganancia_total, v.fecha, COUNT(dv.id) AS num_productos
    FROM ventas v LEFT JOIN detalle_ventas dv ON v.id = dv.venta_id
    GROUP BY v.id, v.total, v.ganancia_total, v.fecha
    ORDER BY v.fecha DESC
  `);

  // Más vendidos (histórico), netos de devoluciones; incluye granel en gramos.
  const topProductos = await pool.request().query(`
    SELECT TOP 5 p.nombre,
           SUM(COALESCE(dv.cantidad,0) - COALESCE(dd.piezas,0)) AS total_vendido,
           SUM(COALESCE(dv.cantidad_gramos,0) - COALESCE(dd.gramos,0)) AS total_vendido_gramos,
           SUM(dv.ganancia - COALESCE(dd.ganancia,0)) AS ganancia
    FROM detalle_ventas dv JOIN productos p ON dv.producto_id = p.id
    OUTER APPLY (SELECT SUM(cantidad_devuelta) AS piezas, SUM(cantidad_gramos_devuelta) AS gramos, SUM(ganancia_devuelta) AS ganancia
                 FROM devoluciones_detalle WHERE detalle_venta_id = dv.id) dd
    GROUP BY p.id, p.nombre
    ORDER BY total_vendido DESC, ganancia DESC
  `);

  res.json({
    ok: true,
    data: {
      ventas_hoy: ventasHoy.recordset[0],
      ...escalares.recordset[0],
      ultimas_ventas: ultimasVentas.recordset,
      top_productos: topProductos.recordset,
    },
  });
}

module.exports = { resumen };
