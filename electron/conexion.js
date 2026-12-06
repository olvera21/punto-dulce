// Datos de conexión a SQL Server del programa de escritorio.
// Se guardan en %APPDATA%\Punto Dulce\conexion.json; la contraseña va cifrada con la
// cuenta de Windows (safeStorage), así que ese archivo no sirve copiado a otra computadora.
const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const DEFAULTS = {
  servidor: 'localhost',
  instancia: '',
  puerto: 1433,
  base: 'PuntoDulceDB',
  usuario: '',
  contrasena: '',
  cifrar: false,
  confiarCertificado: true,
};

const archivo = () => path.join(app.getPath('userData'), 'conexion.json');

async function cifrar(texto) {
  if (!texto) return { tipo: 'vacia', valor: '' };
  if (await safeStorage.isAsyncEncryptionAvailable()) {
    return { tipo: 'safeStorage', valor: (await safeStorage.encryptStringAsync(texto)).toString('base64') };
  }
  return { tipo: 'texto', valor: texto };
}

async function descifrar(c) {
  if (!c || c.tipo === 'vacia') return '';
  if (c.tipo === 'safeStorage') {
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(c.valor, 'base64'));
    return result;
  }
  return c.valor || '';
}

/** Conexión guardada, o null si todavía no se configura (o no se pudo leer). */
async function leer() {
  let guardada;
  try {
    guardada = JSON.parse(fs.readFileSync(archivo(), 'utf8'));
  } catch {
    return null;
  }
  const { contrasena, ...resto } = guardada;
  try {
    return { ...DEFAULTS, ...resto, contrasena: await descifrar(contrasena) };
  } catch (err) {
    // Contraseña cifrada con otra cuenta de Windows: se vuelve a pedir
    console.error('No se pudo descifrar la contraseña guardada:', err.message);
    return { ...DEFAULTS, ...resto, contrasena: '' };
  }
}

/**
 * Valores para llenar el formulario la primera vez. En desarrollo toma los de
 * backend/.env, que es la misma base que ya usa el sistema web.
 */
function sugerida() {
  const env = path.join(__dirname, '..', 'backend', '.env');
  if (!fs.existsSync(env)) return { ...DEFAULTS };
  const e = require('dotenv').parse(fs.readFileSync(env));
  return normalizar({
    servidor: e.DB_SERVER,
    instancia: e.DB_INSTANCE,
    puerto: e.DB_PORT,
    base: e.DB_NAME,
    usuario: e.DB_USER,
    contrasena: e.DB_PASSWORD,
    cifrar: e.DB_ENCRYPT === 'true',
    confiarCertificado: e.DB_TRUST_SERVER_CERT !== 'false',
  });
}

function normalizar(c = {}) {
  const puerto = parseInt(c.puerto, 10);
  return {
    servidor: String(c.servidor || DEFAULTS.servidor).trim(),
    instancia: String(c.instancia || '').trim(),
    puerto: Number.isInteger(puerto) && puerto > 0 && puerto < 65536 ? puerto : DEFAULTS.puerto,
    base: String(c.base || DEFAULTS.base).trim(),
    usuario: String(c.usuario || '').trim(),
    contrasena: String(c.contrasena || ''),
    cifrar: !!c.cifrar,
    confiarCertificado: c.confiarCertificado !== false,
  };
}

async function guardar(c) {
  const n = normalizar(c);
  fs.mkdirSync(path.dirname(archivo()), { recursive: true });
  fs.writeFileSync(archivo(), JSON.stringify({ ...n, contrasena: await cifrar(n.contrasena) }, null, 2));
  return n;
}

/** Pasa la conexión a las variables que lee backend/src/config/db.js. */
function aplicarAlEntorno(c) {
  process.env.DB_SERVER = c.servidor;
  process.env.DB_INSTANCE = c.instancia;
  process.env.DB_PORT = String(c.puerto);
  process.env.DB_NAME = c.base;
  process.env.DB_USER = c.usuario;
  process.env.DB_PASSWORD = c.contrasena;
  process.env.DB_ENCRYPT = c.cifrar ? 'true' : 'false';
  process.env.DB_TRUST_SERVER_CERT = c.confiarCertificado ? 'true' : 'false';
}

/** Configuración para el paquete mssql (la misma forma que arma db.js). */
function aMssql(c) {
  return {
    server: c.servidor,
    ...(c.instancia ? {} : { port: c.puerto }),
    database: c.base,
    user: c.usuario,
    password: c.contrasena,
    options: {
      ...(c.instancia ? { instanceName: c.instancia } : {}),
      encrypt: c.cifrar,
      trustServerCertificate: c.confiarCertificado,
      useUTC: false,
    },
    connectionTimeout: 8000,
    requestTimeout: 8000,
  };
}

/**
 * Prueba una conexión sin tocar el pool del sistema. Además confirma que la base
 * sea la del punto de venta (que tenga la tabla de productos).
 */
async function probar(c) {
  const sql = require('mssql');
  const n = normalizar(c);
  const pool = new sql.ConnectionPool(aMssql(n));
  try {
    await pool.connect();
    const r = await pool.request().query(`
      SELECT DB_NAME() AS base,
             CASE WHEN OBJECT_ID('dbo.productos') IS NULL THEN NULL
                  ELSE (SELECT COUNT(*) FROM dbo.productos) END AS productos`);
    const fila = r.recordset[0];
    if (fila.productos === null) {
      return { ok: false, error: `Se conectó a "${fila.base}", pero esa base no tiene las tablas del punto de venta.` };
    }
    return { ok: true, base: fila.base, productos: fila.productos };
  } catch (err) {
    return { ok: false, error: traducir(err) };
  } finally {
    pool.close().catch(() => {});
  }
}

function traducir(err) {
  const m = String(err?.message || err);
  if (/Login failed/i.test(m)) return 'Usuario o contraseña incorrectos (o ese usuario no tiene acceso a la base).';
  if (/Cannot open database/i.test(m)) return 'La base de datos no existe o el usuario no tiene permiso para abrirla.';
  if (/ENOTFOUND|getaddrinfo/i.test(m)) return 'No se encontró el servidor. Revisa el nombre o la IP.';
  if (/ECONNREFUSED|ETIMEOUT|Failed to connect|timeout/i.test(m)) {
    return 'El servidor no respondió. Revisa que SQL Server esté encendido, que TCP/IP esté habilitado y el puerto (o la instancia) sea correcto.';
  }
  return m;
}

module.exports = { leer, sugerida, guardar, aplicarAlEntorno, probar, traducir, normalizar };
