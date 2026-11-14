/* ============================================================
   PUNTO DULCE — Actualización 4 (correcciones de datos)
   Ejecuta este script sobre tu base PuntoDulceDB ya actualizada
   (después de update3, o después de datos_produccion.sql si
   creaste la base desde cero). Es SEGURO correrlo más de una vez:
   cada paso revisa si ya se aplicó.

   Hace lo siguiente:
     1) Enlaza las deudas ANTIGUAS (del sistema anterior) con la
        venta que ya se había registrado al momento de fiar. Sin
        esto, al liquidar una de esas deudas se crearía la venta
        por segunda vez (venta duplicada en historial y reportes).
     2) Rellena el costo de las líneas fiadas antiguas que no lo
        tenían, usando el costo actual del producto. Sin esto, al
        liquidarse se registraban con 100% de ganancia.
     3) Agrega índices para que Devoluciones, Fiados y Reportes
        respondan rápido con mucho historial.
     4) Agrega una regla para que el stock nunca pueda quedar
        negativo (solo si hoy no hay ningún producto en negativo).
   ============================================================ */

USE PuntoDulceDB;
GO

SET NOCOUNT ON;
GO

/* ---------- 1) Deudas antiguas -> su venta ya registrada ---------- */
-- Una deuda es "antigua" si ninguna de sus líneas tiene costo guardado (el sistema
-- nuevo siempre lo guarda). Se enlaza solo si hay EXACTAMENTE una venta del mismo
-- segundo y el mismo total, y esa venta no está enlazada a otra deuda.
;WITH antiguas AS (
    SELECT d.id, d.fecha, d.total
    FROM deudas d
    WHERE d.venta_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM deudas_detalle dd WHERE dd.deuda_id = d.id AND dd.costo_unitario IS NOT NULL)
),
candidatas AS (
    SELECT a.id AS deuda_id, v.id AS venta_id,
           COUNT(*) OVER (PARTITION BY a.id) AS ventas_por_deuda,
           COUNT(*) OVER (PARTITION BY v.id) AS deudas_por_venta
    FROM antiguas a
    JOIN ventas v ON v.total = a.total
                 AND v.fecha >= DATEADD(second, -1, a.fecha)
                 AND v.fecha <= DATEADD(second,  1, a.fecha)
    WHERE NOT EXISTS (SELECT 1 FROM deudas d2 WHERE d2.venta_id = v.id)
)
UPDATE d SET d.venta_id = c.venta_id
FROM deudas d
JOIN candidatas c ON c.deuda_id = d.id
WHERE c.ventas_por_deuda = 1 AND c.deudas_por_venta = 1;
PRINT CONCAT('1) Deudas antiguas enlazadas a su venta original: ', @@ROWCOUNT);
GO

/* ---------- 2) Costo de líneas fiadas antiguas ---------- */
UPDATE dd SET dd.costo_unitario =
    CASE WHEN dd.cantidad_gramos IS NOT NULL
         THEN ROUND(p.precio_compra_paquete / NULLIF(p.gramaje_paquete, 0) * 100, 2)
         ELSE ROUND(p.precio_compra_paquete / NULLIF(p.piezas_por_paquete, 0), 2)
    END
FROM deudas_detalle dd
JOIN productos p ON p.id = dd.producto_id
WHERE dd.costo_unitario IS NULL;
PRINT CONCAT('2) Líneas fiadas a las que se les agregó el costo: ', @@ROWCOUNT);
GO

/* ---------- 3) Índices ---------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_devdet_detalle_venta')
    CREATE INDEX IX_devdet_detalle_venta ON devoluciones_detalle(detalle_venta_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_devdet_venta')
    CREATE INDEX IX_devdet_venta ON devoluciones_detalle(venta_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_devoluciones_venta')
    CREATE INDEX IX_devoluciones_venta ON devoluciones(venta_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_devoluciones_fecha')
    CREATE INDEX IX_devoluciones_fecha ON devoluciones(fecha);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_pagos_deuda')
    CREATE INDEX IX_pagos_deuda ON pagos_deuda(deuda_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_deudasdet_deuda')
    CREATE INDEX IX_deudasdet_deuda ON deudas_detalle(deuda_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_recomprasdet_recompra')
    CREATE INDEX IX_recomprasdet_recompra ON recompras_detalle(recompra_id);
PRINT '3) Índices revisados.';
GO

/* ---------- 4) Stock nunca negativo ---------- */
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_productos_stock_no_negativo')
BEGIN
    IF EXISTS (SELECT 1 FROM productos WHERE stock_piezas < 0 OR stock_gramos < 0)
    BEGIN
        PRINT '4) AVISO: hay productos con stock negativo; corrígelos en Inventario y vuelve a correr este script:';
        SELECT id, nombre, stock_piezas, stock_gramos FROM productos WHERE stock_piezas < 0 OR stock_gramos < 0;
    END
    ELSE
    BEGIN
        ALTER TABLE productos ADD CONSTRAINT CK_productos_stock_no_negativo
            CHECK (stock_piezas >= 0 AND stock_gramos >= 0);
        PRINT '4) Regla de stock no negativo agregada.';
    END
END
ELSE
    PRINT '4) La regla de stock no negativo ya existía.';
GO

PRINT 'Actualización 4 aplicada correctamente.';
GO
