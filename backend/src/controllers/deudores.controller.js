const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { round2, costoUnitarioPieza, costoUnitarioGranel } = require('../services/pricing.service');
const { withTransaction } = require('../utils/tx');
const { parseId, parseNumber, requiredText, optionalText } = require('../utils/validate');

// GET /api/deudores  -> lista con saldo total pendiente por deudor
async function listar(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request().query(`
    SELECT d.*, COALESCE(SUM(de.saldo),0) AS saldo_total, COUNT(de.id) AS num_deudas
    FROM deudores d
    LEFT JOIN deudas de ON de.deudor_id = d.id AND de.estado IN ('pendiente','parcial')
    WHERE d.activo = 1
    GROUP BY d.id, d.nombre, d.telefono, d.notas, d.activo, d.created_at
    ORDER BY saldo_total DESC, d.nombre
  `);
  res.json({ ok: true, data: recordset });
}

// GET /api/deudores/:id  -> deudor + sus deudas + detalle + pagos
async function obtener(req, res) {
  const pool = await getPool();
  const deudorRs = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('SELECT * FROM deudores WHERE id=@id AND activo=1');
  if (!deudorRs.recordset[0]) throw new ApiError(404, 'Deudor no encontrado');

  const deudasRs = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('SELECT * FROM deudas WHERE deudor_id=@id ORDER BY fecha DESC');

  const detalleRs = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`SELECT dd.* FROM deudas_detalle dd JOIN deudas de ON de.id = dd.deuda_id
            WHERE de.deudor_id=@id ORDER BY dd.id`);
  const pagosRs = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`SELECT p.* FROM pagos_deuda p JOIN deudas de ON de.id = p.deuda_id
            WHERE de.deudor_id=@id ORDER BY p.fecha DESC`);

  const deudas = deudasRs.recordset.map((deuda) => ({
    ...deuda,
    detalle: detalleRs.recordset.filter((d) => d.deuda_id === deuda.id),
    pagos: pagosRs.recordset.filter((p) => p.deuda_id === deuda.id),
  }));

  res.json({ ok: true, data: { ...deudorRs.recordset[0], deudas } });
}

// POST /api/deudores
async function crear(req, res) {
  const { telefono, notas } = req.body || {};
  const nombre = requiredText(req.body?.nombre, 'el nombre', 150);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('nombre', sql.NVarChar(150), nombre)
    .input('telefono', sql.NVarChar(20), optionalText(telefono, 20))
    .input('notas', sql.NVarChar(sql.MAX), optionalText(notas))
    .query(`INSERT INTO deudores (nombre,telefono,notas) OUTPUT INSERTED.* VALUES (@nombre,@telefono,@notas)`);

  res.status(201).json({ ok: true, data: recordset[0] });
}

// PUT /api/deudores/:id
async function actualizar(req, res) {
  const { telefono, notas } = req.body || {};
  const nombre = requiredText(req.body?.nombre, 'el nombre', 150);

  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .input('nombre', sql.NVarChar(150), nombre)
    .input('telefono', sql.NVarChar(20), optionalText(telefono, 20))
    .input('notas', sql.NVarChar(sql.MAX), optionalText(notas))
    .query(`UPDATE deudores SET nombre=@nombre, telefono=@telefono, notas=@notas
            OUTPUT INSERTED.* WHERE id=@id AND activo=1`);

  if (!recordset[0]) throw new ApiError(404, 'Deudor no encontrado');
  res.json({ ok: true, data: recordset[0] });
}

// DELETE /api/deudores/:id  (baja lógica + cancela deudas abiertas)
async function eliminar(req, res) {
  const pool = await getPool();
  await withTransaction(pool, async (tx) => {
    const result = await new sql.Request(tx)
      .input('id', sql.Int, req.params.id)
      .query('UPDATE deudores SET activo=0 WHERE id=@id AND activo=1');
    if (result.rowsAffected[0] === 0) throw new ApiError(404, 'Deudor no encontrado');
    await new sql.Request(tx)
      .input('id', sql.Int, req.params.id)
      .query(`UPDATE deudas SET estado='cancelado', saldo=0 WHERE deudor_id=@id AND estado IN ('pendiente','parcial')`);
  });
  res.json({ ok: true, message: 'Deudor eliminado' });
}

/** Costo por pieza / por 100g de una línea fiada. Las deudas antiguas (migradas)
 *  no guardaban el costo: en ese caso se usa el costo actual del producto, para
 *  no registrar la venta con 100% de ganancia. */
function costoLinea(d) {
  if (d.costo_unitario != null) return Number(d.costo_unitario);
  if (d.p_id == null) return 0;
  const prod = {
    precio_compra_paquete: d.p_precio_compra_paquete,
    piezas_por_paquete: d.p_piezas_por_paquete,
    gramaje_paquete: d.p_gramaje_paquete,
  };
  return d.cantidad_gramos != null ? costoUnitarioGranel(prod) : costoUnitarioPieza(prod);
}

