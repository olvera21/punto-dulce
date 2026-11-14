const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middlewares/errorHandler');
const { withTransaction } = require('../utils/tx');
const {
  optionalId, parseInteger, parseNumber, parseFecha, optionalText, requiredText,
} = require('../utils/validate');

const UMBRAL_PIEZAS_DEFAULT = 5;
const UMBRAL_GRAMOS_DEFAULT = 200;

// Filtros de estado compartidos con inventario.controller.js
const FILTROS_ESTADO = {
  agotado: " AND ((p.tipo_venta='pieza' AND p.stock_piezas <= 0) OR (p.tipo_venta='granel' AND p.stock_gramos <= 0))",
  en_existencia: " AND ((p.tipo_venta='pieza' AND p.stock_piezas > 0) OR (p.tipo_venta='granel' AND p.stock_gramos > 0))",
  bajo: ` AND ((p.tipo_venta='pieza' AND p.stock_piezas > 0 AND p.stock_piezas <= COALESCE(p.stock_minimo,${UMBRAL_PIEZAS_DEFAULT})) OR (p.tipo_venta='granel' AND p.stock_gramos > 0 AND p.stock_gramos <= COALESCE(p.stock_minimo_gramos,${UMBRAL_GRAMOS_DEFAULT})))`,
  ok: ` AND ((p.tipo_venta='pieza' AND p.stock_piezas > COALESCE(p.stock_minimo,${UMBRAL_PIEZAS_DEFAULT})) OR (p.tipo_venta='granel' AND p.stock_gramos > COALESCE(p.stock_minimo_gramos,${UMBRAL_GRAMOS_DEFAULT})))`,
  caduca: ' AND p.fecha_caducidad IS NOT NULL AND p.fecha_caducidad <= DATEADD(day, 30, CAST(GETDATE() AS DATE))',
};

// GET /api/productos?buscar=&categoria_id=&estado=agotado|en_existencia|bajo|ok|caduca&tipo_venta=pieza|granel
async function listar(req, res) {
  const { buscar = '', estado, tipo_venta } = req.query;
  const categoriaId = optionalId(req.query.categoria_id, 'id de categoría');
  const pool = await getPool();
  const request = pool.request();

  let where = 'WHERE p.activo = 1';
  if (String(buscar).trim()) { where += ' AND p.nombre LIKE @buscar'; request.input('buscar', sql.NVarChar(160), `%${String(buscar).trim()}%`); }
  if (categoriaId) { where += ' AND p.categoria_id = @categoria_id'; request.input('categoria_id', sql.Int, categoriaId); }
  if (tipo_venta === 'pieza' || tipo_venta === 'granel') {
    where += ' AND p.tipo_venta = @tipo_venta'; request.input('tipo_venta', sql.NVarChar(10), tipo_venta);
  }
  if (FILTROS_ESTADO[estado]) where += FILTROS_ESTADO[estado];

  // Las ventas por producto se agregan una sola vez en una subconsulta (evita timeouts
  // con historial grande de ventas).
  const { recordset } = await request.query(`
    SELECT p.*, c.nombre AS cat_nombre, c.color AS cat_color, pv.nombre AS prov_nombre,
           COALESCE(ag.total_vendido_hist, 0)        AS total_vendido_hist,
           COALESCE(ag.total_vendido_gramos_hist, 0) AS total_vendido_gramos_hist,
           ag.ultima_venta
    FROM productos p
    LEFT JOIN categorias c ON p.categoria_id = c.id
    LEFT JOIN proveedores pv ON p.proveedor_id = pv.id
    LEFT JOIN (
        SELECT dv.producto_id,
               SUM(dv.cantidad)        AS total_vendido_hist,
               SUM(dv.cantidad_gramos) AS total_vendido_gramos_hist,
               MAX(v.fecha)            AS ultima_venta
        FROM detalle_ventas dv
        JOIN ventas v ON v.id = dv.venta_id
        GROUP BY dv.producto_id
    ) ag ON ag.producto_id = p.id
    ${where}
    ORDER BY p.nombre
  `);
  res.json({ ok: true, data: recordset });
}

