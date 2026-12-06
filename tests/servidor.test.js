// Pruebas del servidor tal como lo arranca el programa de escritorio (backend/src/app.js):
// token por arranque, pantallas compiladas, imágenes y manejo de errores.
// No necesitan SQL Server: si la base no responde, la API debe contestar con un error claro.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Base inexistente y tiempos cortos, para que las peticiones a la API fallen rápido
process.env.DB_SERVER = '127.0.0.1';
process.env.DB_PORT = '1';
process.env.DB_USER = 'prueba';
process.env.DB_PASSWORD = 'prueba';

// Carpetas temporales: pantallas falsas e imágenes
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'punto-dulce-'));
const dist = path.join(tmp, 'dist');
const uploads = path.join(tmp, 'uploads');
fs.mkdirSync(dist);
fs.mkdirSync(uploads);
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
fs.writeFileSync(path.join(uploads, 'prod_prueba.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
process.env.POS_UPLOADS_DIR = uploads;

const { crearApp, TOKEN_HEADER } = require('../backend/src/app');
const TOKEN = 'token-de-prueba';

let servidor;
let base;

test.before(async () => {
  const app = crearApp({ token: TOKEN, distDir: dist, logs: false });
  await new Promise((resolve) => { servidor = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

test.after(() => {
  servidor.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const conToken = { headers: { [TOKEN_HEADER]: TOKEN } };

test('la API rechaza peticiones sin token (403)', async () => {
  const r = await fetch(`${base}/api/productos`);
  assert.equal(r.status, 403);
  assert.deepEqual(await r.json(), { ok: false, error: 'Acceso no permitido' });
});

test('la API rechaza un token equivocado (403)', async () => {
  const r = await fetch(`${base}/api/productos`, { headers: { [TOKEN_HEADER]: 'otro' } });
  assert.equal(r.status, 403);
});

test('con token pasa a la API; ruta inexistente da 404 en JSON', async () => {
  const r = await fetch(`${base}/api/no-existe`, conToken);
  assert.equal(r.status, 404);
  const j = await r.json();
  assert.equal(j.ok, false);
  assert.match(j.error, /Ruta no encontrada/);
});

test('sin base de datos la API responde un error JSON, no se cae', async () => {
  const r = await fetch(`${base}/api/categorias`, conToken);
  assert.equal(r.status, 500);
  const j = await r.json();
  assert.equal(j.ok, false);
  assert.ok(j.error);
  // El servidor sigue vivo después del error
  const h = await fetch(`${base}/health`);
  assert.equal(h.status, 200);
});

test('id inválido en la URL responde 400 sin tocar la base', async () => {
  const r = await fetch(`${base}/api/productos/abc`, conToken);
  assert.equal(r.status, 400);
});

test('JSON mal formado responde 400', async () => {
  const r = await fetch(`${base}/api/ventas`, {
    method: 'POST',
    headers: { ...conToken.headers, 'Content-Type': 'application/json' },
    body: '{mal json',
  });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /JSON/);
});

test('venta con carrito vacío responde 400 antes de ir a la base', async () => {
  const r = await fetch(`${base}/api/ventas`, {
    method: 'POST',
    headers: { ...conToken.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [] }),
  });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /carrito está vacío/);
});

test('sirve las pantallas compiladas en la raíz', async () => {
  const r = await fetch(`${base}/`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /id="root"/);
});

test('las rutas del frontend (/ventas, /cortes…) regresan index.html', async () => {
  for (const ruta of ['/ventas', '/productos', '/historial-ventas']) {
    const r = await fetch(base + ruta);
    assert.equal(r.status, 200, ruta);
    assert.match(await r.text(), /id="root"/, ruta);
  }
});

test('sirve imágenes de productos desde POS_UPLOADS_DIR', async () => {
  const r = await fetch(`${base}/uploads/prod_prueba.png`);
  assert.equal(r.status, 200);
  const r404 = await fetch(`${base}/uploads/no-existe.png`);
  assert.equal(r404.status, 404);
});

test('la subida de imágenes rechaza archivos que no son imagen', async () => {
  const form = new FormData();
  form.append('imagen', new Blob(['hola'], { type: 'text/plain' }), 'nota.txt');
  const r = await fetch(`${base}/api/uploads/imagen`, { method: 'POST', headers: conToken.headers, body: form });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Formato de imagen/);
});

test('la subida de imágenes guarda el archivo en POS_UPLOADS_DIR', async () => {
  const form = new FormData();
  form.append('imagen', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), 'foto.png');
  const r = await fetch(`${base}/api/uploads/imagen`, { method: 'POST', headers: conToken.headers, body: form });
  assert.equal(r.status, 201);
  const { data } = await r.json();
  assert.ok(fs.existsSync(path.join(uploads, data.filename)));
  const img = await fetch(base + data.url);
  assert.equal(img.status, 200);
});

test('modo web (sin token) no exige token y permite CORS', async () => {
  const app = crearApp({ logs: false });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  try {
    const r = await fetch(`http://127.0.0.1:${s.address().port}/api/no-existe`, { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(r.status, 404); // llegó a la API sin token
    assert.ok(r.headers.get('access-control-allow-origin'));
  } finally {
    s.close();
  }
});
