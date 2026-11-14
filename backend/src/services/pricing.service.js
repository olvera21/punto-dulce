/**
 * Calcula el precio de un carrito completo, aplicando promociones.
 *
 * Cada producto puede venderse de dos formas (producto.tipo_venta):
 *  - 'pieza'  -> el item trae {cantidad} piezas.
 *  - 'granel' -> el item trae {gramos} gramos; las promociones NO aplican
 *    a productos a granel (no tiene sentido "3x$10" sobre peso libre),
 *    se cobran siempre a su precio por 100g.
 *
 * Dos modos de promoción (solo relevantes para productos por pieza):
 *  - Normal (mezcla_productos = false): cada producto acumula su propia
 *    cantidad para alcanzar cantidad_minima (como antes).
 *  - Mezclada (mezcla_productos = true): la cantidad_minima/cantidad_promo
 *    se cuenta SUMANDO las piezas de todos los productos incluidos en la
 *    promo. Ej. "2 paletas (cualquier sabor) x $3": si el cliente lleva
 *    1 paleta blanca + 1 paleta azul, cuenta como 2 y aplica la promo.
 *
 * Prioridad: las promociones se evalúan en orden de id ascendente; una vez
 * que una unidad de un producto queda cubierta por una promo, no vuelve a
 * evaluarse contra promociones posteriores.
 *
 * @param {Array<{producto:object, cantidad?:number, gramos?:number}>} items
 * @param {Array} promociones  activas, cada una con su lista producto_ids
 * @returns {Array} líneas con subtotal/ganancia/promo_aplicada por producto
 */
function calcularCarrito(items, promociones) {
  const itemsPieza = items.filter((i) => i.producto.tipo_venta !== 'granel');
  const itemsGranel = items.filter((i) => i.producto.tipo_venta === 'granel');

  const restante = new Map(itemsPieza.map((i) => [i.producto.id, { producto: i.producto, cantidad: i.cantidad }]));
  const resultado = new Map(itemsPieza.map((i) => [i.producto.id, { subtotal: 0, ganancia: 0, promo_aplicada: null }]));

  const promosOrdenadas = [...(promociones || [])].sort((a, b) => a.id - b.id);

  for (const promo of promosOrdenadas) {
    const involucrados = [...restante.values()].filter((r) => r.cantidad > 0 && promo.producto_ids.includes(r.producto.id));
    if (involucrados.length === 0) continue;

    if (promo.mezcla_productos && (promo.tipo === 'cantidad' || promo.tipo === 'combo')) {
      aplicarPromoMezclada(promo, involucrados, resultado);
    } else {
      for (const r of involucrados) {
        const aplicado = aplicarPromoIndividual(promo, r.producto, r.cantidad);
        if (aplicado) {
          const acc = resultado.get(r.producto.id);
          acc.subtotal += aplicado.subtotal;
          acc.ganancia += aplicado.ganancia;
          acc.promo_aplicada = aplicado.promo_aplicada;
          r.cantidad = 0;
        }
      }
    }
  }

  // Lo que no quedó cubierto por ninguna promo se cobra a precio normal
  for (const r of restante.values()) {
    if (r.cantidad > 0) {
      const costo = costoUnitarioPieza(r.producto);
      const sub = round2(r.cantidad * Number(r.producto.precio_venta_pieza));
      const acc = resultado.get(r.producto.id);
      acc.subtotal = round2(acc.subtotal + sub);
      acc.ganancia = round2(acc.ganancia + (sub - r.cantidad * costo));
    }
  }

  const lineasPieza = itemsPieza.map((i) => {
    const acc = resultado.get(i.producto.id);
    return {
      producto: i.producto,
      cantidad: i.cantidad,
      gramos: null,
      subtotal: round2(acc.subtotal),
      ganancia: round2(acc.ganancia),
      costo_unitario: round2(costoUnitarioPieza(i.producto)),
      precio_unitario: Number(i.producto.precio_venta_pieza),
      promo_aplicada: acc.promo_aplicada,
    };
  });

  // Productos a granel: siempre a precio por 100g, sin promociones.
  const lineasGranel = itemsGranel.map((i) => {
    const gramos = Number(i.gramos);
    const precioPor100g = Number(i.producto.precio_venta_granel_100g);
    const costoPor100g = costoUnitarioGranel(i.producto);
    const subtotal = round2((gramos / 100) * precioPor100g);
    const costo = round2((gramos / 100) * costoPor100g);
    return {
      producto: i.producto,
      cantidad: null,
      gramos,
      subtotal,
      ganancia: round2(subtotal - costo),
      costo_unitario: round2(costoPor100g),
      precio_unitario: precioPor100g,
      promo_aplicada: null,
    };
  });

  return [...lineasPieza, ...lineasGranel];
}

/**
 * Aplica una promo "mezclada": suma piezas de varios productos y reparte el precio de grupo entre ellos.
 * - Las piezas de la promo se asignan primero a los productos más caros (lo que más le conviene al
 *   cliente) y así el resultado no depende del orden en que se agregaron al carrito.
 * - El precio del grupo se reparte sin perder centavos (la última línea absorbe el redondeo).
 * - Solo se aplica si sale más barato que el precio normal de esas mismas piezas.
 */
