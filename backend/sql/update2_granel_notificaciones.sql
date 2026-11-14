/* ============================================================
   PUNTO DULCE — Actualización 2
   Agrega:
     1) Soporte de venta a granel (por gramos) junto al modelo
        de venta por pieza que ya existía.
     2) Umbral de stock configurable por producto, usado por
        el endpoint de notificaciones (/api/notificaciones).

   Ejecuta este script UNA sola vez sobre tu base PuntoDulceDB
   que YA tiene el esquema base instalado (schema.sqlserver.sql).
   Si vas a crear una base nueva desde cero, no lo necesitas:
   usa directamente schema.sqlserver.sql, que ya incluye todo esto.
   ============================================================ */

USE PuntoDulceDB;
GO

/* ---------- 1) Productos: tipo de venta + campos de granel ---------- */
ALTER TABLE productos ADD
    tipo_venta                NVARCHAR(10)  NOT NULL CONSTRAINT DF_productos_tipo_venta DEFAULT 'pieza',
    gramaje_paquete           DECIMAL(10,2) NULL,       -- gramos totales del paquete/bolsa comprada
    precio_venta_granel_100g  DECIMAL(10,2) NULL,       -- precio de venta por cada 100g
    stock_gramos              DECIMAL(10,2) NOT NULL CONSTRAINT DF_productos_stock_gramos DEFAULT 0,
    stock_minimo              INT NULL,                 -- umbral de alerta en piezas; NULL = default (5)
    stock_minimo_gramos       DECIMAL(10,2) NULL;        -- umbral de alerta en gramos; NULL = default (200)
GO

-- Los productos ya existentes son todos por pieza; libera esos dos campos
-- para que puedan quedar NULL en los productos nuevos tipo 'granel'.
ALTER TABLE productos ALTER COLUMN piezas_por_paquete INT NULL;
GO
ALTER TABLE productos ALTER COLUMN precio_venta_pieza DECIMAL(10,2) NULL;
GO

ALTER TABLE productos ADD CONSTRAINT CK_productos_tipo_venta
    CHECK (tipo_venta IN ('pieza','granel'));
GO
ALTER TABLE productos ADD CONSTRAINT CK_productos_datos_venta
    CHECK (
        (tipo_venta = 'pieza'  AND piezas_por_paquete IS NOT NULL AND precio_venta_pieza IS NOT NULL)
        OR
        (tipo_venta = 'granel' AND gramaje_paquete IS NOT NULL AND precio_venta_granel_100g IS NOT NULL)
    );
GO

CREATE INDEX IX_productos_tipo_venta ON productos(tipo_venta);
GO

/* ---------- 2) Entradas y recompras: registrar gramos agregados ---------- */
ALTER TABLE entradas ALTER COLUMN piezas_agregadas INT NULL;
GO
ALTER TABLE entradas ADD gramos_agregados DECIMAL(10,2) NULL;
GO

ALTER TABLE recompras_detalle ALTER COLUMN piezas_agregadas INT NULL;
GO
ALTER TABLE recompras_detalle ADD gramos_agregados DECIMAL(10,2) NULL;
GO

/* ---------- 3) Ventas y fiados: renglones vendidos por gramos ---------- */
ALTER TABLE detalle_ventas ALTER COLUMN cantidad INT NULL;
GO
ALTER TABLE detalle_ventas ADD cantidad_gramos DECIMAL(10,2) NULL;
GO
ALTER TABLE detalle_ventas ADD CONSTRAINT CK_detventas_cantidad
    CHECK (cantidad IS NOT NULL OR cantidad_gramos IS NOT NULL);
GO

ALTER TABLE deudas_detalle ALTER COLUMN cantidad INT NULL;
GO
ALTER TABLE deudas_detalle ADD cantidad_gramos DECIMAL(10,2) NULL;
GO

/* ---------- 4) Devoluciones: piezas o gramos devueltos ---------- */
ALTER TABLE devoluciones_detalle ALTER COLUMN cantidad_devuelta INT NULL;
GO
ALTER TABLE devoluciones_detalle ADD cantidad_gramos_devuelta DECIMAL(10,2) NULL;
GO

PRINT 'Actualización 2 aplicada correctamente: venta a granel + umbrales de notificación.';
GO
