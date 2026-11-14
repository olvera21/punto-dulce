/**
 * Migra los DATOS (no el esquema) de tu MySQL existente (pos_db) hacia
 * SQL Server, ya con el esquema de schema.sqlserver.sql creado.
 *
 * Requisitos:
 *   npm install          (instala mysql2 como devDependency)
 *   Ejecuta primero sql/schema.sqlserver.sql sobre tu SQL Server vacío.
 *   Llena las variables MYSQL_* y DB_* en tu .env
 *
 * Uso:
 *   npm run migrate
 *
 * El script respeta el orden de dependencias por llaves foráneas y
 * conserva los IDs originales (usa IDENTITY_INSERT) para no romper
 * las relaciones ya existentes en tus datos.
 */
require('dotenv').config();
const mysql = require('mysql2/promise');
const { sql, getPool } = require('../src/config/db');

// Orden obligatorio por dependencias FK
const TABLAS = [
  'categorias',
  'proveedores',
  'productos',
  'entradas',
  'ventas',
  'detalle_ventas',
  'deudores',
  'deudas',
  'deudas_detalle',
  'pagos_deuda',
  'promociones',
  'promociones_productos',
  'recompras',
  'recompras_detalle',
  'productos_solicitados',
  'devoluciones',
  'devoluciones_detalle',
];

async function main() {
  console.log('🔌 Conectando a MySQL...');
  const mysqlConn = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: process.env.MYSQL_PORT || 3306,
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });

  console.log('🔌 Conectando a SQL Server...');
  const pool = await getPool();

  for (const tabla of TABLAS) {
    const [filas] = await mysqlConn.query(`SELECT * FROM \`${tabla}\``);
    if (filas.length === 0) {
      console.log(`⏭️  ${tabla}: sin filas, se omite`);
      continue;
    }

    const columnas = Object.keys(filas[0]);
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      await new sql.Request(tx).query(`SET IDENTITY_INSERT ${tabla} ON`);

      for (const fila of filas) {
        const req = new sql.Request(tx);
        columnas.forEach((col) => {
          let valor = fila[col];
          // MySQL TINYINT(1) -> BIT en SQL Server
          if (typeof valor === 'number' && (col === 'activo' || col === 'activa')) valor = valor ? 1 : 0;
          req.input(col, valor);
        });
        const cols = columnas.join(',');
        const params = columnas.map((c) => `@${c}`).join(',');
        await req.query(`INSERT INTO ${tabla} (${cols}) VALUES (${params})`);
      }

      await new sql.Request(tx).query(`SET IDENTITY_INSERT ${tabla} OFF`);
      await tx.commit();
      console.log(`✅ ${tabla}: ${filas.length} filas migradas`);
    } catch (err) {
      await tx.rollback();
      console.error(`❌ Error migrando ${tabla}:`, err.message);
      throw err;
    }
  }

  await mysqlConn.end();
  console.log('🎉 Migración completa');
  process.exit(0);
}

main().catch((err) => {
  console.error('💥 La migración falló:', err);
  process.exit(1);
});
