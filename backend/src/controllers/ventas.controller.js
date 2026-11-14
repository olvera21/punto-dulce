const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { calcularCarrito, round2 } = require('../services/pricing.service');
const { withTransaction } = require('../utils/tx');
const { parseId, parseInteger, parseNumber, parseFecha, optionalText } = require('../utils/validate');

const UMBRAL_PIEZAS_DEFAULT = 5;
const UMBRAL_GRAMOS_DEFAULT = 200;
const LIMITE_SIN_RANGO = 500;

const SQL_PROMOS_ACTIVAS = `
  SELECT pr.id, pr.nombre, pr.tipo, pr.cantidad_minima, pr.cantidad_promo, pr.precio_promo, pr.descuento_pct,
         pr.mezcla_productos, pp.producto_id
  FROM promociones pr
  LEFT JOIN promociones_productos pp ON pp.promocion_id = pr.id AND pp.rol='principal'
  WHERE pr.activa = 1
    AND (pr.fecha_inicio IS NULL OR pr.fecha_inicio <= CAST(GETDATE() AS DATE))
    AND (pr.fecha_fin IS NULL OR pr.fecha_fin >= CAST(GETDATE() AS DATE))
`;

function agruparPromos(recordset) {
  const promoMap = new Map();
  for (const row of recordset) {
    if (!promoMap.has(row.id)) {
      promoMap.set(row.id, {
        ...row,
        cantidad_minima: Number(row.cantidad_minima),
        cantidad_promo: Number(row.cantidad_promo),
        precio_promo: Number(row.precio_promo),
        descuento_pct: Number(row.descuento_pct),
        producto_ids: [],
      });
    }
    if (row.producto_id && !promoMap.get(row.id).producto_ids.includes(row.producto_id)) {
      promoMap.get(row.id).producto_ids.push(row.producto_id);
    }
  }
  return [...promoMap.values()];
}

// GET /api/ventas/pos-data  -> todo lo que necesita la pantalla del punto de venta
async function posData(req, res) {
  const pool = await getPool();

  const productos = await pool.request().query(`
    SELECT p.id,p.nombre,p.tipo_venta,p.precio_venta_pieza,p.stock_piezas,
           p.gramaje_paquete,p.precio_venta_granel_100g,p.stock_gramos,
           p.stock_minimo, p.stock_minimo_gramos, p.imagen,
           p.precio_compra_paquete,p.piezas_por_paquete,
           c.nombre AS cat_nombre, c.color AS cat_color, c.id AS cat_id
    FROM productos p LEFT JOIN categorias c ON p.categoria_id=c.id
    WHERE p.activo=1 AND ((p.tipo_venta='pieza' AND p.stock_piezas>0) OR (p.tipo_venta='granel' AND p.stock_gramos>0))
    ORDER BY c.nombre, p.nombre
  `);

  // Categorías con productos disponibles. `vendidos_30d` sirve para mostrar primero
  // las más vendidas en el punto de venta (hay muchas categorías).
  const categorias = await pool.request().query(`
    SELECT c.id, c.nombre, c.color, d.num_productos, COALESCE(s.vendidos, 0) AS vendidos_30d
    FROM categorias c
    JOIN (
      SELECT categoria_id, COUNT(*) AS num_productos FROM productos
      WHERE activo=1 AND ((tipo_venta='pieza' AND stock_piezas>0) OR (tipo_venta='granel' AND stock_gramos>0))
      GROUP BY categoria_id
    ) d ON d.categoria_id = c.id
    LEFT JOIN (
      SELECT p.categoria_id, COUNT(*) AS vendidos
      FROM detalle_ventas dv
      JOIN ventas v ON v.id = dv.venta_id
      JOIN productos p ON p.id = dv.producto_id
      WHERE v.fecha >= DATEADD(day, -30, CAST(GETDATE() AS DATE))
      GROUP BY p.categoria_id
    ) s ON s.categoria_id = c.id
    ORDER BY c.nombre
  `);

  const deudores = await pool.request().query(`SELECT id,nombre FROM deudores WHERE activo=1 ORDER BY nombre`);
  const promos = await pool.request().query(SQL_PROMOS_ACTIVAS);

  res.json({
    ok: true,
    data: {
      productos: productos.recordset,
      categorias: categorias.recordset,
      deudores: deudores.recordset,
      promociones: agruparPromos(promos.recordset),
    },
  });
}

