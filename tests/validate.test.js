// Pruebas de las validaciones de datos que recibe la API (backend/src/utils/validate.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../backend/src/utils/validate');

const lanza400 = (fn, mensaje) => assert.throws(fn, (e) => e.status === 400 && (!mensaje || mensaje.test(e.message)));

test('parseId acepta enteros positivos (también como texto) y rechaza lo demás', () => {
  assert.equal(v.parseId(5), 5);
  assert.equal(v.parseId('12'), 12);
  for (const malo of [0, -1, 1.5, 'abc', '', null, undefined]) lanza400(() => v.parseId(malo));
});

test('optionalId: vacío es null', () => {
  assert.equal(v.optionalId(''), null);
  assert.equal(v.optionalId(null), null);
  assert.equal(v.optionalId('3'), 3);
});

test('parseInteger respeta mínimo y opcional', () => {
  assert.equal(v.parseInteger('4', 'la cantidad', { min: 1 }), 4);
  lanza400(() => v.parseInteger('0', 'la cantidad', { min: 1 }), /mayor o igual a 1/);
  lanza400(() => v.parseInteger('2.5', 'la cantidad'));
  assert.equal(v.parseInteger('', 'la cantidad', { opcional: true }), null);
  lanza400(() => v.parseInteger('', 'la cantidad'), /Indica la cantidad/);
});

test('parseNumber con mayorQue y máximo', () => {
  assert.equal(v.parseNumber('2.5', 'los gramos', { mayorQue: true }), 2.5);
  lanza400(() => v.parseNumber('0', 'los gramos', { mayorQue: true }), /mayor a 0/);
  lanza400(() => v.parseNumber('120', 'el descuento', { max: 100 }), /máximo 100/);
  lanza400(() => v.parseNumber('NaN', 'el precio'));
});

test('parseFecha valida formato y fechas reales', () => {
  assert.equal(v.parseFecha('2026-12-05'), '2026-12-05');
  assert.equal(v.parseFecha('2026-12-05T10:00:00'), '2026-12-05');
  lanza400(() => v.parseFecha('05/12/2026'), /AAAA-MM-DD/);
  lanza400(() => v.parseFecha('2026-02-30'), /no es una fecha válida/);
  assert.equal(v.parseFecha('', 'la fecha', { opcional: true }), null);
});

test('textos: recorte y obligatorios', () => {
  assert.equal(v.optionalText('  hola  '), 'hola');
  assert.equal(v.optionalText('abcdef', 3), 'abc');
  assert.equal(v.optionalText('   '), null);
  assert.equal(v.requiredText(' Paleta ', 'el nombre', 10), 'Paleta');
  lanza400(() => v.requiredText('', 'el nombre'), /El nombre es obligatorio/);
  lanza400(() => v.requiredText('x'.repeat(11), 'el nombre', 10), /más de 10/);
});
