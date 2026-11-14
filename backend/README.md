# El Rincón Dulce — Backend

API REST en **Node.js + Express + SQL Server** (paquete `mssql`), migrada
desde el sistema original en PHP/MySQL. Contiene toda la lógica de negocio:
control de stock, promociones, ventas de contado y fiadas, devoluciones,
cortes de caja, ganancias, etc.

## 1. Instalación

```bash
cd backend
npm install
cp .env.example .env
# edita .env con los datos de tu SQL Server
```

## 2. Crear el esquema

Ejecuta `sql/schema.sqlserver.sql` una sola vez sobre tu base de datos
(SSMS, Azure Data Studio, o `sqlcmd`).

> Si ya habías creado la base con una versión anterior de este proyecto
> (antes de que existiera `mezcla_productos` en promociones), corre además
> `sql/update1_mezcla_productos.sql` — agrega la columna sin tocar tus datos.

## 3. Migrar tus datos existentes (MySQL → SQL Server)

Ver `sql/MIGRACION_DATOS.md`. Si usas el script incluido:

```bash
npm run migrate
```

## 4. Levantar el servidor

```bash
npm run dev     # con recarga automática (nodemon)
npm start        # producción
```

Por defecto corre en `http://localhost:4000`.

## Estructura

```
src/
  config/db.js        Pool de conexión a SQL Server
  controllers/         Lógica de cada módulo
  routes/               Definición de endpoints (Express Router)
  middlewares/          Manejo de errores + subida de imágenes
  services/pricing.service.js   Cálculo de precios con promociones
  server.js             Punto de entrada
scripts/
  migrate-mysql-to-mssql.js   Migración de datos
sql/
  schema.sqlserver.sql   Esquema completo (T-SQL)
  MIGRACION_DATOS.md      Guía de migración
uploads/                  Imágenes de productos (servidas en /uploads/...)
```

## Endpoints principales

| Módulo | Base | Notas |
|---|---|---|
| Dashboard | `GET /api/dashboard` | Resumen general |
| Categorías | `/api/categorias` | CRUD |
| Proveedores | `/api/proveedores` | CRUD |
| Productos | `/api/productos` | CRUD + `PATCH /:id/entrada` (agregar stock) |
| Inventario | `/api/inventario` | Vista filtrada + `PATCH /:id` (ajuste manual) |
| Ventas (POS) | `/api/ventas` | `GET /pos-data`, `POST /` (procesa venta) |
| Devoluciones | `/api/devoluciones` | `GET /venta/:id`, `POST /` |
| Deudores/Fiados | `/api/deudores` | CRUD + `POST /:id/pagos` |
| Promociones | `/api/promociones` | CRUD + `PATCH /:id/estado` |
| Recompras | `/api/recompras` | `GET /form-data`, `POST /` |
| Solicitados | `/api/solicitados` | CRUD + `PATCH /:id/surtir` |
| Cortes de caja | `/api/cortes` | Resumen día/semana/mes + rango |
| Ganancias | `/api/ganancias` | Dashboard analítico |
| Lista de compras | `/api/lista-compras` | Sugerencias de resurtido |
| Subida de imágenes | `POST /api/uploads/imagen` | form-data, campo `imagen` |

Todas las respuestas siguen el formato `{ ok: true, data }` o
`{ ok: false, error }`.

## Notas de diseño

- **Las promociones se recalculan en el servidor** (antes vivían solo en
  JavaScript del navegador) para que nadie pueda manipular el precio desde
  el cliente.
- **Promociones "mezcladas"**: una promoción puede marcarse con
  `mezcla_productos = true` para que la cantidad mínima se cuente combinando
  cualquiera de los productos incluidos (ej. 1 paleta blanca + 1 azul = 2
  piezas de la promo "2x$3"), en vez de exigir que sean todas del mismo
  producto. La lógica vive en `src/services/pricing.service.js`
  (`calcularCarrito`).
- **Alertas de stock**: cada venta (`POST /api/ventas`) devuelve un arreglo
  `alertas_stock` con los productos que quedaron agotados o con menos de 5
  piezas después de la venta, para que el frontend pueda avisar de inmediato.
- Los movimientos de stock (ventas, devoluciones, recompras, ajustes) usan
  **transacciones** (`sql.Transaction`) para que nunca quede un descuadre
  entre `productos.stock_piezas` y las tablas de detalle.
- No se implementó login (así estaba el proyecto original). Si más adelante
  quieres agregar autenticación, el lugar natural es un middleware en
  `src/middlewares/auth.js` + tabla `usuarios`.
