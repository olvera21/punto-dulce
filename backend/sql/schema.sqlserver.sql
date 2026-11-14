
/* ================= Categorías ================= */
CREATE TABLE categorias (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    nombre      NVARCHAR(100) NOT NULL,
    color       NVARCHAR(7) NOT NULL DEFAULT '#6c757d',
    created_at  DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);
GO

/* ================= Proveedores ================= */
CREATE TABLE proveedores (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    nombre        NVARCHAR(150) NOT NULL,
    telefono      NVARCHAR(20)  NULL,
    contacto      NVARCHAR(100) NULL,
    notas         NVARCHAR(MAX) NULL,
    categoria_id  INT NULL,
    -- 1 = se suma en "Reinversión por proveedor"; 0 = servicios/copias que no se mezclan
    incluir_en_reposicion BIT NOT NULL CONSTRAINT DF_proveedores_incluir_reposicion DEFAULT 1,
    created_at    DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_proveedores_categoria FOREIGN KEY (categoria_id)
        REFERENCES categorias(id) ON DELETE SET NULL
);
GO

/* ================= Productos ================= */
-- tipo_venta 'pieza'  -> usa piezas_por_paquete / precio_venta_pieza / stock_piezas
-- tipo_venta 'granel' -> usa gramaje_paquete / precio_venta_granel_100g / stock_gramos
CREATE TABLE productos (
    id                        INT IDENTITY(1,1) PRIMARY KEY,
    nombre                    NVARCHAR(150) NOT NULL,
    categoria_id              INT NULL,
    proveedor_id              INT NULL,
    tipo_venta                NVARCHAR(10) NOT NULL DEFAULT 'pieza'
        CONSTRAINT CK_productos_tipo_venta CHECK (tipo_venta IN ('pieza','granel')),
    precio_compra_paquete     DECIMAL(10,2) NOT NULL, -- costo del paquete/bolsa completa comprada
    piezas_por_paquete        INT NULL,               -- piezas que trae el paquete (solo tipo_venta='pieza')
    precio_venta_pieza        DECIMAL(10,2) NULL,      -- precio de venta por pieza (solo tipo_venta='pieza')
    gramaje_paquete           DECIMAL(10,2) NULL,      -- gramos totales del paquete/bolsa (solo tipo_venta='granel')
    precio_venta_granel_100g  DECIMAL(10,2) NULL,      -- precio de venta por cada 100g (solo tipo_venta='granel')
    stock_piezas              INT NOT NULL DEFAULT 0,
    stock_gramos              DECIMAL(10,2) NOT NULL DEFAULT 0,
    stock_minimo              INT NULL,                -- umbral de alerta en piezas; NULL = usa default global (5)
    stock_minimo_gramos       DECIMAL(10,2) NULL,       -- umbral de alerta en gramos; NULL = usa default global (200)
    fecha_caducidad           DATE NULL,
    imagen                    NVARCHAR(255) NULL,
    activo                    BIT NOT NULL DEFAULT 1,
    created_at                DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_productos_categoria FOREIGN KEY (categoria_id)
        REFERENCES categorias(id) ON DELETE SET NULL,
    CONSTRAINT FK_productos_proveedor FOREIGN KEY (proveedor_id)
        REFERENCES proveedores(id) ON DELETE SET NULL,
    CONSTRAINT CK_productos_datos_venta CHECK (
        (tipo_venta = 'pieza'  AND piezas_por_paquete IS NOT NULL AND precio_venta_pieza IS NOT NULL)
        OR
        (tipo_venta = 'granel' AND gramaje_paquete IS NOT NULL AND precio_venta_granel_100g IS NOT NULL)
    )
);
GO

