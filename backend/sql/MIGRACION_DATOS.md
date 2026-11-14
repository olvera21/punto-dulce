# Migrar datos de MySQL → SQL Server

Ya tienes datos reales en tu base MySQL (`pos_db`). El esquema nuevo
(`schema.sqlserver.sql`) tiene **los mismos nombres de tabla y columna**
que el original, así que la migración es directa. Tres formas de hacerlo,
de más simple a más control:

## Opción A — SQL Server Migration Assistant (SSMA) — más fácil
1. Descarga **SSMA for MySQL** (gratis, de Microsoft).
2. Conecta como origen tu MySQL (`pos_db`) y como destino tu SQL Server.
3. Antes de migrar, **elimina** las tablas que SSMA generaría automáticamente
   y usa nuestro `schema.sqlserver.sql` en su lugar (ya tiene los tipos,
   CHECK constraints y BIT en vez de TINYINT correctamente definidos).
4. En SSMA, migra solo los **datos** (Data Migration), no el esquema, tabla
   por tabla, respetando este orden (por las llaves foráneas):
   ```
   categorias → proveedores → productos → entradas
   → ventas → detalle_ventas
   → deudores → deudas → deudas_detalle → pagos_deuda
   → promociones → promociones_productos
   → recompras → recompras_detalle
   → productos_solicitados
   → devoluciones → devoluciones_detalle
   ```

## Opción B — Exportar CSV + BULK INSERT
1. Desde MySQL, exporta cada tabla a CSV (Workbench: "Table Data Export
   Wizard" o `mysqldump --tab`).
2. En SQL Server, usa `BULK INSERT` o el asistente "Import Flat File" de
   SSMS, respetando el mismo orden de tablas de arriba.
3. Ojo con las fechas (`TIMESTAMP` de MySQL → `DATETIME2` en SQL Server) y
   con los `ENUM` (aquí se guardan como texto plano, deben coincidir
   exactamente: `'pendiente'`, `'parcial'`, `'pagado'`, etc.)

## Opción C — Script Node.js (incluido)
Ya dejamos un script listo en `backend/scripts/migrate-mysql-to-mssql.js`
que lee tabla por tabla de tu MySQL y la inserta en SQL Server respetando
el orden de dependencias e IDENTITY_INSERT (conserva los mismos IDs, para
no romper las relaciones ya guardadas). Instrucciones dentro del archivo.

---

**Importante:** en cualquiera de las tres opciones, si quieres conservar
los mismos IDs (recomendado, para no perder relaciones), necesitas activar
`SET IDENTITY_INSERT <tabla> ON` antes de insertar y `OFF` al terminar —
el script de la Opción C ya lo hace automáticamente.