function aplicarPromoMezclada(promo, involucrados, resultado) {
  const cantidadPromo = Number(promo.cantidad_promo);
  const precioPromo = Number(promo.precio_promo);
  const totalQty = involucrados.reduce((s, r) => s + r.cantidad, 0);
  if (totalQty < Number(promo.cantidad_minima) || cantidadPromo <= 0 || precioPromo <= 0) return;

  const grupos = Math.floor(totalQty / cantidadPromo);
  if (grupos === 0) return; // no alcanza para completar ni un grupo, se deja para precio normal

  const ordenados = [...involucrados].sort((a, b) =>
    Number(b.producto.precio_venta_pieza) - Number(a.producto.precio_venta_pieza) || a.producto.id - b.producto.id);

  // Primero se calcula qué piezas cubriría la promo, para comparar contra el precio normal.
  let porAsignar = grupos * cantidadPromo;
  const asignacion = [];
  for (const r of ordenados) {
    if (porAsignar <= 0) break;
    const asignadas = Math.min(r.cantidad, porAsignar);
    if (asignadas <= 0) continue;
    asignacion.push({ r, asignadas });
    porAsignar -= asignadas;
  }

  const totalPromo = round2(grupos * precioPromo);
  const totalNormal = round2(asignacion.reduce((s, a) => s + a.asignadas * Number(a.r.producto.precio_venta_pieza), 0));
  if (totalPromo >= totalNormal) return; // la "promo" no abarata: se cobra a precio normal

  const etiqueta = `${promo.nombre}: mezcla ${cantidadPromo} x $${precioPromo}`;
  const precioPorPieza = precioPromo / cantidadPromo;
  let acumulado = 0;
  asignacion.forEach(({ r, asignadas }, idx) => {
    const sub = idx === asignacion.length - 1
      ? round2(totalPromo - acumulado)
      : round2(asignadas * precioPorPieza);
    acumulado = round2(acumulado + sub);

    const costo = costoUnitarioPieza(r.producto);
    const acc = resultado.get(r.producto.id);
    acc.subtotal = round2(acc.subtotal + sub);
    acc.ganancia = round2(acc.ganancia + (sub - asignadas * costo));
    acc.promo_aplicada = etiqueta;
    r.cantidad -= asignadas;
  });
}

/**
 * Aplica una promo "normal" (no mezclada) a un solo producto con su propia cantidad.
 * Devuelve null si la promo no aplica o si NO resulta más barata que el precio normal.
 */
function aplicarPromoIndividual(promo, producto, cantidad) {
  const precio = Number(producto.precio_venta_pieza);
  const costo = costoUnitarioPieza(producto);
  const normal = round2(cantidad * precio);
  const cantidadMinima = Number(promo.cantidad_minima);
  const cantidadPromo = Number(promo.cantidad_promo);
  const precioPromo = Number(promo.precio_promo);
  const descuento = Number(promo.descuento_pct);

  let subtotal = null;
  let etiqueta = null;
  if (promo.tipo === 'cantidad' || promo.tipo === 'combo') {
    if (cantidad < cantidadMinima || cantidadPromo <= 0 || precioPromo <= 0) return null;
    const grupos = Math.floor(cantidad / cantidadPromo);
    const resto = cantidad % cantidadPromo;
    subtotal = round2(grupos * precioPromo + resto * precio);
    etiqueta = `${promo.nombre}: ${cantidadPromo} x $${precioPromo}`;
  } else if (promo.tipo === 'descuento_pct') {
    if (cantidad < cantidadMinima || descuento <= 0) return null;
    subtotal = round2(cantidad * precio * (1 - Math.min(descuento, 100) / 100));
    etiqueta = `${promo.nombre}: -${descuento}%`;
  } else if (promo.tipo === 'precio_especial') {
    if (cantidad < cantidadMinima || precioPromo <= 0) return null;
    subtotal = round2(cantidad * precioPromo);
    etiqueta = `${promo.nombre}: $${precioPromo}/pza`;
  } else {
    return null;
  }

  if (subtotal >= normal) return null; // nunca cobrar más (ni igual) que a precio normal
  return { subtotal, ganancia: round2(subtotal - cantidad * costo), promo_aplicada: etiqueta };
}

function costoUnitarioPieza(producto) {
  return producto.piezas_por_paquete > 0 ? Number(producto.precio_compra_paquete) / Number(producto.piezas_por_paquete) : 0;
}

/** Costo por cada 100g, a partir del costo del paquete a granel y su gramaje total. */
function costoUnitarioGranel(producto) {
  return producto.gramaje_paquete > 0 ? (Number(producto.precio_compra_paquete) / Number(producto.gramaje_paquete)) * 100 : 0;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

module.exports = { calcularCarrito, round2, costoUnitarioPieza, costoUnitarioGranel };