// POST /api/deudores/:id/pagos  { deuda_id, monto, nota }
async function registrarPago(req, res) {
  const deudorId = req.params.id;
  const deudaId = parseId(req.body?.deuda_id, 'número de deuda');
  const monto = round2(parseNumber(req.body?.monto, 'el monto del abono', { min: 0, mayorQue: true }));
  const nota = optionalText(req.body?.nota, 255);

  const pool = await getPool();
  const deudaFinal = await withTransaction(pool, async (tx) => {
    // UPDLOCK: si se registran dos abonos al mismo tiempo, el segundo espera y ve el saldo ya actualizado.
    const deudaRs = await new sql.Request(tx)
      .input('id', sql.Int, deudaId)
      .input('deudor_id', sql.Int, deudorId)
      .query('SELECT * FROM deudas WITH (UPDLOCK, ROWLOCK) WHERE id=@id AND deudor_id=@deudor_id');
    const deuda = deudaRs.recordset[0];
    if (!deuda) throw new ApiError(404, 'Deuda no encontrada para este cliente');
    if (deuda.estado === 'pagado') throw new ApiError(409, 'Esta deuda ya está pagada por completo');
    if (deuda.estado === 'cancelado') throw new ApiError(409, 'Esta deuda fue cancelada; no se le pueden registrar abonos');

    const total = Number(deuda.total);
    const pagado = Number(deuda.pagado);
    const saldo = round2(total - pagado);
    if (monto > saldo) {
      throw new ApiError(400, `El abono ($${monto.toFixed(2)}) es mayor que el saldo pendiente ($${saldo.toFixed(2)})`);
    }

    await new sql.Request(tx)
      .input('deuda_id', sql.Int, deudaId)
      .input('monto', sql.Decimal(10, 2), monto)
      .input('nota', sql.NVarChar(255), nota)
      .query('INSERT INTO pagos_deuda (deuda_id,monto,nota) VALUES (@deuda_id,@monto,@nota)');

    const nuevoPagado = round2(pagado + monto);
    const nuevoSaldo = Math.max(0, round2(total - nuevoPagado));
    const estado = nuevoSaldo === 0 ? 'pagado' : 'parcial';

    let ventaGeneradaId = deuda.venta_id;

    // Al quedar saldada por completo (y solo la primera vez), se genera la venta
    // real en el historial -- hasta este momento cuenta como venta consumada,
    // con la ganancia calculada a partir de lo que costó cada producto fiado.
    if (estado === 'pagado' && !deuda.venta_id) {
      const detalleRs = await new sql.Request(tx)
        .input('deuda_id', sql.Int, deudaId)
        .query(`SELECT dd.*, p.id AS p_id, p.precio_compra_paquete AS p_precio_compra_paquete,
                       p.piezas_por_paquete AS p_piezas_por_paquete, p.gramaje_paquete AS p_gramaje_paquete
                FROM deudas_detalle dd LEFT JOIN productos p ON p.id = dd.producto_id
                WHERE dd.deuda_id=@deuda_id`);
      // Solo las líneas con producto se pueden registrar en detalle_ventas (FK a productos).
      const detalle = detalleRs.recordset.filter((d) => d.p_id != null).map((d) => {
        const costo = costoLinea(d);
        const cant = d.cantidad_gramos != null ? Number(d.cantidad_gramos) / 100 : Number(d.cantidad || 0);
        return { ...d, costo, ganancia: round2(Number(d.subtotal) - cant * costo) };
      });

      if (detalle.length > 0) {
        const totalVenta = round2(detalle.reduce((s, d) => s + Number(d.subtotal), 0));
        const gananciaVenta = round2(detalle.reduce((s, d) => s + d.ganancia, 0));

        const ventaRs = await new sql.Request(tx)
          .input('total', sql.Decimal(10, 2), totalVenta)
          .input('ganancia_total', sql.Decimal(10, 2), gananciaVenta)
          .query(`INSERT INTO ventas (total,ganancia_total) OUTPUT INSERTED.id VALUES (@total,@ganancia_total)`);
        ventaGeneradaId = ventaRs.recordset[0].id;

        for (const d of detalle) {
          await new sql.Request(tx)
            .input('venta_id', sql.Int, ventaGeneradaId)
            .input('producto_id', sql.Int, d.producto_id)
            .input('cantidad', sql.Int, d.cantidad)
            .input('cantidad_gramos', sql.Decimal(10, 2), d.cantidad_gramos)
            .input('precio_unitario', sql.Decimal(10, 2), d.precio_unitario)
            .input('costo_unitario', sql.Decimal(10, 2), round2(d.costo))
            .input('subtotal', sql.Decimal(10, 2), d.subtotal)
            .input('ganancia', sql.Decimal(10, 2), d.ganancia)
            .query(`INSERT INTO detalle_ventas (venta_id,producto_id,cantidad,cantidad_gramos,precio_unitario,costo_unitario,subtotal,ganancia)
                    VALUES (@venta_id,@producto_id,@cantidad,@cantidad_gramos,@precio_unitario,@costo_unitario,@subtotal,@ganancia)`);
        }
      }
    }

    const { recordset } = await new sql.Request(tx)
      .input('id', sql.Int, deudaId)
      .input('pagado', sql.Decimal(10, 2), nuevoPagado)
      .input('saldo', sql.Decimal(10, 2), nuevoSaldo)
      .input('estado', sql.NVarChar(10), estado)
      .input('venta_id', sql.Int, ventaGeneradaId)
      .query(`UPDATE deudas SET pagado=@pagado, saldo=@saldo, estado=@estado, venta_id=@venta_id
              OUTPUT INSERTED.* WHERE id=@id`);
    return recordset[0];
  });

  res.status(201).json({ ok: true, data: deudaFinal });
}

module.exports = { listar, obtener, crear, actualizar, eliminar, registrarPago };
