# Punto Dulce — proyecto completo (v2, con todas las correcciones)

Este es el proyecto ENTERO, no un parche. Copia toda esta carpeta
`punto-dulce` sobre la que ya tenías (reemplaza todo).

## Instalar

```
cd punto-dulce/backend
npm install
cd ../frontend
npm install
```

## Base de datos

Tu `PuntoDulceDB` actual ya tiene tus datos reales. Solo necesitas ponerla
al día con estos scripts, EN ESTE ORDEN, sobre esa misma base (no la borres):

1. `backend/sql/update2_granel_notificaciones.sql`
   — agrega venta a granel, umbrales de stock, notificaciones.
2. `backend/sql/update3_venta_al_saldar_deuda.sql`
   — las ventas fiadas solo cuentan en el historial hasta saldarse.
3. `backend/sql/update4_correcciones.sql`  **(nuevo, obligatorio)**
   — enlaza los fiados antiguos con la venta que el sistema anterior ya
   había registrado (evita ventas duplicadas al liquidarlos), agrega el
   costo a esas líneas fiadas (evita registrarlas con 100% de ganancia),
   agrega índices y una regla para que el stock nunca quede negativo.
   Se puede correr varias veces sin problema.
4. `backend/sql/update5_reinversion.sql`  **(nuevo)**
   — agrega a proveedores la opción "incluir en reinversión" (para que
   servicios como copias no se mezclen) y lista los productos que aún no
   tienen proveedor asignado.

Si el paso 1 o 2 ya lo habías corrido, dará error de "columna ya existe":
no pasa nada, ignóralo y sigue con el siguiente.

Si en cambio quieres empezar la base totalmente de cero (base nueva y vacía):
1. `schema.sqlserver.sql` (ya incluye update1, update2 y update3)
2. `datos_produccion.sql` (carga tus datos reales)
3. `update4_correcciones.sql`
   (update5 no hace falta: `schema.sqlserver.sql` ya trae esa columna)

## Conexión (`backend/.env`)

`DB_USER` / `DB_PASSWORD` deben ser un login de SQL Server que exista en
la máquina donde corre el sistema y que tenga acceso a `PuntoDulceDB`.
Puedes partir de `backend/.env.example`.

## Levantar

```
cd backend
npm start
```
```
cd frontend
npm run dev
```

Revisa que `backend/.env` coincida con tu SQL Server local (ver sección
"Conexión" arriba).

## Todo lo que incluye esta versión

- **Cambio en el punto de venta**: al cobrar se escribe con cuánto paga el
  cliente (o se toca un billete rápido) y se muestra el cambio en grande,
  también en la pantalla final de la venta.
- **Categorías más cómodas**: en el punto de venta salen primero las más
  vendidas y el resto se busca en "Más categorías". La página de
  Categorías tiene buscador, orden, conteo de agotados, más colores y
  botones para ver sus productos o resurtirla.
- **Resurtir en un clic**: en Recompras, "Cargar lo que falta" llena la
  recompra con lo agotado/bajo del proveedor o categoría (con paquetes
  sugeridos según lo vendido en 7 días), "Todo su surtido" y "Repetir
  última recompra". Botones "Resurtir" en Proveedores, Categorías,
  Inventario, Lista de compras y Reinversión.
- **Reinversión por proveedor** (menú Reportes y resumen en Cortes): cuánto
  efectivo separar para cada proveedor según el COSTO de lo vendido en el
  día (o rango), con detalle por producto y PDF. Los productos sin
  proveedor y los proveedores excluidos salen aparte.
- El proveedor ahora es obligatorio al crear/editar productos, y el
  formulario muestra el costo por pieza y el margen.

- Catálogo, ventas, deudas, promociones y entradas reales migrados.
- Venta a granel (por gramos) además de por pieza.
- Notificaciones de stock bajo/agotado y por caducar, con botón
  "Marcar todas leídas" — el contador solo cuenta las nuevas.
- Umbral de alerta de stock configurable por producto.
- Categorías del punto de venta bajan en varias filas (ya no hay
  scroll horizontal incómodo).
- Sugerencias de recompra en Inventario colapsadas por defecto
  (menos invasivas), con botón "Ver".
- Buscador en vivo para elegir productos en Promociones y Recompras,
  en vez de listas/`<select>` largos.
- Categorías del punto de venta en una sola fila compacta con scroll
  horizontal suave (con difuminado en los bordes), en vez de ocupar
  varias filas o cortarse feo.
- Filtros/toolbars con diseño más pulido (fondo tipo tarjeta, flecha
  uniforme en los selects) en toda la app.
- Recompras: buscador por proveedor y descarga de comprobante en PDF
  por cada recompra (productos, cantidades, precio y total).
- Fechas corregidas: SQL Server guarda hora local pero el driver la
  trataba como UTC, corriendo horas y a veces hasta el día en ventas,
  deudas, pagos, entradas y recompras. También corregido un bug aparte
  en el frontend para fechas sin hora (caducidad, promociones).
- Nueva sección "Historial de ventas" (separada de Cortes de caja):
  filtro por fecha y buscador por producto, lista de tickets con
  total/ganancia real, y detalle línea por línea.
- Auditoría completa de `ventas.controller.js`: confirmado que el
  stock se descuenta una sola vez por venta y cada venta se inserta
  una sola vez (no hay duplicación).
- Fiados: el stock se descuenta de inmediato al fiar, pero la venta
  NO se registra en historial/reportes/cortes/ganancias hasta que la
  deuda queda saldada por completo — ahí se genera sola, con la
  ganancia real calculada. En la ficha del cliente se ve el check y
  el número de venta cuando ya se generó.
- Sin emojis en ningún lado (interfaz e logs de consola del backend),
  todo con íconos de lucide-react.

## Limitaciones conocidas

- Lista de compras y Promociones siguen operando solo con productos por
  pieza (Devoluciones y Recompras ya aceptan granel).
- Las imágenes de productos no venían en tu zip original — cópialas a
  mano a `backend/uploads/` con el mismo nombre que tiene cada
  producto en la columna `imagen`.
