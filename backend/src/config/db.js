const sql = require('mssql');
require('dotenv').config();

/**
 * Arma la configuración a partir de las variables de entorno. Es función para que el
 * programa de escritorio pueda cambiar de conexión sin reiniciarse (ver reconectar()).
 * @returns {sql.config}
 */
function construirConfig() {
  // DB_INSTANCE: instancia con nombre (ej. SQLEXPRESS). Si se usa, el puerto lo resuelve
  // el servicio SQL Server Browser y DB_PORT se ignora.
  const instancia = process.env.DB_INSTANCE || undefined;

  return {
    server: process.env.DB_SERVER || 'localhost',
    ...(instancia ? {} : { port: parseInt(process.env.DB_PORT || '1433', 10) }),
    database: process.env.DB_NAME || 'PuntoDulceDB',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
      ...(instancia ? { instanceName: instancia } : {}),
      encrypt: process.env.DB_ENCRYPT === 'true',
      trustServerCertificate: process.env.DB_TRUST_SERVER_CERT !== 'false',
      // SQL Server guarda SYSDATETIME() en la hora local de la máquina, no en UTC.
      // Sin esto, el driver etiqueta esos valores como si ya fueran UTC y les resta
      // horas de más al mostrarlos, lo que llegaba a cruzar la medianoche y hacía
      // ver ventas/deudas con la fecha equivocada (o "duplicadas" en el día vecino).
      useUTC: false,
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },
    connectionTimeout: 10000,
    requestTimeout: 15000,
  };
}

const config = construirConfig();

let poolPromise;

/**
 * Devuelve un pool de conexión reutilizable (patrón singleton).
 * Úsalo en los controladores con: const pool = await getPool();
 *
 * Si la conexión se cae (SQL Server se reinició, se quedó sin recursos,
 * la máquina suspendió, etc.), el pool emite un evento 'error' y aquí
 * invalidamos poolPromise para que la siguiente llamada reconstruya
 * la conexión desde cero, en vez de seguir usando una conexión muerta
 * para siempre (que es lo que causaba los ETIMEOUT en cadena).
 */
function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(config)
      .connect()
      .then((pool) => {
        console.log(`[OK] Conectado a SQL Server (${config.server}/${config.database})`);

        pool.on('error', (err) => {
          console.error('[POOL ERROR] Conexión perdida, se reconstruirá el pool:', err.message);
          poolPromise = null;
        });

        return pool;
      })
      .catch((err) => {
        poolPromise = null;
        console.error('[ERROR] No se pudo conectar a SQL Server:', err.message);
        throw err;
      });
  }
  return poolPromise;
}

/**
 * Cierra el pool actual y vuelve a leer la conexión de las variables de entorno.
 * La usa el programa de escritorio al guardar una conexión nueva.
 */
async function reconectar() {
  const anterior = poolPromise;
  poolPromise = null;
  Object.keys(config).forEach((k) => delete config[k]);
  Object.assign(config, construirConfig());
  if (anterior) {
    try { (await anterior).close(); } catch { /* el pool anterior ya estaba caído */ }
  }
  return getPool();
}

module.exports = { sql, getPool, reconectar, config };