/* ================= Entradas de inventario ================= */
CREATE TABLE entradas (
    id                      INT IDENTITY(1,1) PRIMARY KEY,
    producto_id             INT NOT NULL,
    paquetes_comprados      INT NOT NULL,
    precio_compra_paquete   DECIMAL(10,2) NOT NULL,
    piezas_agregadas        INT NULL,
    gramos_agregados        DECIMAL(10,2) NULL,
    fecha                   DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    notas                   NVARCHAR(255) NULL,
    CONSTRAINT FK_entradas_producto FOREIGN KEY (producto_id)
        REFERENCES productos(id)
);
GO

/* ================= Ventas ================= */
CREATE TABLE ventas (
    id              INT IDENTITY(1,1) PRIMARY KEY,
    total           DECIMAL(10,2) NOT NULL,
    ganancia_total  DECIMAL(10,2) NOT NULL DEFAULT 0,
    fecha           DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);
GO

CREATE TABLE detalle_ventas (
    id               INT IDENTITY(1,1) PRIMARY KEY,
    venta_id         INT NOT NULL,
    producto_id      INT NOT NULL,
    cantidad         INT NULL,             -- piezas vendidas (tipo_venta='pieza')
    cantidad_gramos  DECIMAL(10,2) NULL,   -- gramos vendidos (tipo_venta='granel')
    precio_unitario  DECIMAL(10,2) NOT NULL, -- $/pieza o $/100g según el producto
    costo_unitario   DECIMAL(10,2) NOT NULL, -- costo proporcional por pieza o por 100g
    subtotal         DECIMAL(10,2) NOT NULL,
    ganancia         DECIMAL(10,2) NOT NULL,
    CONSTRAINT FK_detventas_venta FOREIGN KEY (venta_id) REFERENCES ventas(id),
    CONSTRAINT FK_detventas_producto FOREIGN KEY (producto_id) REFERENCES productos(id),
    CONSTRAINT CK_detventas_cantidad CHECK (cantidad IS NOT NULL OR cantidad_gramos IS NOT NULL)
);
GO

/* ================= Productos solicitados ================= */
CREATE TABLE productos_solicitados (
    id                 INT IDENTITY(1,1) PRIMARY KEY,
    nombre             NVARCHAR(150) NOT NULL,
    descripcion        NVARCHAR(MAX) NULL,
    categoria_id       INT NULL,
    proveedor_id       INT NULL,
    cantidad_estimada  INT NOT NULL DEFAULT 1,
    prioridad          NVARCHAR(10) NOT NULL DEFAULT 'media'
        CONSTRAINT CK_solicitados_prioridad CHECK (prioridad IN ('alta','media','baja')),
    estado             NVARCHAR(10) NOT NULL DEFAULT 'pendiente'
        CONSTRAINT CK_solicitados_estado CHECK (estado IN ('pendiente','surtido','cancelado')),
    notas              NVARCHAR(MAX) NULL,
    fecha_solicitud    DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    fecha_surtido      DATETIME2 NULL,
    CONSTRAINT FK_solicitados_categoria FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE SET NULL,
    CONSTRAINT FK_solicitados_proveedor FOREIGN KEY (proveedor_id) REFERENCES proveedores(id) ON DELETE SET NULL
);
GO

/* ================= Recompras (resurtido a proveedor) ================= */
CREATE TABLE recompras (
    id               INT IDENTITY(1,1) PRIMARY KEY,
    proveedor_id     INT NULL,
    total_invertido  DECIMAL(10,2) NOT NULL DEFAULT 0,
    notas            NVARCHAR(MAX) NULL,
    fecha            DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_recompras_proveedor FOREIGN KEY (proveedor_id) REFERENCES proveedores(id) ON DELETE SET NULL
);
GO

CREATE TABLE recompras_detalle (
    id                      INT IDENTITY(1,1) PRIMARY KEY,
    recompra_id             INT NOT NULL,
    producto_id             INT NOT NULL,
    paquetes                INT NOT NULL,
    precio_compra_paquete   DECIMAL(10,2) NOT NULL,
    piezas_agregadas        INT NULL,
    gramos_agregados        DECIMAL(10,2) NULL,
    CONSTRAINT FK_recomprasdet_recompra FOREIGN KEY (recompra_id) REFERENCES recompras(id) ON DELETE CASCADE,
    CONSTRAINT FK_recomprasdet_producto FOREIGN KEY (producto_id) REFERENCES productos(id)
);
GO