async function obtener(req, res) {
  const pool = await getPool();
  const { recordset } = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query(`SELECT p.*, c.nombre AS cat_nombre, pv.nombre AS prov_nombre
            FROM productos p
            LEFT JOIN categorias c ON p.categoria_id = c.id
            LEFT JOIN proveedores pv ON p.proveedor_id = pv.id
            WHERE p.id=@id`);
  if (!recordset[0]) throw new ApiError(404, 'Producto no encontrado');
  res.json({ ok: true, data: recordset[0] });
}

/** Valida y normaliza todos los campos editables de un producto. */
function leerProducto(body) {
  const tipo_venta = body.tipo_venta === 'granel' ? 'granel' : 'pieza';
  const datos = {
    nombre: requiredText(body.nombre, 'el nombre', 150),
    tipo_venta,
    categoria_id: optionalId(body.categoria_id, 'id de categoría'),
    // Obligatorio: con él se calcula cuánto separar para cada proveedor (Reinversión).
    proveedor_id: (() => {
      const id = optionalId(body.proveedor_id, 'id de proveedor');
      if (!id) throw new ApiError(400, 'Elige el proveedor del producto (se usa para calcular cuánto separar para resurtir)');
      return id;
    })(),
    precio_compra_paquete: parseNumber(body.precio_compra_paquete, 'el precio de compra del paquete', { min: 0, mayorQue: true }),
    piezas_por_paquete: null,
    precio_venta_pieza: null,
    gramaje_paquete: null,
    precio_venta_granel_100g: null,
    fecha_caducidad: parseFecha(body.fecha_caducidad, 'la fecha de caducidad', { opcional: true }),
    // 0 es un umbral válido ("avísame solo cuando se agote"); vacío = usar el default.
    stock_minimo: parseInteger(body.stock_minimo, 'el stock mínimo', { min: 0, opcional: true }),
    stock_minimo_gramos: parseNumber(body.stock_minimo_gramos, 'el stock mínimo en gramos', { min: 0, opcional: true }),
    imagen: optionalText(body.imagen, 255),
  };
  if (tipo_venta === 'pieza') {
    datos.piezas_por_paquete = parseInteger(body.piezas_por_paquete, 'cuántas piezas trae el paquete', { min: 1 });
    datos.precio_venta_pieza = parseNumber(body.precio_venta_pieza, 'el precio de venta por pieza', { min: 0, mayorQue: true });
    datos.stock_minimo_gramos = null;
  } else {
    datos.gramaje_paquete = parseNumber(body.gramaje_paquete, 'el gramaje total del paquete/bolsa a granel', { min: 0, mayorQue: true });
    datos.precio_venta_granel_100g = parseNumber(body.precio_venta_granel_100g, 'el precio de venta por cada 100g', { min: 0, mayorQue: true });
    datos.stock_minimo = null;
  }
  if (datos.imagen && !/^[\w.-]+$/.test(datos.imagen)) throw new ApiError(400, 'Nombre de imagen inválido');
  return datos;
}

function inputsProducto(request, d) {
  return request
    .input('nombre', sql.NVarChar(150), d.nombre)
    .input('categoria_id', sql.Int, d.categoria_id)
    .input('proveedor_id', sql.Int, d.proveedor_id)
    .input('tipo_venta', sql.NVarChar(10), d.tipo_venta)
    .input('precio_c', sql.Decimal(10, 2), d.precio_compra_paquete)
    .input('piezas', sql.Int, d.piezas_por_paquete)
    .input('precio_v', sql.Decimal(10, 2), d.precio_venta_pieza)
    .input('gramaje', sql.Decimal(10, 2), d.gramaje_paquete)
    .input('precio_g', sql.Decimal(10, 2), d.precio_venta_granel_100g)
    .input('caducidad', sql.VarChar(10), d.fecha_caducidad)
    .input('stock_min', sql.Int, d.stock_minimo)
    .input('stock_min_g', sql.Decimal(10, 2), d.stock_minimo_gramos)
    .input('imagen', sql.NVarChar(255), d.imagen);
}

