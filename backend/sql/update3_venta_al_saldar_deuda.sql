/* ============================================================
   PUNTO DULCE — Actualización 3
   Cambia cuándo se registra una venta fiada en el historial:
     - El stock se sigue descontando de inmediato al fiar (como antes).
     - La venta (ventas/detalle_ventas) YA NO se crea al momento de fiar;
       se crea automáticamente hasta que la deuda queda saldada por
       completo, con la fecha del pago que la saldó.
   Ejecuta este script UNA vez sobre tu base PuntoDulceDB ya actualizada
   (después de update2_granel_notificaciones.sql o de un
   schema.sqlserver.sql ya migrado).
   ============================================================ */

USE PuntoDulceDB;
GO

-- Costo por línea, necesario para calcular la ganancia real cuando
-- la deuda se salde y se genere la venta correspondiente.
ALTER TABLE deudas_detalle ADD costo_unitario DECIMAL(10,2) NULL;
GO

-- Referencia a la venta que se generó al saldar esta deuda (NULL mientras
-- sigue pendiente o parcial). Evita duplicar la venta si se reintenta el pago.
ALTER TABLE deudas ADD venta_id INT NULL;
GO
ALTER TABLE deudas ADD CONSTRAINT FK_deudas_venta FOREIGN KEY (venta_id) REFERENCES ventas(id);
GO

PRINT 'Actualización 3 aplicada: las ventas fiadas se registran en el historial hasta saldarse.';
GO
