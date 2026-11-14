const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { withTransaction } = require('../utils/tx');
const { round2 } = require('../services/pricing.service');
const { optionalId, parseInteger, parseNumber, parseFecha, optionalText } = require('../utils/validate');
const { FILTROS_ESTADO } = require('./productos.controller');

const UMBRAL_PIEZAS_DEFAULT = 5;
const UMBRAL_GRAMOS_DEFAULT = 200;

// GET /api/inventario?buscar=&cat=&estado=
async function listar(req, res) {
  const { buscar = '', estado } = req.query;
  const cat = optionalId(req.query.cat, 'id de categoría');
  const pool = await getPool();
  const request = pool.request();

  let where = 'WHERE p.activo = 1';
  if (String(buscar).trim()) { where += ' AND p.nombre LIKE @buscar'; request.input('buscar', sql.NVarChar(160), `%${String(buscar).trim()}%`); }
  if (cat) { where += ' AND p.categoria_id=@cat'; request.input('cat', sql.Int, cat); }
  if (FILTROS_ESTADO[estado]) where += FILTROS_ESTADO[estado];

  const { recordset: productos } = await request.query(`
    SELECT p.*, c.nombre AS cat_nombre, c.color AS cat_color, pv.nombre AS prov_nombre
    FROM productos p
    LEFT JOIN categorias c ON p.categoria_id = c.id
    LEFT JOIN proveedores pv ON p.proveedor_id = pv.id
    ${where}
    ORDER BY p.nombre
  `);

  const { recordset: totalesRs } = await pool.request().query(`
    SELECT
      COUNT(*) AS total_prods,
      COALESCE(SUM(CASE WHEN tipo_venta='pieza' THEN stock_piezas ELSE 0 END),0) AS total_piezas,
      COALESCE(SUM(CASE WHEN tipo_venta='granel' THEN stock_gramos ELSE 0 END),0) AS total_gramos,
      COALESCE(SUM(CASE WHEN tipo_venta='pieza' THEN stock_piezas * precio_venta_pieza
                         ELSE (stock_gramos/100.0) * precio_venta_granel_100g END),0) AS valor_venta,
      COALESCE(SUM(CASE WHEN tipo_venta='pieza' THEN stock_piezas * (precio_compra_paquete / NULLIF(piezas_por_paquete,0))
                         ELSE (stock_gramos/100.0) * (precio_compra_paquete / NULLIF(gramaje_paquete,0) * 100) END),0) AS valor_costo,
      COALESCE(SUM(
        CASE WHEN tipo_venta='pieza' THEN
          stock_piezas * precio_venta_pieza - stock_piezas * (precio_compra_paquete / NULLIF(piezas_por_paquete,0))
        ELSE
          (stock_gramos/100.0) * precio_venta_granel_100g - (stock_gramos/100.0) * (precio_compra_paquete / NULLIF(gramaje_paquete,0) * 100)
        END
      ),0) AS ganancia_potencial
    FROM productos WHERE activo=1
  `);

  // Sugerencias de recompra: primero los AGOTADOS, luego los de stock bajo
  // (antes el orden alfabético 'bajo' > 'agotado' dejaba fuera a los agotados del top 20).
  const { recordset: alertas } = await pool.request().query(`
    SELECT TOP 20 id, nombre, tipo_venta, stock_piezas, piezas_por_paquete, stock_gramos, gramaje_paquete, precio_compra_paquete,
      CASE
        WHEN tipo_venta='pieza'  AND stock_piezas <= 0 THEN 'agotado'
        WHEN tipo_venta='granel' AND stock_gramos <= 0 THEN 'agotado'
        ELSE 'bajo'
      END AS tipo_alerta
    FROM productos
    WHERE activo=1 AND (
      (tipo_venta='pieza'  AND stock_piezas <= COALESCE(stock_minimo, ${UMBRAL_PIEZAS_DEFAULT}))
      OR
      (tipo_venta='granel' AND stock_gramos <= COALESCE(stock_minimo_gramos, ${UMBRAL_GRAMOS_DEFAULT}))
    )
    ORDER BY CASE WHEN (tipo_venta='pieza' AND stock_piezas <= 0) OR (tipo_venta='granel' AND stock_gramos <= 0) THEN 0 ELSE 1 END,
             nombre
  `);

  res.json({ ok: true, data: { productos, totales: totalesRs[0], alertas_recompra: alertas } });
}

/** Devuelve el valor enviado si vino en el body (no undefined); si no, el actual. */
const tomar = (body, campo, actual) => (Object.prototype.hasOwnProperty.call(body, campo) ? body[campo] : actual);

