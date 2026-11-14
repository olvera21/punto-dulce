/**
 * Fragmentos SQL compartidos por los reportes.
 *
 * LINEAS_NETAS: cada línea vendida, neta de lo que se devolvió de ella.
 *   costo = subtotal - ganancia  -> es el costo de compra REAL de lo vendido,
 *   con el costo que tenía el producto en el momento de la venta (sin el
 *   redondeo a centavos de costo_unitario).
 *
 * Se le puede agregar un WHERE sobre `v` (ventas) con lineasNetas('...').
 */
function lineasNetas(whereVentas = '') {
  return `
  SELECT dv.producto_id, dv.venta_id, v.fecha,
         COALESCE(dv.cantidad,0)        - COALESCE(dd.piezas,0)   AS piezas,
         COALESCE(dv.cantidad_gramos,0) - COALESCE(dd.gramos,0)   AS gramos,
         dv.subtotal - COALESCE(dd.subtotal,0)                    AS subtotal,
         dv.ganancia - COALESCE(dd.ganancia,0)                    AS ganancia
  FROM detalle_ventas dv
  JOIN ventas v ON v.id = dv.venta_id
  OUTER APPLY (SELECT SUM(cantidad_devuelta) AS piezas, SUM(cantidad_gramos_devuelta) AS gramos,
                      SUM(subtotal_devuelto) AS subtotal, SUM(ganancia_devuelta) AS ganancia
               FROM devoluciones_detalle WHERE detalle_venta_id = dv.id) dd
  ${whereVentas ? `WHERE ${whereVentas}` : ''}
`;
}

// Filtro de rango de fechas sobre ventas (usa el índice IX_ventas_fecha).
const RANGO_VENTAS = 'v.fecha >= CAST(@desde AS DATE) AND v.fecha < DATEADD(day, 1, CAST(@hasta AS DATE))';

module.exports = { lineasNetas, RANGO_VENTAS, LINEAS_NETAS: lineasNetas() };