// POST /api/productos
async function crear(req, res) {
  const body = req.body || {};
  const d = leerProducto(body);
  const stockPiezasInicial = d.tipo_venta === 'pieza' ? (parseInteger(body.stock_inicial, 'el stock inicial', { min: 0, opcional: true }) ?? 0) : 0;
  const stockGramosInicial = d.tipo_venta === 'granel' ? (parseNumber(body.stock_inicial_gramos, 'el stock inicial en gramos', { min: 0, opcional: true }) ?? 0) : 0;

  const pool = await getPool();
  const nuevo = await withTransaction(pool, async (tx) => {
    const { recordset } = await inputsProducto(new sql.Request(tx), d)
      .input('stock', sql.Int, stockPiezasInicial)
      .input('stock_g', sql.Decimal(10, 2), stockGramosInicial)
      .query(`INSERT INTO productos
              (nombre,categoria_id,proveedor_id,tipo_venta,precio_compra_paquete,piezas_por_paquete,precio_venta_pieza,
               gramaje_paquete,precio_venta_granel_100g,fecha_caducidad,stock_piezas,stock_gramos,stock_minimo,stock_minimo_gramos,imagen)
              OUTPUT INSERTED.*
              VALUES (@nombre,@categoria_id,@proveedor_id,@tipo_venta,@precio_c,@piezas,@precio_v,
                      @gramaje,@precio_g,@caducidad,@stock,@stock_g,@stock_min,@stock_min_g,@imagen)`);
    const prod = recordset[0];

    if (stockPiezasInicial > 0 || stockGramosInicial > 0) {
      const esGranel = d.tipo_venta === 'granel';
      const paquetesEq = esGranel
        ? Math.ceil(stockGramosInicial / d.gramaje_paquete)
        : Math.ceil(stockPiezasInicial / d.piezas_por_paquete);
      await new sql.Request(tx)
        .input('producto_id', sql.Int, prod.id)
        .input('paquetes', sql.Int, paquetesEq)
        .input('precio_c', sql.Decimal(10, 2), d.precio_compra_paquete)
        .input('piezas_ag', sql.Int, esGranel ? null : stockPiezasInicial)
        .input('gramos_ag', sql.Decimal(10, 2), esGranel ? stockGramosInicial : null)
        .input('notas', sql.NVarChar(255), 'Stock inicial')
        .query(`INSERT INTO entradas (producto_id,paquetes_comprados,precio_compra_paquete,piezas_agregadas,gramos_agregados,notas)
                VALUES (@producto_id,@paquetes,@precio_c,@piezas_ag,@gramos_ag,@notas)`);
    }
    return prod;
  });

  res.status(201).json({ ok: true, data: nuevo });
}

// PUT /api/productos/:id  (edición de datos, no toca stock)
async function actualizar(req, res) {
  const d = leerProducto(req.body || {});

  const pool = await getPool();
  const actualRs = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('SELECT tipo_venta, stock_piezas, stock_gramos FROM productos WHERE id=@id');
  const actual = actualRs.recordset[0];
  if (!actual) throw new ApiError(404, 'Producto no encontrado');

  // Cambiar de pieza a granel (o al revés) con stock dejaría ese stock "invisible":
  // se pide dejarlo en 0 primero desde Inventario.
  if (actual.tipo_venta !== d.tipo_venta) {
    const stockActual = actual.tipo_venta === 'granel' ? Number(actual.stock_gramos) : Number(actual.stock_piezas);
    if (stockActual > 0) {
      throw new ApiError(409, `No se puede cambiar el tipo de venta mientras el producto tenga stock (${stockActual}${actual.tipo_venta === 'granel' ? 'g' : ' pzas'}). Ajústalo a 0 en Inventario primero.`);
    }
  }

  const { recordset } = await inputsProducto(pool.request(), d)
    .input('id', sql.Int, req.params.id)
    .query(`UPDATE productos SET
              nombre=@nombre, categoria_id=@categoria_id, proveedor_id=@proveedor_id, tipo_venta=@tipo_venta,
              precio_compra_paquete=@precio_c, piezas_por_paquete=@piezas,
              precio_venta_pieza=@precio_v, gramaje_paquete=@gramaje, precio_venta_granel_100g=@precio_g,
              fecha_caducidad=@caducidad, stock_minimo=@stock_min, stock_minimo_gramos=@stock_min_g, imagen=@imagen
            OUTPUT INSERTED.*
            WHERE id=@id`);

  if (!recordset[0]) throw new ApiError(404, 'Producto no encontrado');
  res.json({ ok: true, data: recordset[0] });
}

