// Pruebas del cálculo de precios y promociones (backend/src/services/pricing.service.js).
// No necesitan base de datos. Correr con: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { calcularCarrito, round2, costoUnitarioPieza, costoUnitarioGranel } = require('../backend/src/services/pricing.service');

// Producto por pieza: paquete de 10 a $50 -> costo $5 por pieza
const pieza = (id, precio, extra = {}) => ({
  id, nombre: `P${id}`, tipo_venta: 'pieza', precio_venta_pieza: precio,
  precio_compra_paquete: 50, piezas_por_paquete: 10, ...extra,
});
// Producto a granel: bolsa de 1000 g a $100 -> costo $10 por 100 g
const granel = (id, precio100, extra = {}) => ({
  id, nombre: `G${id}`, tipo_venta: 'granel', precio_venta_granel_100g: precio100,
  precio_compra_paquete: 100, gramaje_paquete: 1000, ...extra,
});
const promo = (o) => ({ id: 1, nombre: 'Promo', tipo: 'cantidad', cantidad_minima: 0, cantidad_promo: 0, precio_promo: 0, descuento_pct: 0, mezcla_productos: false, producto_ids: [], ...o });

test('round2 redondea a centavos sin errores de punto flotante', () => {
  assert.equal(round2(0.1 + 0.2), 0.3);
  assert.equal(round2(1.005), 1.01);
  assert.equal(round2('2.499'), 2.5);
});

test('costo unitario de pieza y de granel', () => {
  assert.equal(costoUnitarioPieza(pieza(1, 8)), 5);
  assert.equal(costoUnitarioPieza(pieza(1, 8, { piezas_por_paquete: 0 })), 0);
  assert.equal(costoUnitarioGranel(granel(1, 18)), 10);
  assert.equal(costoUnitarioGranel(granel(1, 18, { gramaje_paquete: 0 })), 0);
});

test('sin promociones cobra precio normal y calcula ganancia', () => {
  const [l] = calcularCarrito([{ producto: pieza(1, 8), cantidad: 3 }], []);
  assert.equal(l.subtotal, 24);
  assert.equal(l.ganancia, 9); // 24 - 3*5
  assert.equal(l.costo_unitario, 5);
  assert.equal(l.promo_aplicada, null);
});

test('granel cobra por gramos y nunca aplica promociones', () => {
  const p = granel(2, 18);
  const [l] = calcularCarrito([{ producto: p, gramos: 250 }], [promo({ producto_ids: [2], cantidad_promo: 1, precio_promo: 1 })]);
  assert.equal(l.subtotal, 45); // 2.5 * 18
  assert.equal(l.ganancia, 20); // 45 - 2.5*10
  assert.equal(l.gramos, 250);
  assert.equal(l.cantidad, null);
  assert.equal(l.promo_aplicada, null);
});

test('promo por cantidad (3 x $20): grupos completos con promo y el resto a precio normal', () => {
  const [l] = calcularCarrito(
    [{ producto: pieza(1, 8), cantidad: 7 }],
    [promo({ producto_ids: [1], cantidad_minima: 3, cantidad_promo: 3, precio_promo: 20 })],
  );
  assert.equal(l.subtotal, 48); // 2 grupos * 20 + 1 * 8
  assert.equal(l.ganancia, 13); // 48 - 7*5
  assert.match(l.promo_aplicada, /3 x \$20/);
});

test('promo por cantidad no aplica si no se alcanza el mínimo', () => {
  const [l] = calcularCarrito(
    [{ producto: pieza(1, 8), cantidad: 2 }],
    [promo({ producto_ids: [1], cantidad_minima: 3, cantidad_promo: 3, precio_promo: 20 })],
  );
  assert.equal(l.subtotal, 16);
  assert.equal(l.promo_aplicada, null);
});

test('una "promo" más cara que el precio normal no se aplica', () => {
  const [l] = calcularCarrito(
    [{ producto: pieza(1, 8), cantidad: 3 }],
    [promo({ producto_ids: [1], cantidad_minima: 3, cantidad_promo: 3, precio_promo: 30 })],
  );
  assert.equal(l.subtotal, 24);
  assert.equal(l.promo_aplicada, null);
});