// GET /api/ventas?desde=&hasta=&buscar=  -> historial de ventas (solo lo que realmente se vendió:
// de contado desde el inicio, o fiado ya saldado por completo — ver deudores.controller.js registrarPago()).
// Con rango de fechas se regresan TODAS las ventas del rango (la pantalla suma los totales, así que
// cortar la lista daba totales incompletos). Sin rango, solo las 500 más recientes.
async function listar(req, res) {
  const { buscar = '' } = req.query;
  let desde = parseFecha(req.query.desde, 'la fecha inicial', { opcional: true });
  let hasta = parseFecha(req.query.hasta, 'la fecha final', { opcional: true });
  if (desde && hasta && desde > hasta) [desde, hasta] = [hasta, desde];

  const pool = await getPool();
  const request = pool.request();

  const where = [];
  if (desde) {
    // Comparación por rango (usa el índice de fecha). Se manda como texto y SQL Server
    // lo convierte directo, sin pasar por un Date de JS que corra la zona horaria.
    where.push('v.fecha >= CAST(@desde AS DATE)');
    request.input('desde', sql.VarChar(10), desde);
  }
  if (hasta) {
    where.push('v.fecha < DATEADD(day, 1, CAST(@hasta AS DATE))');
    request.input('hasta', sql.VarChar(10), hasta);
  }
  if (String(buscar).trim()) {
    where.push('EXISTS (SELECT 1 FROM detalle_ventas dv2 JOIN productos p2 ON p2.id = dv2.producto_id WHERE dv2.venta_id = v.id AND p2.nombre LIKE @buscar)');
    request.input('buscar', sql.NVarChar(160), `%${String(buscar).trim()}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const top = desde || hasta ? '' : `TOP ${LIMITE_SIN_RANGO}`;

  // ganancia_real = ventas.ganancia_total, que ya viene neta de devoluciones
  // (la misma cifra que usan Dashboard, Ganancias y Cortes).
  const { recordset } = await request.query(`
    SELECT ${top} v.id, v.total, v.fecha, v.ganancia_total AS ganancia_real,
           COALESCE(d.piezas,0) AS total_piezas,
           COALESCE(d.gramos,0) AS total_gramos,
           COALESCE(d.num_productos,0) AS num_productos,
           COALESCE(dev.total_devuelto,0) AS total_devuelto
    FROM ventas v
    OUTER APPLY (SELECT SUM(cantidad) AS piezas, SUM(cantidad_gramos) AS gramos, COUNT(DISTINCT producto_id) AS num_productos
                 FROM detalle_ventas WHERE venta_id = v.id) d
    OUTER APPLY (SELECT SUM(total_devuelto) AS total_devuelto FROM devoluciones WHERE venta_id = v.id) dev
    ${whereSql}
    ORDER BY v.fecha DESC, v.id DESC
  `);
  res.json({ ok: true, data: recordset });
}

// GET /api/ventas/:id  -> cabecera + líneas (usado por Cortes, Historial y Devoluciones)
async function obtener(req, res) {
  const pool = await getPool();
  const cabecera = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`SELECT v.id, v.total, v.ganancia_total, v.fecha, v.ganancia_total AS ganancia_real,
                   COALESCE((SELECT SUM(total_devuelto) FROM devoluciones WHERE venta_id = v.id),0) AS total_devuelto
            FROM ventas v WHERE v.id=@id`);
  if (!cabecera.recordset[0]) throw new ApiError(404, 'Venta no encontrada');

  const lineas = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`SELECT dv.*, p.nombre AS prod_nombre,
                   CASE WHEN dv.cantidad_gramos IS NOT NULL THEN 'granel' ELSE 'pieza' END AS tipo_venta,
                   c.nombre AS categoria,
                   COALESCE(dd.devuelto,0) AS ya_devuelto,
                   COALESCE(dd.devuelto_gramos,0) AS ya_devuelto_gramos,
                   COALESCE(dd.subtotal_devuelto,0) AS subtotal_devuelto
            FROM detalle_ventas dv
            JOIN productos p ON p.id = dv.producto_id
            LEFT JOIN categorias c ON c.id = p.categoria_id
            LEFT JOIN (
              SELECT detalle_venta_id, SUM(cantidad_devuelta) AS devuelto,
                     SUM(cantidad_gramos_devuelta) AS devuelto_gramos, SUM(subtotal_devuelto) AS subtotal_devuelto
              FROM devoluciones_detalle GROUP BY detalle_venta_id
            ) dd ON dd.detalle_venta_id = dv.id
            WHERE dv.venta_id = @id
            ORDER BY dv.id`);

  res.json({ ok: true, data: { ...cabecera.recordset[0], lineas: lineas.recordset } });
}

/**
 * Normaliza el carrito que manda el cliente:
 *  - producto_id entero válido (acepta "12" o 12),
 *  - si el mismo producto viene en varias líneas se combinan en una sola
 *    (antes cada línea se validaba contra el stock por separado y se podía
 *    vender más de lo que había).
 */
function normalizarItems(items) {
  const porProducto = new Map();
  for (const item of items) {
    if (!item || typeof item !== 'object') throw new ApiError(400, 'El carrito tiene un renglón inválido');
    const id = parseId(item.producto_id, 'producto');
    if (!porProducto.has(id)) porProducto.set(id, { producto_id: id, lineas: [] });
    porProducto.get(id).lineas.push(item);
  }
  return [...porProducto.values()];
}

// POST /api/ventas  -> procesa una venta de contado o fiada
// items: [{ producto_id, cantidad }] para pieza, o [{ producto_id, gramos }] para granel
async function crear(req, res) {
  const { items, tipo_pago = 'ahora', deudor_id, deudor_nombre, deudor_telefono } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(400, 'El carrito está vacío');
  }
  if (tipo_pago !== 'ahora' && tipo_pago !== 'fiado') {
    throw new ApiError(400, 'Tipo de pago inválido (usa "ahora" o "fiado")');
  }
  const deudorIdNum = tipo_pago === 'fiado' && deudor_id != null && deudor_id !== '' ? parseId(deudor_id, 'cliente') : null;
  const nombreDeudor = optionalText(deudor_nombre, 150);
  if (tipo_pago === 'fiado' && !deudorIdNum && !nombreDeudor) {
    throw new ApiError(400, 'Indica el nombre del cliente para venta fiada');
  }

  // Orden por id para que dos ventas simultáneas bloqueen los productos
  // siempre en el mismo orden (evita interbloqueos).
  const agrupados = normalizarItems(items).sort((a, b) => a.producto_id - b.producto_id);

  const pool = await getPool();
  const resultado = await withTransaction(pool, async (tx) => {
    // 1) Cargar productos BLOQUEANDO su fila hasta terminar la venta (UPDLOCK):
    //    si otra caja intenta vender el mismo producto al mismo tiempo, espera
    //    a que esta termine y luego ve el stock ya descontado. Así no se puede
    //    vender la última pieza dos veces ni dejar stock negativo.
    const itemsParaCalculo = [];
    for (const g of agrupados) {
      const r = await new sql.Request(tx)
        .input('id', sql.Int, g.producto_id)
        .query('SELECT * FROM productos WITH (UPDLOCK, ROWLOCK) WHERE id=@id AND activo=1');
      const p = r.recordset[0];
      if (!p) throw new ApiError(400, `Producto ${g.producto_id} no existe o está inactivo`);

      if (p.tipo_venta === 'granel') {
        const gramos = round2(g.lineas.reduce((s, l) => s + parseNumber(l.gramos, `los gramos de ${p.nombre}`, { min: 0, mayorQue: true }), 0));
        if (Number(p.stock_gramos) < gramos) {
          throw new ApiError(409, `Stock insuficiente: ${p.nombre} (disponible: ${Number(p.stock_gramos)}g)`);
        }
        itemsParaCalculo.push({ producto: p, gramos });
      } else {
        const cantidad = g.lineas.reduce((s, l) => s + parseInteger(l.cantidad, `la cantidad de ${p.nombre}`, { min: 1 }), 0);
        if (Number(p.stock_piezas) < cantidad) {
          throw new ApiError(409, `Stock insuficiente: ${p.nombre} (disponible: ${p.stock_piezas})`);
        }
        itemsParaCalculo.push({ producto: p, cantidad });
      }
    }

    // 2) Promociones activas + 3) cálculo de líneas (incluye promos mezcladas)
    const promosRs = await new sql.Request(tx).query(SQL_PROMOS_ACTIVAS);
    const lineas = calcularCarrito(itemsParaCalculo, agruparPromos(promosRs.recordset));
    const total = round2(lineas.reduce((s, l) => s + l.subtotal, 0));
    const gananciaTotal = round2(lineas.reduce((s, l) => s + l.ganancia, 0));

    // Descuenta stock; la condición del WHERE es una segunda barrera contra stock negativo.
    const descontarStock = async (l) => {
      const esGranel = l.producto.tipo_venta === 'granel';
      const upd = await new sql.Request(tx)
        .input('id', sql.Int, l.producto.id)
        .input('cant', esGranel ? sql.Decimal(10, 2) : sql.Int, esGranel ? l.gramos : l.cantidad)
        .query(esGranel
          ? 'UPDATE productos SET stock_gramos = stock_gramos - @cant WHERE id=@id AND stock_gramos >= @cant'
          : 'UPDATE productos SET stock_piezas = stock_piezas - @cant WHERE id=@id AND stock_piezas >= @cant');
      if (upd.rowsAffected[0] !== 1) throw new ApiError(409, `Stock insuficiente: ${l.producto.nombre}`);
    };

    if (tipo_pago === 'fiado') {
      let deudorFinal;
      if (deudorIdNum) {
        const ex = await new sql.Request(tx)
          .input('id', sql.Int, deudorIdNum)
          .query('SELECT id FROM deudores WHERE id=@id AND activo=1');
        if (!ex.recordset[0]) throw new ApiError(404, 'El cliente seleccionado no existe o fue eliminado');
        deudorFinal = deudorIdNum;
      } else {
        const existente = await new sql.Request(tx)
          .input('nombre', sql.NVarChar(150), nombreDeudor)
          .query(`SELECT TOP 1 id FROM deudores WHERE nombre=@nombre AND activo=1`);
        if (existente.recordset[0]) {
          deudorFinal = existente.recordset[0].id;
        } else {
          const nuevo = await new sql.Request(tx)
            .input('nombre', sql.NVarChar(150), nombreDeudor)
            .input('telefono', sql.NVarChar(20), optionalText(deudor_telefono, 20))
            .query(`INSERT INTO deudores (nombre,telefono) OUTPUT INSERTED.id VALUES (@nombre,@telefono)`);
          deudorFinal = nuevo.recordset[0].id;
        }
      }

      const deuda = await new sql.Request(tx)
        .input('deudor_id', sql.Int, deudorFinal)
        .input('total', sql.Decimal(10, 2), total)
        .query(`INSERT INTO deudas (deudor_id,total,pagado,saldo,notas,estado)
                OUTPUT INSERTED.id
                VALUES (@deudor_id,@total,0,@total,'Desde PV','pendiente')`);
      const deudaId = deuda.recordset[0].id;

      for (const l of lineas) {
        await new sql.Request(tx)
          .input('deuda_id', sql.Int, deudaId)
          .input('producto_id', sql.Int, l.producto.id)
          .input('nombre_producto', sql.NVarChar(150), l.producto.nombre)
          .input('cantidad', sql.Int, l.cantidad ?? null)
          .input('cantidad_gramos', sql.Decimal(10, 2), l.gramos ?? null)
          .input('precio_unitario', sql.Decimal(10, 2), l.precio_unitario)
          // Costo del momento en que salió la mercancía: con él se calcula la
          // ganancia real cuando la deuda se salde y se genere la venta.
          .input('costo_unitario', sql.Decimal(10, 2), l.costo_unitario)
          .input('subtotal', sql.Decimal(10, 2), l.subtotal)
          .query(`INSERT INTO deudas_detalle (deuda_id,producto_id,nombre_producto,cantidad,cantidad_gramos,precio_unitario,costo_unitario,subtotal)
                  VALUES (@deuda_id,@producto_id,@nombre_producto,@cantidad,@cantidad_gramos,@precio_unitario,@costo_unitario,@subtotal)`);
        // El stock se descuenta de inmediato aunque sea fiado (la mercancía ya salió),
        // pero la venta NO se registra en el historial todavía: eso pasa solo cuando
        // la deuda quede saldada por completo (ver deudores.controller.js -> registrarPago).
        await descontarStock(l);
      }

      return { venta_id: null, deuda_id: deudaId, deudor_id: deudorFinal, total, gananciaTotal, lineas };
    }

    // 4) Venta de contado: se registra en el historial de inmediato
    const venta = await new sql.Request(tx)
      .input('total', sql.Decimal(10, 2), total)
      .input('ganancia_total', sql.Decimal(10, 2), gananciaTotal)
      .query(`INSERT INTO ventas (total,ganancia_total) OUTPUT INSERTED.id VALUES (@total,@ganancia_total)`);
    const ventaId = venta.recordset[0].id;

    for (const l of lineas) {
      await new sql.Request(tx)
        .input('venta_id', sql.Int, ventaId)
        .input('producto_id', sql.Int, l.producto.id)
        .input('cantidad', sql.Int, l.cantidad ?? null)
        .input('cantidad_gramos', sql.Decimal(10, 2), l.gramos ?? null)
        .input('precio_unitario', sql.Decimal(10, 2), l.precio_unitario)
        .input('costo_unitario', sql.Decimal(10, 2), l.costo_unitario)
        .input('subtotal', sql.Decimal(10, 2), l.subtotal)
        .input('ganancia', sql.Decimal(10, 2), l.ganancia)
        .query(`INSERT INTO detalle_ventas (venta_id,producto_id,cantidad,cantidad_gramos,precio_unitario,costo_unitario,subtotal,ganancia)
                VALUES (@venta_id,@producto_id,@cantidad,@cantidad_gramos,@precio_unitario,@costo_unitario,@subtotal,@ganancia)`);
      await descontarStock(l);
    }

    return { venta_id: ventaId, deuda_id: null, deudor_id: null, total, gananciaTotal, lineas };
  });

  const { lineas } = resultado;
  res.status(201).json({
    ok: true,
    data: {
      venta_id: resultado.venta_id,
      ...(resultado.deuda_id ? { deuda_id: resultado.deuda_id } : {}),
      total: resultado.total,
      ganancia_total: resultado.gananciaTotal,
      tipo_pago,
      deudor_id: resultado.deudor_id,
      lineas: lineas.map((l) => ({
        producto_id: l.producto.id, nombre: l.producto.nombre, cantidad: l.cantidad, gramos: l.gramos,
        subtotal: l.subtotal, ganancia: l.ganancia, promo_aplicada: l.promo_aplicada,
      })),
      // Alertas de stock: se calculan sobre el nivel ya descontado por esta venta,
      // para avisar de inmediato si algún producto quedó agotado o por debajo de su umbral.
      alertas_stock: calcularAlertasStock(lineas),
    },
  });
}

function calcularAlertasStock(lineas) {
  const alertas = [];
  for (const l of lineas) {
    if (l.producto.tipo_venta === 'granel') {
      const restante = round2(Number(l.producto.stock_gramos) - l.gramos);
      const umbral = l.producto.stock_minimo_gramos != null ? Number(l.producto.stock_minimo_gramos) : UMBRAL_GRAMOS_DEFAULT;
      if (restante <= 0) {
        alertas.push({ producto_id: l.producto.id, nombre: l.producto.nombre, stock_restante: `${restante}g`, tipo: 'agotado' });
      } else if (restante <= umbral) {
        alertas.push({ producto_id: l.producto.id, nombre: l.producto.nombre, stock_restante: `${restante}g`, tipo: 'bajo' });
      }
    } else {
      const restante = Number(l.producto.stock_piezas) - l.cantidad;
      const umbral = l.producto.stock_minimo != null ? Number(l.producto.stock_minimo) : UMBRAL_PIEZAS_DEFAULT;
      if (restante <= 0) {
        alertas.push({ producto_id: l.producto.id, nombre: l.producto.nombre, stock_restante: restante, tipo: 'agotado' });
      } else if (restante <= umbral) {
        alertas.push({ producto_id: l.producto.id, nombre: l.producto.nombre, stock_restante: restante, tipo: 'bajo' });
      }
    }
  }
  return alertas;
}

module.exports = { posData, listar, obtener, crear, agruparPromos };
