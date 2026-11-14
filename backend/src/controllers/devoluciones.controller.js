const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { round2 } = require('../services/pricing.service');
const { withTransaction } = require('../utils/tx');
const { parseId, parseInteger, parseNumber, optionalText, isBlank } = require('../utils/validate');

// Lo ya devuelto por cada línea de venta (piezas, gramos, dinero y ganancia).
const SQL_LINEAS_CON_DEVUELTO = `
  SELECT dv.id, dv.venta_id, dv.producto_id, dv.cantidad, dv.cantidad_gramos, dv.precio_unitario,
         dv.costo_unitario, dv.subtotal, dv.ganancia, p.nombre AS prod_nombre,
         CASE WHEN dv.cantidad_gramos IS NOT NULL THEN 'granel' ELSE 'pieza' END AS tipo_venta,
         COALESCE(dd.devuelto,0)           AS ya_devuelto,
         COALESCE(dd.devuelto_gramos,0)    AS ya_devuelto_gramos,
         COALESCE(dd.subtotal_devuelto,0)  AS subtotal_devuelto,
         COALESCE(dd.ganancia_devuelta,0)  AS ganancia_devuelta
  FROM detalle_ventas dv
  JOIN productos p ON p.id = dv.producto_id
  OUTER APPLY (
    SELECT SUM(cantidad_devuelta) AS devuelto, SUM(cantidad_gramos_devuelta) AS devuelto_gramos,
           SUM(subtotal_devuelto) AS subtotal_devuelto, SUM(ganancia_devuelta) AS ganancia_devuelta
    FROM devoluciones_detalle WHERE detalle_venta_id = dv.id
  ) dd
`;

// GET /api/devoluciones/venta/:ventaId  -> venta + líneas devolvibles (aún no devueltas por completo)
async function buscarVenta(req, res) {
  const pool = await getPool();
  const ventaRs = await pool.request()
    .input('id', sql.Int, req.params.ventaId)
    .query(`SELECT v.id, v.total, v.ganancia_total, v.fecha, v.ganancia_total AS ganancia_real
            FROM ventas v WHERE v.id=@id`);
  if (!ventaRs.recordset[0]) throw new ApiError(404, 'Venta no encontrada');

  const detalleRs = await pool.request()
    .input('id', sql.Int, req.params.ventaId)
    .query(`${SQL_LINEAS_CON_DEVUELTO} WHERE dv.venta_id = @id ORDER BY dv.id`);

  const lineas = detalleRs.recordset
    .map((l) => ({
      ...l,
      disponible: l.tipo_venta === 'granel'
        ? round2(Number(l.cantidad_gramos) - Number(l.ya_devuelto_gramos))
        : Number(l.cantidad) - Number(l.ya_devuelto),
    }))
    .filter((l) => l.disponible > 0);

  res.json({ ok: true, data: { venta: ventaRs.recordset[0], lineas } });
}

// GET /api/devoluciones -> historial
async function listar(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request().query(`
    SELECT d.*, v.fecha AS fecha_venta_original
    FROM devoluciones d
    JOIN ventas v ON v.id = d.venta_id
    ORDER BY d.fecha DESC
  `);
  res.json({ ok: true, data: recordset });
}

