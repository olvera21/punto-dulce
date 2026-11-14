const { getPool } = require('../config/db');

const UMBRAL_PIEZAS_DEFAULT = 5;
const UMBRAL_GRAMOS_DEFAULT = 200;
const DIAS_POR_CADUCAR = 7;

// GET /api/notificaciones
// Junta en un solo lugar todo lo que le interesa saber al dueño de la tienda
// sin tener que entrar a cada pantalla: stock bajo/agotado (pieza y granel)
// y productos que caducan pronto. Pensado para pollear desde el Topbar.
async function listar(req, res) {
  const pool = await getPool();

  const { recordset: stockPiezas } = await pool.request().query(`
    SELECT id, nombre, 'pieza' AS tipo_venta, stock_piezas AS stock, stock_minimo AS umbral,
      CASE WHEN stock_piezas <= 0 THEN 'agotado' ELSE 'bajo' END AS tipo_alerta
    FROM productos
    WHERE activo = 1 AND tipo_venta = 'pieza'
      AND stock_piezas <= COALESCE(stock_minimo, ${UMBRAL_PIEZAS_DEFAULT})
  `);

  const { recordset: stockGranel } = await pool.request().query(`
    SELECT id, nombre, 'granel' AS tipo_venta, stock_gramos AS stock, stock_minimo_gramos AS umbral,
      CASE WHEN stock_gramos <= 0 THEN 'agotado' ELSE 'bajo' END AS tipo_alerta
    FROM productos
    WHERE activo = 1 AND tipo_venta = 'granel'
      AND stock_gramos <= COALESCE(stock_minimo_gramos, ${UMBRAL_GRAMOS_DEFAULT})
  `);

  const { recordset: porCaducar } = await pool.request().query(`
    SELECT id, nombre, fecha_caducidad,
      CASE WHEN fecha_caducidad < CAST(GETDATE() AS DATE) THEN 1 ELSE 0 END AS caducado
    FROM productos
    WHERE activo = 1 AND fecha_caducidad IS NOT NULL
      -- Incluye los que YA caducaron (antes no se avisaba de ellos) y los que caducan pronto.
      AND fecha_caducidad <= DATEADD(day, ${DIAS_POR_CADUCAR}, CAST(GETDATE() AS DATE))
    ORDER BY fecha_caducidad ASC
  `);

  const stockBajo = [...stockPiezas, ...stockGranel]
    .sort((a, b) => (a.tipo_alerta === 'agotado' ? 0 : 1) - (b.tipo_alerta === 'agotado' ? 0 : 1) || a.nombre.localeCompare(b.nombre));

  res.json({
    ok: true,
    data: {
      total: stockBajo.length + porCaducar.length,
      stock_bajo: stockBajo,
      por_caducar: porCaducar,
    },
  });
}

module.exports = { listar };