// PATCH /api/productos/:id/entrada  (agregar stock -> registra en `entradas`)
// Pieza: { paquetes_comprados, precio_compra_paquete?, notas? }
// Granel: { gramos_comprados, precio_compra_paquete?, notas? }
async function agregarEntrada(req, res) {
  const body = req.body || {};
  const precioNuevo = parseNumber(body.precio_compra_paquete, 'el precio de compra del paquete', { min: 0, mayorQue: true, opcional: true });
  const notas = optionalText(body.notas, 255);

  const pool = await getPool();
  const actualizado = await withTransaction(pool, async (tx) => {
    const prod = await new sql.Request(tx)
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM productos WITH (UPDLOCK, ROWLOCK) WHERE id=@id AND activo=1');
    const p = prod.recordset[0];
    if (!p) throw new ApiError(404, 'Producto no encontrado');
    const precioCompra = precioNuevo ?? Number(p.precio_compra_paquete);
    const esGranel = p.tipo_venta === 'granel';

    let paquetes; let piezasAg = null; let gramosAg = null;
    if (esGranel) {
      gramosAg = parseNumber(body.gramos_comprados, 'cuántos gramos se compraron', { min: 0, mayorQue: true });
      paquetes = Number(p.gramaje_paquete) > 0 ? Math.ceil(gramosAg / Number(p.gramaje_paquete)) : 1;
    } else {
      paquetes = parseInteger(body.paquetes_comprados, 'cuántos paquetes se compraron', { min: 1 });
      piezasAg = paquetes * Number(p.piezas_por_paquete);
    }

    await new sql.Request(tx)
      .input('producto_id', sql.Int, p.id)
      .input('paquetes', sql.Int, paquetes)
      .input('precio_c', sql.Decimal(10, 2), precioCompra)
      .input('piezas_ag', sql.Int, piezasAg)
      .input('gramos_ag', sql.Decimal(10, 2), gramosAg)
      .input('notas', sql.NVarChar(255), notas)
      .query(`INSERT INTO entradas (producto_id,paquetes_comprados,precio_compra_paquete,piezas_agregadas,gramos_agregados,notas)
              VALUES (@producto_id,@paquetes,@precio_c,@piezas_ag,@gramos_ag,@notas)`);

    const { recordset } = await new sql.Request(tx)
      .input('id', sql.Int, p.id)
      .input('piezas', sql.Int, piezasAg ?? 0)
      .input('gramos', sql.Decimal(10, 2), gramosAg ?? 0)
      .input('precio_c', sql.Decimal(10, 2), precioCompra)
      .query(`UPDATE productos SET stock_piezas = stock_piezas + @piezas, stock_gramos = stock_gramos + @gramos,
                     precio_compra_paquete=@precio_c
              OUTPUT INSERTED.* WHERE id=@id`);
    return recordset[0];
  });

  res.json({ ok: true, data: actualizado });
}

// DELETE /api/productos/:id (baja lógica)
async function eliminar(req, res) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.Int, req.params.id)
    .query('UPDATE productos SET activo=0 WHERE id=@id AND activo=1');
  if (result.rowsAffected[0] === 0) throw new ApiError(404, 'Producto no encontrado');
  res.json({ ok: true, message: 'Producto dado de baja' });
}

module.exports = { listar, obtener, crear, actualizar, agregarEntrada, eliminar, FILTROS_ESTADO };