// POST /api/devoluciones
// { venta_id, motivo, items: [{ detalle_venta_id, cantidad }] }   (pieza)
// { venta_id, motivo, items: [{ detalle_venta_id, gramos }] }     (granel)
async function crear(req, res) {
  const { items } = req.body || {};
  const ventaId = parseId(req.body?.venta_id, 'número de venta');
  const motivo = optionalText(req.body?.motivo, 200) || 'Sin especificar';
  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(400, 'Selecciona al menos un producto a devolver');
  }

  // Combina renglones repetidos de la misma línea de venta
  const solicitados = new Map();
  for (const item of items) {
    const detId = parseId(item?.detalle_venta_id, 'renglón de la venta');
    const acc = solicitados.get(detId) || { cantidad: 0, gramos: 0 };
    if (!isBlank(item.cantidad)) acc.cantidad += parseInteger(item.cantidad, 'la cantidad a devolver', { min: 0 });
    if (!isBlank(item.gramos)) acc.gramos = round2(acc.gramos + parseNumber(item.gramos, 'los gramos a devolver', { min: 0 }));
    solicitados.set(detId, acc);
  }

  const pool = await getPool();
  const resultado = await withTransaction(pool, async (tx) => {
    // Bloquea la venta: dos devoluciones simultáneas de la misma venta se hacen una tras otra,
    // así nunca se devuelve dos veces la misma pieza.
    const ventaRs = await new sql.Request(tx)
      .input('id', sql.Int, ventaId)
      .query('SELECT id FROM ventas WITH (UPDLOCK, ROWLOCK) WHERE id=@id');
    if (!ventaRs.recordset[0]) throw new ApiError(404, 'Venta no encontrada');

    const lineasRs = await new sql.Request(tx)
      .input('venta_id', sql.Int, ventaId)
      .query(`${SQL_LINEAS_CON_DEVUELTO} WHERE dv.venta_id = @venta_id`);
    const lineas = new Map(lineasRs.recordset.map((l) => [l.id, l]));

    let totalDev = 0;
    let ganDev = 0;
    const movimientos = [];

    for (const [detId, pedido] of solicitados) {
      const det = lineas.get(detId);
      if (!det) throw new ApiError(400, `El renglón ${detId} no pertenece a la venta #${ventaId}`);

      const esGranel = det.cantidad_gramos != null;
      const vendido = esGranel ? Number(det.cantidad_gramos) : Number(det.cantidad);
      const yaDevuelto = esGranel ? Number(det.ya_devuelto_gramos) : Number(det.ya_devuelto);
      const disponible = round2(vendido - yaDevuelto);
      const pedidoCant = esGranel ? pedido.gramos : pedido.cantidad;
      if (!pedidoCant || pedidoCant <= 0) continue;

      if (pedidoCant > disponible) {
        const u = esGranel ? 'g' : ' pzas';
        throw new ApiError(400, `${det.prod_nombre}: solo quedan ${disponible}${u} por devolver (pediste ${pedidoCant}${u})`);
      }

      // Si se devuelve todo lo que quedaba, se usa el resto exacto del subtotal/ganancia
      // para que no queden centavos sueltos por redondeo.
      const restoSubtotal = round2(Number(det.subtotal) - Number(det.subtotal_devuelto));
      const restoGanancia = round2(Number(det.ganancia) - Number(det.ganancia_devuelta));
      const esTodoLoQueQueda = pedidoCant === disponible;
      const subDev = esTodoLoQueQueda ? restoSubtotal : round2((Number(det.subtotal) / vendido) * pedidoCant);
      const ganDevLinea = esTodoLoQueQueda ? restoGanancia : round2((Number(det.ganancia) / vendido) * pedidoCant);

      totalDev = round2(totalDev + subDev);
      ganDev = round2(ganDev + ganDevLinea);
      movimientos.push({ det, esGranel, cant: pedidoCant, subDev, ganDevLinea });
    }

    if (movimientos.length === 0) throw new ApiError(400, 'Indica cuántas piezas o gramos devolver');

    for (const m of movimientos) {
      await new sql.Request(tx)
        .input('venta_id', sql.Int, ventaId)
        .input('detalle_venta_id', sql.Int, m.det.id)
        .input('producto_id', sql.Int, m.det.producto_id)
        .input('cantidad_devuelta', sql.Int, m.esGranel ? null : m.cant)
        .input('cantidad_gramos_devuelta', sql.Decimal(10, 2), m.esGranel ? m.cant : null)
        .input('precio_unitario', sql.Decimal(10, 2), m.det.precio_unitario)
        .input('subtotal_devuelto', sql.Decimal(10, 2), m.subDev)
        .input('ganancia_devuelta', sql.Decimal(10, 2), m.ganDevLinea)
        .input('motivo', sql.NVarChar(200), motivo)
        .query(`INSERT INTO devoluciones_detalle
                (venta_id, detalle_venta_id, producto_id, cantidad_devuelta, cantidad_gramos_devuelta,
                 precio_unitario, subtotal_devuelto, ganancia_devuelta, motivo)
                VALUES (@venta_id,@detalle_venta_id,@producto_id,@cantidad_devuelta,@cantidad_gramos_devuelta,
                        @precio_unitario,@subtotal_devuelto,@ganancia_devuelta,@motivo)`);

      await new sql.Request(tx)
        .input('cant', m.esGranel ? sql.Decimal(10, 2) : sql.Int, m.cant)
        .input('id', sql.Int, m.det.producto_id)
        .query(m.esGranel
          ? 'UPDATE productos SET stock_gramos = stock_gramos + @cant WHERE id=@id'
          : 'UPDATE productos SET stock_piezas = stock_piezas + @cant WHERE id=@id');
    }

    await new sql.Request(tx)
      .input('venta_id', sql.Int, ventaId)
      .input('total_devuelto', sql.Decimal(10, 2), totalDev)
      .input('ganancia_devuelta', sql.Decimal(10, 2), ganDev)
      .input('motivo', sql.NVarChar(200), motivo)
      .query(`INSERT INTO devoluciones (venta_id, total_devuelto, ganancia_devuelta, motivo)
              VALUES (@venta_id,@total_devuelto,@ganancia_devuelta,@motivo)`);

    // ventas.total / ganancia_total quedan netos de devoluciones: es la cifra que usan
    // Dashboard, Ganancias, Cortes e Historial (todos coinciden).
    await new sql.Request(tx)
      .input('venta_id', sql.Int, ventaId)
      .input('total_devuelto', sql.Decimal(10, 2), totalDev)
      .input('ganancia_devuelta', sql.Decimal(10, 2), ganDev)
      .query('UPDATE ventas SET total = total - @total_devuelto, ganancia_total = ganancia_total - @ganancia_devuelta WHERE id=@venta_id');

    return { total_devuelto: totalDev, ganancia_devuelta: ganDev };
  });

  res.status(201).json({ ok: true, data: resultado });
}

module.exports = { buscarVenta, listar, crear };
