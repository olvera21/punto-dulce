/* ============================================================
   Actualización incremental — ejecutar UNA vez sobre una base
   de datos que ya tenías creada con el schema.sqlserver.sql
   original (antes de que existiera la columna mezcla_productos).

   Si vas a crear la base desde cero, NO necesitas correr este
   archivo: ya está incluido en schema.sqlserver.sql.
   ============================================================ */

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('promociones') AND name = 'mezcla_productos'
)
BEGIN
    ALTER TABLE promociones
        ADD mezcla_productos BIT NOT NULL DEFAULT 0;
    PRINT 'Columna mezcla_productos agregada a promociones.';
END
ELSE
BEGIN
    PRINT 'La columna mezcla_productos ya existía, no se hizo nada.';
END
GO