// PATCH /api/inventario/:id  (edición manual desde la pantalla de inventario)
// Solo se modifican los campos que vienen en el body; el resto se conserva.
async function ajustar(req, res) {
  const body = req.body || {};
  const motivo = optionalText(body.motivo, 200);

  const pool = await getPool();
  const actualizado = await withTransaction(pool, async (tx) => {
    const actualRs = await new sql.Request(tx)
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM productos WITH (UPDLOCK, ROWLOCK) WHERE id=@id');
    const a = actualRs.recordset[0];
    if (!a) throw new ApiError(404, 'Producto no encontrado');
    const esGranel = a.tipo_venta === 'granel';

    const precioCompra = parseNumber(tomar(body, 'precio_compra_paquete', a.precio_compra_paquete), 'el precio de compra del paquete', { min: 0, mayorQue: true });
    const caducidad = parseFecha(tomar(body, 'fecha_caducidad', a.fecha_caducidad ? toISO(a.fecha_caducidad) : null), 'la fecha de caducidad', { opcional: true });

    let stockNuevo; let stockActual; let unidadPaquete; let updateSql;
    const r = new sql.Request(tx)
      .input('id', sql.Int, a.id)
      .input('precio_c', sql.Decimal(10, 2), precioCompra)
      .input('caducidad', sql.VarChar(10), caducidad);

    if (esGranel) {
      stockActual = Number(a.stock_gramos);
      stockNuevo = round2(parseNumber(tomar(body, 'stock_nuevo_gramos', stockActual), 'el stock en gramos', { min: 0 }));
      unidadPaquete = parseNumber(tomar(body, 'gramaje_paquete', a.gramaje_paquete), 'el gramaje del paquete', { min: 0, mayorQue: true });
      r.input('stock', sql.Decimal(10, 2), stockNuevo)
        .input('precio_v', sql.Decimal(10, 2), parseNumber(tomar(body, 'precio_venta_granel_100g', a.precio_venta_granel_100g), 'el precio por 100g', { min: 0, mayorQue: true }))
        .input('unidad', sql.Decimal(10, 2), unidadPaquete)
        .input('stock_min', sql.Decimal(10, 2), parseNumber(tomar(body, 'stock_minimo_gramos', a.stock_minimo_gramos), 'el stock mínimo en gramos', { min: 0, opcional: true }));
      updateSql = `UPDATE productos SET stock_gramos=@stock, precio_venta_granel_100g=@precio_v,
                     precio_compra_paquete=@precio_c, gramaje_paquete=@unidad, stock_minimo_gramos=@stock_min,
                     fecha_caducidad=@caducidad
                   OUTPUT INSERTED.* WHERE id=@id`;
    } else {
      stockActual = Number(a.stock_piezas);
      stockNuevo = parseInteger(tomar(body, 'stock_nuevo', stockActual), 'el stock', { min: 0 });
      unidadPaquete = parseInteger(tomar(body, 'piezas_por_paquete', a.piezas_por_paquete), 'las piezas por paquete', { min: 1 });
      r.input('stock', sql.Int, stockNuevo)
        .input('precio_v', sql.Decimal(10, 2), parseNumber(tomar(body, 'precio_venta_pieza', a.precio_venta_pieza), 'el precio de venta por pieza', { min: 0, mayorQue: true }))
        .input('unidad', sql.Int, unidadPaquete)
        .input('stock_min', sql.Int, parseInteger(tomar(body, 'stock_minimo', a.stock_minimo), 'el stock mínimo', { min: 0, opcional: true }));
      updateSql = `UPDATE productos SET stock_piezas=@stock, precio_venta_pieza=@precio_v,
                     precio_compra_paquete=@precio_c, piezas_por_paquete=@unidad, stock_minimo=@stock_min,
                     fecha_caducidad=@caducidad
                   OUTPUT INSERTED.* WHERE id=@id`;
    }

    const { recordset } = await r.query(updateSql);

    // Todo cambio de stock queda registrado en `entradas` (también las bajas por merma,
    // conteo físico, etc., con cantidad negativa y 0 paquetes) para tener rastro.
    const diff = round2(stockNuevo - stockActual);
    if (diff !== 0) {
      const paquetesEq = diff > 0 ? Math.ceil(diff / unidadPaquete) : 0;
      await new sql.Request(tx)
        .input('producto_id', sql.Int, a.id)
        .input('paquetes', sql.Int, paquetesEq)
        .input('precio_c', sql.Decimal(10, 2), precioCompra)
        .input('piezas_ag', sql.Int, esGranel ? null : diff)
        .input('gramos_ag', sql.Decimal(10, 2), esGranel ? diff : null)
        .input('notas', sql.NVarChar(255), `Ajuste manual${diff < 0 ? ' (baja)' : ''}: ${motivo || 'sin motivo'}`)
        .query(`INSERT INTO entradas (producto_id,paquetes_comprados,precio_compra_paquete,piezas_agregadas,gramos_agregados,notas)
                VALUES (@producto_id,@paquetes,@precio_c,@piezas_ag,@gramos_ag,@notas)`);
    }
    return recordset[0];
  });

  res.json({ ok: true, data: actualizado });
}

function toISO(d) {
  if (typeof d === 'string') return d.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

module.exports = { listar, ajustar };
