const { sql, getPool } = require('../config/db');
const { round2 } = require('../services/pricing.service');
const { lineasNetas, RANGO_VENTAS } = require('../services/reportes.sql');
const { parseFecha } = require('../utils/validate');

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * GET /api/reinversion?desde=&hasta=     (sin fechas = hoy)
 *
 * "¿Cuánto efectivo separo para cada proveedor?"
 * Por cada proveedor suma el COSTO DE COMPRA de lo vendido en el periodo
 * (no el precio de venta). Ej.: 2 papas de costo $16 vendidas a $20 -> $32.
 *
 *  - El costo es el que tenía el producto al momento de vender (subtotal - ganancia).
 *  - Neto de devoluciones.
 *  - Los fiados cuentan el día en que se liquidan (es cuando entra el dinero).
 *  - Se agrupa por el proveedor ACTUAL de cada producto.
 *  - Proveedores marcados "no incluir en reinversión" (ej. servicios, copias) y
 *    productos sin proveedor se regresan APARTE: nunca se mezclan en el total.
 */
async function resumen(req, res) {
  let desde = parseFecha(req.query.desde, 'la fecha inicial', { opcional: true }) || hoyISO();
  let hasta = parseFecha(req.query.hasta, 'la fecha final', { opcional: true }) || desde;
  if (desde > hasta) [desde, hasta] = [hasta, desde];

  const pool = await getPool();
  const { recordset: filas } = await pool.request()
    .input('desde', sql.VarChar(10), desde)
    .input('hasta', sql.VarChar(10), hasta)
    .query(`
      SELECT p.proveedor_id, p.id AS producto_id, p.nombre AS producto, p.tipo_venta,
             SUM(ln.piezas)                 AS piezas,
             SUM(ln.gramos)                 AS gramos,
             SUM(ln.subtotal)               AS venta,
             SUM(ln.subtotal - ln.ganancia) AS costo
      FROM (${lineasNetas(RANGO_VENTAS)}) ln
      JOIN productos p ON p.id = ln.producto_id
      GROUP BY p.proveedor_id, p.id, p.nombre, p.tipo_venta
      HAVING SUM(ln.subtotal) <> 0 OR SUM(ln.piezas) <> 0 OR SUM(ln.gramos) <> 0
    `);

  const { recordset: proveedores } = await pool.request().query(`
    SELECT id, nombre, telefono, contacto, incluir_en_reposicion FROM proveedores ORDER BY nombre
  `);

  const grupos = new Map(proveedores.map((pv) => [pv.id, {
    proveedor_id: pv.id, nombre: pv.nombre, telefono: pv.telefono, contacto: pv.contacto,
    incluir: !!pv.incluir_en_reposicion,
    costo: 0, venta: 0, piezas: 0, gramos: 0, productos: [],
  }]));
  const sinProveedor = { proveedor_id: null, nombre: 'Sin proveedor asignado', costo: 0, venta: 0, piezas: 0, gramos: 0, productos: [] };

  for (const f of filas) {
    const g = (f.proveedor_id && grupos.get(f.proveedor_id)) || sinProveedor;
    const prod = {
      producto_id: f.producto_id, producto: f.producto, tipo_venta: f.tipo_venta,
      piezas: Number(f.piezas), gramos: round2(Number(f.gramos)),
      venta: round2(Number(f.venta)), costo: round2(Number(f.costo)),
    };
    g.productos.push(prod);
    g.costo = round2(g.costo + prod.costo);
    g.venta = round2(g.venta + prod.venta);
    g.piezas += prod.piezas;
    g.gramos = round2(g.gramos + prod.gramos);
  }

  const ordenar = (lista) => lista.sort((a, b) => b.costo - a.costo || a.nombre.localeCompare(b.nombre));
  for (const g of [...grupos.values(), sinProveedor]) g.productos.sort((a, b) => b.costo - a.costo);

  const todos = [...grupos.values()];
  const incluidos = ordenar(todos.filter((g) => g.incluir));
  const excluidos = ordenar(todos.filter((g) => !g.incluir && g.productos.length > 0));
  const conMovimiento = incluidos.filter((g) => g.productos.length > 0);

  res.json({
    ok: true,
    data: {
      desde,
      hasta,
      // Lo que hay que separar en efectivo para resurtir (solo proveedores físicos incluidos)
      total_reponer: round2(conMovimiento.reduce((s, g) => s + g.costo, 0)),
      total_venta: round2(conMovimiento.reduce((s, g) => s + g.venta, 0)),
      proveedores: incluidos,            // todos los incluidos (los que no vendieron, en $0)
      sin_proveedor: sinProveedor.productos.length ? sinProveedor : null,
      excluidos,
      total_sin_proveedor: sinProveedor.costo,
      total_excluidos: round2(excluidos.reduce((s, g) => s + g.costo, 0)),
    },
  });
}

module.exports = { resumen };