/* ================= Deudores / fiados ================= */
CREATE TABLE deudores (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    nombre      NVARCHAR(150) NOT NULL,
    telefono    NVARCHAR(20) NULL,
    notas       NVARCHAR(MAX) NULL,
    activo      BIT NOT NULL DEFAULT 1,
    created_at  DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);
GO

CREATE TABLE deudas (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    deudor_id   INT NOT NULL,
    total       DECIMAL(10,2) NOT NULL DEFAULT 0,
    pagado      DECIMAL(10,2) NOT NULL DEFAULT 0,
    saldo       DECIMAL(10,2) NOT NULL DEFAULT 0,
    notas       NVARCHAR(MAX) NULL,
    estado      NVARCHAR(10) NOT NULL DEFAULT 'pendiente'
        CONSTRAINT CK_deudas_estado CHECK (estado IN ('pendiente','parcial','pagado','cancelado')),
    venta_id    INT NULL, -- se llena solo al saldar por completo; ahí se genera el registro de venta
    fecha       DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_deudas_deudor FOREIGN KEY (deudor_id) REFERENCES deudores(id),
    CONSTRAINT FK_deudas_venta FOREIGN KEY (venta_id) REFERENCES ventas(id)
);
GO

CREATE TABLE deudas_detalle (
    id                INT IDENTITY(1,1) PRIMARY KEY,
    deuda_id          INT NOT NULL,
    producto_id       INT NULL,
    nombre_producto   NVARCHAR(150) NOT NULL,
    cantidad          INT NULL,
    cantidad_gramos   DECIMAL(10,2) NULL,
    precio_unitario   DECIMAL(10,2) NOT NULL,
    costo_unitario    DECIMAL(10,2) NULL,
    subtotal          DECIMAL(10,2) NOT NULL,
    CONSTRAINT FK_deudasdet_deuda FOREIGN KEY (deuda_id) REFERENCES deudas(id)
);
GO

CREATE TABLE pagos_deuda (
    id        INT IDENTITY(1,1) PRIMARY KEY,
    deuda_id  INT NOT NULL,
    monto     DECIMAL(10,2) NOT NULL,
    nota      NVARCHAR(255) NULL,
    fecha     DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_pagosdeuda_deuda FOREIGN KEY (deuda_id) REFERENCES deudas(id)
);
GO

/* ================= Promociones ================= */
CREATE TABLE promociones (
    id               INT IDENTITY(1,1) PRIMARY KEY,
    nombre           NVARCHAR(150) NOT NULL,
    descripcion      NVARCHAR(MAX) NULL,
    tipo             NVARCHAR(20) NOT NULL DEFAULT 'cantidad'
        CONSTRAINT CK_promociones_tipo CHECK (tipo IN ('cantidad','combo','descuento_pct','precio_especial')),
    cantidad_minima  INT NOT NULL DEFAULT 1,
    cantidad_promo   INT NOT NULL DEFAULT 1,
    precio_promo     DECIMAL(10,2) NOT NULL DEFAULT 0,
    descuento_pct    DECIMAL(5,2) NOT NULL DEFAULT 0,
    -- Si es 1, la cantidad_minima/cantidad_promo se cuenta combinando TODOS los
    -- productos incluidos en la promo (ej. 2 paletas de cualquier sabor x $3),
    -- en vez de exigir que sean todas del mismo producto.
    mezcla_productos BIT NOT NULL DEFAULT 0,
    activa           BIT NOT NULL DEFAULT 1,
    fecha_inicio     DATE NULL,
    fecha_fin        DATE NULL,
    notas            NVARCHAR(MAX) NULL,
    created_at       DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);
