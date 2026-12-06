// Pruebas de la configuración de conexión del escritorio (electron/conexion.js) que no
// necesitan Electron: limpieza de datos, mensajes de error y una prueba de conexión fallida.
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizar, traducir, probar } = require('../electron/conexion');

test('normalizar pone valores por defecto y limpia espacios', () => {
  const c = normalizar({ servidor: '  192.168.1.20 ', usuario: ' sa ', contrasena: ' clave ' });
  assert.equal(c.servidor, '192.168.1.20');
  assert.equal(c.usuario, 'sa');
  assert.equal(c.contrasena, ' clave '); // la contraseña no se recorta
  assert.equal(c.base, 'PuntoDulceDB');
  assert.equal(c.puerto, 1433);
  assert.equal(c.cifrar, false);
  assert.equal(c.confiarCertificado, true);
});

test('normalizar corrige puertos inválidos', () => {
  assert.equal(normalizar({ puerto: '1500' }).puerto, 1500);
  assert.equal(normalizar({ puerto: 'abc' }).puerto, 1433);
  assert.equal(normalizar({ puerto: 70000 }).puerto, 1433);
  assert.equal(normalizar({ puerto: 0 }).puerto, 1433);
});

test('traducir convierte errores de SQL Server en mensajes claros', () => {
  assert.match(traducir(new Error("Login failed for user 'sa'.")), /Usuario o contraseña incorrectos/);
  assert.match(traducir(new Error('Cannot open database "X" requested by the login.')), /no existe/);
  assert.match(traducir(new Error('getaddrinfo ENOTFOUND servidor-x')), /No se encontró el servidor/);
  assert.match(traducir(new Error('Failed to connect to localhost:1433 - Could not connect (sequence)')), /no respondió/);
  assert.equal(traducir(new Error('otra cosa')), 'otra cosa');
});

test('probar con un servidor apagado regresa ok:false con mensaje claro (no lanza)', async () => {
  const r = await probar({ servidor: '127.0.0.1', puerto: 1, usuario: 'x', contrasena: 'x' });
  assert.equal(r.ok, false);
  assert.match(r.error, /no respondió/);
});
