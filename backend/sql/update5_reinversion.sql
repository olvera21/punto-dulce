/* ============================================================
   PUNTO DULCE — Actualización 5 (Reinversión por proveedor)
   Ejecuta este script UNA vez sobre tu base PuntoDulceDB (después
   de update4). Es seguro correrlo de nuevo: revisa si ya se aplicó.

   Agrega a proveedores la opción "incluir en reinversión":
     1 = sus ventas a costo se suman en el reporte de cuánto
         efectivo separar para resurtir (default, proveedores físicos).
     0 = no se mezcla con los proveedores físicos (ej. copias,
         impresiones, servicios, consumo propio). Aparece aparte.
   ============================================================ */

USE PuntoDulceDB;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('proveedores') AND name = 'incluir_en_reposicion')
BEGIN
    ALTER TABLE proveedores ADD incluir_en_reposicion BIT NOT NULL
        CONSTRAINT DF_proveedores_incluir_reposicion DEFAULT 1;
    PRINT 'Columna incluir_en_reposicion agregada a proveedores.';
END
ELSE
    PRINT 'La columna incluir_en_reposicion ya existía, no se hizo nada.';
GO

-- Productos activos que todavía no tienen proveedor: asígnaselo desde
-- Productos para que su costo cuente en la reinversión del proveedor correcto.
SELECT id, nombre FROM productos WHERE activo = 1 AND proveedor_id IS NULL ORDER BY nombre;
GO
