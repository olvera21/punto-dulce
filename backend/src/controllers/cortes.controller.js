const { sql, getPool } = require('../config/db');
const { parseFecha } = require('../utils/validate');

function rangoSemana() {
  // La semana del negocio va de sábado a viernes.
  const hoy = new Date();
  const dow = hoy.getDay(); // 0=dom..6=sáb
  const diasDesdeSabado = (dow + 1) % 7;
  const ini = new Date(hoy); ini.setDate(hoy.getDate() - diasDesdeSabado);
  const fin = new Date(ini); fin.setDate(ini.getDate() + 6);
  return { ini: toISODate(ini), fin: toISODate(fin) };
}
function toISODate(d) {
  // OJO: nunca usar d.toISOString() aquí — convierte a UTC y en México (UTC-6)
  // eso hace que "hoy" salte al día siguiente entre las 18:00 y la medianoche,
  // justo en las horas de más venta. Se arma la fecha con los getters LOCALES.
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Lee y valida ?desde=&hasta= (obligatorios). Si vienen al revés, los acomoda. */
function leerRango(query) {
  let desde = parseFecha(query.desde, 'la fecha inicial');
  let hasta = parseFecha(query.hasta, 'la fecha final');
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  return { desde, hasta };
}

// Filtro por rango de fechas (aprovecha el índice IX_ventas_fecha). Las fechas se mandan
// como texto (sql.VarChar) y SQL Server las convierte directo: NUNCA usar sql.Date con un
// string, el driver lo pasa por un Date de JS y con useUTC:false corre la fecha un día.
const RANGO_V = 'v.fecha >= CAST(@desde AS DATE) AND v.fecha < DATEADD(day, 1, CAST(@hasta AS DATE))';

async function getCorte(pool, desde, hasta) {
  // total_ventas y total_ganancia salen de la cabecera de la venta, que ya viene
  // neta de devoluciones: es la misma cifra que usan Dashboard, Ganancias e Historial.
  const totales = await pool.request()
    .input('desde', sql.VarChar(10), desde).input('hasta', sql.VarChar(10), hasta)
    .query(`
      SELECT
        COUNT(*) AS num_ventas,
        COALESCE(SUM(v.total),0) AS total_ventas,
        COALESCE(SUM(v.ganancia_total),0) AS total_ganancia,
        COALESCE(SUM(d.piezas),0) - COALESCE(SUM(dev.piezas),0) AS total_piezas,
        COALESCE(SUM(d.gramos),0) - COALESCE(SUM(dev.gramos),0) AS total_gramos
      FROM ventas v
      OUTER APPLY (SELECT SUM(cantidad) AS piezas, SUM(cantidad_gramos) AS gramos FROM detalle_ventas WHERE venta_id = v.id) d
      OUTER APPLY (SELECT SUM(cantidad_devuelta) AS piezas, SUM(cantidad_gramos_devuelta) AS gramos
                   FROM devoluciones_detalle WHERE venta_id = v.id) dev
      WHERE ${RANGO_V}
    `);

  // Devoluciones REGISTRADAS en el periodo (pueden ser de ventas de días anteriores).
  // Es informativo: ya están descontadas del total de la venta original.
  const devoluciones = await pool.request()
    .input('desde', sql.VarChar(10), desde).input('hasta', sql.VarChar(10), hasta)
    .query(`SELECT COALESCE(SUM(total_devuelto),0) AS total_devoluciones, COUNT(*) AS num_devoluciones
            FROM devoluciones
            WHERE fecha >= CAST(@desde AS DATE) AND fecha < DATEADD(day, 1, CAST(@hasta AS DATE))`);

  return { ...totales.recordset[0], ...devoluciones.recordset[0] };
}

// GET /api/cortes?desde=&hasta=  -> siempre regresa hoy/semana/mes; con fechas, también el rango
async function resumen(req, res) {
  const pool = await getPool();
  const hoy = toISODate(new Date());
  const { ini: semanaIni, fin: semanaFin } = rangoSemana();
  const mesIni = hoy.slice(0, 8) + '01';
  const mesFinDate = new Date(); mesFinDate.setMonth(mesFinDate.getMonth() + 1, 0);
  const mesFin = toISODate(mesFinDate);

  const rango = req.query.desde || req.query.hasta ? leerRango(req.query) : null;

  const [corteHoy, corteSemana, corteMes, corteRango] = await Promise.all([
    getCorte(pool, hoy, hoy),
    getCorte(pool, semanaIni, semanaFin),
    getCorte(pool, mesIni, mesFin),
    rango ? getCorte(pool, rango.desde, rango.hasta) : Promise.resolve(null),
  ]);

  res.json({
    ok: true,
    data: {
      hoy: { ...corteHoy, desde: hoy, hasta: hoy },
      semana: { ...corteSemana, desde: semanaIni, hasta: semanaFin },
      mes: { ...corteMes, desde: mesIni, hasta: mesFin },
      rango: corteRango ? { ...corteRango, desde: rango.desde, hasta: rango.hasta } : null,
    },
  });
}

// GET /api/cortes/ventas?desde=&hasta=
async function ventasDelRango(req, res) {
  const { desde, hasta } = leerRango(req.query);
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('desde', sql.VarChar(10), desde).input('hasta', sql.VarChar(10), hasta)
    .query(`
      SELECT v.id, v.total, v.fecha, v.ganancia_total AS ganancia_real,
             COALESCE(d.piezas,0) AS total_piezas,
             COALESCE(d.num_productos,0) AS num_productos
      FROM ventas v
      OUTER APPLY (SELECT SUM(cantidad) AS piezas, COUNT(DISTINCT producto_id) AS num_productos
                   FROM detalle_ventas WHERE venta_id = v.id) d
      WHERE ${RANGO_V}
      ORDER BY v.fecha DESC, v.id DESC
    `);
  res.json({ ok: true, data: recordset });
}

// GET /api/cortes/top-productos?desde=&hasta=   (neto de devoluciones)
async function topProductos(req, res) {
  const { desde, hasta } = leerRango(req.query);
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('desde', sql.VarChar(10), desde).input('hasta', sql.VarChar(10), hasta)
    .query(`
      SELECT TOP 10 p.id, p.nombre, c.nombre AS categoria,
             SUM(COALESCE(dv.cantidad,0) - COALESCE(dd.piezas,0)) AS piezas,
             SUM(COALESCE(dv.cantidad_gramos,0) - COALESCE(dd.gramos,0)) AS gramos,
             SUM(dv.subtotal - COALESCE(dd.subtotal,0)) AS ingresos,
             SUM(dv.ganancia - COALESCE(dd.ganancia,0)) AS ganancia
      FROM detalle_ventas dv
      JOIN productos p ON p.id = dv.producto_id
      JOIN ventas v ON v.id = dv.venta_id
      LEFT JOIN categorias c ON c.id = p.categoria_id
      OUTER APPLY (SELECT SUM(cantidad_devuelta) AS piezas, SUM(cantidad_gramos_devuelta) AS gramos,
                          SUM(subtotal_devuelto) AS subtotal, SUM(ganancia_devuelta) AS ganancia
                   FROM devoluciones_detalle WHERE detalle_venta_id = dv.id) dd
      WHERE ${RANGO_V}
      GROUP BY p.id, p.nombre, c.nombre
      HAVING SUM(dv.subtotal - COALESCE(dd.subtotal,0)) > 0
      ORDER BY piezas DESC, ingresos DESC
    `);
  res.json({ ok: true, data: recordset });
}

// GET /api/cortes/venta/:id  -> detalle de una venta (para el modal del corte)
async function detalleVenta(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`
      SELECT p.nombre, dv.cantidad, dv.cantidad_gramos, dv.precio_unitario, dv.costo_unitario, dv.subtotal, dv.ganancia, c.nombre AS categoria
      FROM detalle_ventas dv
      JOIN productos p ON p.id = dv.producto_id
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE dv.venta_id = @id
      ORDER BY p.nombre
    `);
  res.json({ ok: true, data: recordset });
}

module.exports = { resumen, ventasDelRango, topProductos, detalleVenta };