GO

CREATE TABLE promociones_productos (
    id             INT IDENTITY(1,1) PRIMARY KEY,
    promocion_id   INT NOT NULL,
    producto_id    INT NOT NULL,
    rol            NVARCHAR(10) NOT NULL DEFAULT 'principal'
        CONSTRAINT CK_promoprod_rol CHECK (rol IN ('principal','bonus')),
    CONSTRAINT FK_promoprod_promocion FOREIGN KEY (promocion_id) REFERENCES promociones(id) ON DELETE CASCADE,
    CONSTRAINT FK_promoprod_producto FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE CASCADE
);
GO

/* ================= Devoluciones ================= */
CREATE TABLE devoluciones (
    id                  INT IDENTITY(1,1) PRIMARY KEY,
    venta_id            INT NOT NULL,
    total_devuelto      DECIMAL(10,2) NOT NULL DEFAULT 0,
    ganancia_devuelta   DECIMAL(10,2) NOT NULL DEFAULT 0,
    motivo              NVARCHAR(200) NOT NULL DEFAULT '',
    fecha               DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_devoluciones_venta FOREIGN KEY (venta_id) REFERENCES ventas(id)
);
GO

CREATE TABLE devoluciones_detalle (
    id                        INT IDENTITY(1,1) PRIMARY KEY,
    venta_id                  INT NOT NULL,
    detalle_venta_id          INT NOT NULL,
    producto_id               INT NOT NULL,
    cantidad_devuelta         INT NULL,             -- piezas devueltas
    cantidad_gramos_devuelta  DECIMAL(10,2) NULL,    -- gramos devueltos
    precio_unitario     DECIMAL(10,2) NOT NULL DEFAULT 0,
    subtotal_devuelto   DECIMAL(10,2) NOT NULL DEFAULT 0,
    ganancia_devuelta   DECIMAL(10,2) NOT NULL DEFAULT 0,
    motivo              NVARCHAR(200) NOT NULL DEFAULT '',
    fecha               DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_devdet_venta FOREIGN KEY (venta_id) REFERENCES ventas(id),
    CONSTRAINT FK_devdet_detventa FOREIGN KEY (detalle_venta_id) REFERENCES detalle_ventas(id),
    CONSTRAINT FK_devdet_producto FOREIGN KEY (producto_id) REFERENCES productos(id)
);
GO

/* ================= Datos de ejemplo (opcional) ================= */
INSERT INTO categorias (nombre, color) VALUES
    (N'Dulces', '#e74c3c'),
    (N'Agua y Bebidas', '#3498db'),
    (N'Botanas', '#f39c12'),
    (N'Lácteos', '#9b59b6'),
    (N'General', '#6c757d');
GO

INSERT INTO proveedores (nombre, telefono, contacto, notas) VALUES
    (N'Distribuidor González', '333-123-4567', N'Carlos González', N'Visita los martes'),
    (N'Dulcería del Norte', '333-987-6543', N'María López', N'Pedido mínimo $500'),
    (N'Refrescos y Más', '333-456-7890', N'Pedro Sánchez', N'Entrega a domicilio');
GO

/* ================= Índices recomendados ================= */
CREATE INDEX IX_productos_nombre ON productos(nombre);
CREATE INDEX IX_productos_categoria ON productos(categoria_id);
CREATE INDEX IX_ventas_fecha ON ventas(fecha);
CREATE INDEX IX_detalle_ventas_venta ON detalle_ventas(venta_id);
CREATE INDEX IX_detalle_ventas_producto ON detalle_ventas(producto_id);
CREATE INDEX IX_deudas_deudor ON deudas(deudor_id);
CREATE INDEX IX_entradas_producto ON entradas(producto_id);
CREATE INDEX IX_productos_tipo_venta ON productos(tipo_venta);
GO