test('descuento porcentual', () => {
  const [l] = calcularCarrito(
    [{ producto: pieza(1, 10), cantidad: 4 }],
    [promo({ tipo: 'descuento_pct', producto_ids: [1], cantidad_minima: 2, descuento_pct: 25 })],
  );
  assert.equal(l.subtotal, 30);
  assert.equal(l.ganancia, 10);
  assert.match(l.promo_aplicada, /-25%/);
});

test('descuento mayor a 100% se limita a 100% (nunca total negativo)', () => {
  const [l] = calcularCarrito(
    [{ producto: pieza(1, 10), cantidad: 1 }],
    [promo({ tipo: 'descuento_pct', producto_ids: [1], descuento_pct: 150 })],
  );
  assert.equal(l.subtotal, 0);
});

test('precio especial por pieza', () => {
  const [l] = calcularCarrito(
    [{ producto: pieza(1, 10), cantidad: 5 }],
    [promo({ tipo: 'precio_especial', producto_ids: [1], cantidad_minima: 5, precio_promo: 7 })],
  );
  assert.equal(l.subtotal, 35);
  assert.match(l.promo_aplicada, /\$7\/pza/);
});

test('promo mezclada suma piezas de varios productos y reparte el precio sin perder centavos', () => {
  const a = pieza(1, 3);
  const b = pieza(2, 2);
  const lineas = calcularCarrito(
    [{ producto: a, cantidad: 1 }, { producto: b, cantidad: 2 }],
    [promo({ mezcla_productos: true, producto_ids: [1, 2], cantidad_minima: 3, cantidad_promo: 3, precio_promo: 5 })],
  );
  const total = round2(lineas.reduce((s, l) => s + l.subtotal, 0));
  assert.equal(total, 5); // normal sería 3 + 4 = 7
  lineas.forEach((l) => assert.match(l.promo_aplicada, /mezcla 3 x \$5/));
});

test('promo mezclada: las piezas que sobran del grupo se cobran a precio normal', () => {
  const a = pieza(1, 3);
  const b = pieza(2, 2);
  const lineas = calcularCarrito(
    [{ producto: a, cantidad: 2 }, { producto: b, cantidad: 2 }],
    [promo({ mezcla_productos: true, producto_ids: [1, 2], cantidad_minima: 3, cantidad_promo: 3, precio_promo: 6 })],
  );
  const total = round2(lineas.reduce((s, l) => s + l.subtotal, 0));
  // Grupo de 3 con los más caros (3+3+2 = 8 -> $6) y sobra una pieza de $2
  assert.equal(total, 8);
});

test('el resultado de la promo mezclada no depende del orden del carrito', () => {
  const a = pieza(1, 3);
  const b = pieza(2, 2);
  const p = [promo({ mezcla_productos: true, producto_ids: [1, 2], cantidad_minima: 3, cantidad_promo: 3, precio_promo: 6 })];
  const t1 = calcularCarrito([{ producto: a, cantidad: 2 }, { producto: b, cantidad: 2 }], p).reduce((s, l) => s + l.subtotal, 0);
  const t2 = calcularCarrito([{ producto: b, cantidad: 2 }, { producto: a, cantidad: 2 }], p).reduce((s, l) => s + l.subtotal, 0);
  assert.equal(round2(t1), round2(t2));
});

test('una pieza cubierta por la primera promo no se vuelve a evaluar en otra', () => {
  const lineas = calcularCarrito(
    [{ producto: pieza(1, 10), cantidad: 2 }],
    [
      promo({ id: 1, tipo: 'precio_especial', producto_ids: [1], precio_promo: 9 }),
      promo({ id: 2, tipo: 'precio_especial', producto_ids: [1], precio_promo: 5 }),
    ],
  );
  assert.equal(lineas[0].subtotal, 18);
});

test('carrito mixto (pieza + granel) regresa una línea por producto', () => {
  const lineas = calcularCarrito([{ producto: pieza(1, 8), cantidad: 1 }, { producto: granel(2, 20), gramos: 100 }], []);
  assert.equal(lineas.length, 2);
  assert.equal(round2(lineas.reduce((s, l) => s + l.subtotal, 0)), 28);
});
